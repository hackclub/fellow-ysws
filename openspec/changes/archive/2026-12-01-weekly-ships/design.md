# Design

## Context

- `prototype-ship` (archived) built one row per team: `prototypes` (UNIQUE `application_id`, status draft → submitted → needs_changes/approved) plus `prototype_reviews`. Hours come from the founder's Hackatime only, with the overlap against the application snapshot handled by `creditPrototypeHours` in `src/lib/prototypes/hours.ts`. There are no production rows.
- Hackatime totals and account ids can only be read with a user's own token, during that user's request (`readHackatimeToken`, `fetchProjects`, `fetchHackatimeId`). This is why each member has to add their own hours.
- Hours already claimed at application:
  - **Founder:** `applications.hackatime_seconds_snapshot`, `hackatime_id_enc`, and `content.hackatimeProject`. Aid applications have none.
  - **"Each pays" partners:** `application_members.hackatime_seconds_snapshot`, `hackatime_id_enc`, and `content_enc.hackatimeProject`.
- Team membership is fixed on the application in `application_members` (founder plus partners). `program_exits` marks a team that left the program.
- Slack outreach (in progress, already in the code):
  - `decidePrototype` queues a `review_update` DM to the founder and resets `prototypes.note_seen_at`.
  - `markPrototypeNoteSeen` sets that marker.
  - The segment keys `prototype_needs_changes_unseen` and `approved_no_prototype` are values of the Postgres enum `outreach_segment`.
- `syncReviewsToAirtable` already builds a list of candidates from several kinds of source, holds back anyone without a mailing address, and writes record ids back to the row each record came from.

## Goals / Non-Goals

**Goals:**
- Submitted ships are permanent. The database itself refuses to delete them, not just the app code.
- One rule for claimed hours, per person, per Hackatime account and project, used the same way by the draft, the submit and the admin page.
- Reuse the screenshot pipeline, the Airtable candidate pipeline and the admin feed merge.

**Non-Goals:**
- Updating Airtable records after sync, or deleting records when a ship turns out to be bad. Still done by hand.
- Matching hours across differently named Hackatime projects. Claims are tracked per account and project name, the same rule as before.
- Weekly reminders. The outreach segment covers "no recent ship", and sending stays manual.

## Decisions

### 1. Replace the tables with `ships`, `ship_contributions` and `ship_reviews`
```
ships
  id uuid pk, application_id fk (ON DELETE RESTRICT)
  number int NULL            -- assigned at first submit: max(number)+1 per application
  status ship_status         -- draft | submitted | needs_changes | approved | rejected
  content_enc                -- ShipContent { codeUrl, playableUrl, description, screenshotKey }
  saved_at, submitted_at, reviewed_at, reviewed_by_user_id
  message_enc                -- latest needs-changes note or rejection message (shown to the team)
  justification_enc          -- approval justification (internal, synced)
  message_seen_at            -- slack-outreach seen marker (was prototypes.note_seen_at)
  created_at
  UNIQUE (application_id, number)
  UNIQUE (application_id) WHERE status = 'draft'                          -- one draft
  UNIQUE (application_id) WHERE status IN ('submitted','needs_changes')   -- one in review

ship_contributions          -- one per member who added hours
  ship_id fk, user_id fk, PK (ship_id, user_id)
  project_enc               -- the Hackatime project name (encrypted like other project names)
  hackatime_id_enc
  logged_seconds            -- read from that member's Hackatime
  claimed_seconds           -- already claimed on that account+project when it was read
  put_in_seconds            -- the founder's split, 0..(logged - claimed)
  read_at
  airtable_record_id, airtable_synced_at
  CHECK put_in_seconds BETWEEN 0 AND greatest(logged_seconds - claimed_seconds, 0)

ship_reviews                -- append-only
  id, ship_id, decision (approve|needs_changes|reject), message_enc, justification_enc,
  decided_by_user_id, decided_at
  CHECK approve => justification; needs_changes|reject => message
```
Rejected is its own status and is final, so a team can always have both a rejected ship and a new draft. The 2-per-application partial unique indexes enforce "one draft, one in review" even when two requests race.

*Alternative considered:* adding `number` to `prototypes` and dropping the UNIQUE constraint. Rejected because per-member hours need their own table anyway, and the names would no longer match what the rows are.

### 2. The database refuses to delete or rewrite submitted ships
A `BEFORE DELETE` trigger on `ships` raises unless `OLD.status = 'draft'`. `ship_contributions` and `ship_reviews` raise unless their ship is a draft (reviews never belong to a draft, so reviews can never be deleted). A `BEFORE UPDATE` trigger on `ships` refuses changes to `content_enc` and `number` unless the old status is draft or needs_changes, and refuses any update once the status is approved or rejected, apart from `message_seen_at`. Contribution updates on approved or rejected ships are refused apart from the Airtable columns.

This is written as a hand-edited SQL migration, since drizzle-kit doesn't generate triggers. Test `TRUNCATE ... CASCADE` doesn't fire row triggers, so `resetDb` keeps working.

### 3. Claimed hours are calculated, not stored as a running total
`claimedBefore(userId, hackatimeId, project, { excludingShip })` adds up:
- the founder's application snapshot, if this person is the founder and the account and project match;
- the person's "each pays" partner snapshot, if the account and project match;
- `put_in_seconds` from this person's contributions to **approved** ships of any application, on the same account and project (decrypted and compared in the app).

`available = max(logged - claimed, 0)`. It's a pure function over loaded rows (`src/lib/prototypes/hours.ts`, replacing `creditPrototypeHours`) with unit tests. A running total would need repairing whenever a review changed, while calculating it each time stays correct automatically.

### 4. Adding hours, splitting and submitting
- **`addMyHours(user, project, token)`:** any member of an accepted, non-exited application. It goes onto the draft, or onto the ship that needs changes if there is one, and creates the draft if needed. It reads Hackatime, works out the claimed hours, and upserts the member's contribution. It keeps their `put_in` amount, lowered if it's now above what's available.
- **`saveShip(founder, content, screenshot, split, { submit })`:**
  - Founder only. Same validation and screenshot handling as before.
  - `split` maps userId to seconds.
  - On submit, inside a transaction that locks the application row:
    1. Check no other ship is open for review.
    2. Re-read the founder's hours using their token.
    3. Recompute every contribution's claimed hours, since another ship may have been approved since they were read.
    4. Check each `put_in` is no more than what's available.
    5. Check the total is at least 10h × team size.
    6. Give the ship a number (`max+1`) if it doesn't have one.
    7. Set it to submitted and reset the review columns.
- **Team size:** `count(application_members)` for the application.

### 5. Review via `decideShip(id, decision, message, justification)`
A conditional update `WHERE status = 'submitted'`, plus a `ship_reviews` insert, in one transaction. Approve writes the justification. Needs changes and reject write `message_enc`. All three reset `message_seen_at`, and all three queue `review_update` to the founder and every member with a contribution on the ship (deduplicated).

### 6. Portal
"Ship your prototype" contains:
- **Draft card.**
  - Founder: content form, a split table showing each member's project and available hours with an input for how much goes in, a running total against the minimum, "Save draft" and "Submit ship #N".
  - Partners: their own "Add my hours" picker and status.
  - The needs-changes note shows above the draft.
- **History.** Newest first. Number, status, date, hours per member, and the message for needs-changes and rejected ships.

The draft starts from the latest ship's content. The section stays under the existing "letter seen" gate. A team that left the program sees the history only.

### 7. Admin
The feed changes "prototype" rows to "ship" rows (`kind: "ship"`, label "Ship #N", total hours put in). The status filter includes `rejected`. `/admin/prototypes/[id]` becomes `/admin/ships/[id]` and shows the per-member table and the three-way `ShipDecisionForm`.

### 8. Airtable
The candidate kind becomes `{ kind: "ship_contribution"; shipId; userId }`. It's pending when the ship is approved, `put_in_seconds > 0` and there's no record id yet. Fields: ship content, the member's personal details, `loggedSeconds = logged`, `cappedSeconds = put_in`, and a `prototype: { shipNumber, claimedBeforeSeconds }` input. `buildFields` words the justification as "FELLOWS FUND™ prototype ship #N … Xh on this project were claimed before; Yh counted in this ship." Resync clears the contribution record ids.

### 9. Slack outreach adjustments
The segment keys stay the same (they're a database enum); only their queries and labels change:
- `prototype_needs_changes_unseen`: "Ship needs changes, not seen yet". The founder of an application whose ship is `needs_changes` with `message_seen_at IS NULL`.
- `approved_no_prototype`: "Accepted, no ship in the last 7 days". Founders of approved, non-exited applications with no ship `submitted_at` in the last 7 days.

`markPrototypeNoteSeen` becomes `markShipMessageSeen`, which marks needs-changes and rejected ships the founder has viewed.

## Risks / Trade-offs

- [A member renames their Hackatime project to escape claimed hours] → The admin page shows every member's project per ship next to their earlier ships and application project. The reviewer is the backstop.
- [A member's hours were read days before submit] → The amount put in is capped by what was available then, and claims are rechecked at submit. Hours only grow, so an old reading can only undercount.
- [Triggers make fixing mistakes by hand harder] → Intended. A real correction needs a deliberate migration that drops the trigger. Documented in `docs/airtable.md`.
- [Coordinating with the other session's slack-outreach code] → This change edits its prototype hooks directly (segments, seen, review-update recipients). Land it after slack-outreach's own tasks, or tell that session before applying.

## Migration Plan

1. Migration `0012_weekly_ships`: drop `prototype_reviews` and `prototypes` (no production rows) and the `prototype_status` / `prototype_decision` enums; create the ship enums, tables, indexes and checks; then hand-written triggers in the same file.
2. Deploy. No backfill.
3. Rollback: revert the migration (drop the ship tables, recreate the prototype tables from 0010/0011). There's no data to keep before launch.
