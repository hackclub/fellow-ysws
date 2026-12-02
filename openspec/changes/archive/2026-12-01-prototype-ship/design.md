# Design

## Context

- Shipped projects exist today only as the application fee: `ProjectContent` on the founder's application (`content_enc`), and `PartnerProjectContent` on `application_members` for "each pays" partners. Both are encrypted with per-row bindings.
- Applications store the founder's Hackatime account id (`hackatimeId`) and `hackatimeSecondsSnapshot` from submit time, both exposed via `toView()`. Aid applications have neither.
- `savePartnerProjectFromForm` (`src/lib/teams/partner-project.ts`) is the closest existing flow. It validates, reads hours and the account id with the user's own Hackatime token, prepares the screenshot, and runs the save inside `cleanupScreenshot` so a failed save doesn't leave an orphaned upload.
- `syncReviewsToAirtable` builds a `Candidate[]` from two sources ("application" and "member"), filters by mailing address, batches 10 at a time under an advisory lock, and writes record ids back per row. `resync` clears record ids on both tables.
- `listApplications` returns `ListRow`s from `applications` only. Admin decisions go through `decide()` with a conditional `UPDATE ... WHERE status = <expected>` so concurrent decisions fail as `already_decided`.
- The portal shows `ProgramSection` only after the acceptance letter has been read (`showProgram`).

## Goals / Non-Goals

**Goals:**
- Reuse the partner-project save pipeline and the Airtable candidate pipeline instead of building parallel ones.
- Keep the prototype's lifecycle separate from the application's status machine and its DB checks.

**Non-Goals:**
- More than one prototype per team, or a prototype per member.
- Updating or deleting Airtable records after sync, including if a prototype is later found to be a problem. Deleting it by hand in Airtable stays the process.
- Crediting partners' Hackatime hours.
- Notifications (email/Slack) when a prototype is reviewed. The portal shows the status.

## Decisions

### 1. A separate `prototypes` table
```
prototypes
  id                      uuid pk
  application_id          fk -> applications, UNIQUE
  status                  prototype_status: draft | submitted | needs_changes | approved
  content_enc             PrototypeContent, binding (prototypes, id, "content_enc")
  hackatime_id_enc        founder's account id at last save
  logged_seconds          int
  overlap_seconds         int  (0 when no overlap)
  credited_seconds        int  (logged - overlap, floored at 0)
  saved_at / submitted_at
  reviewed_at / reviewed_by_user_id / note_enc / justification_enc   (latest review)
  airtable_record_id / airtable_synced_at
  created_at
```
CHECKs: `credited_seconds = greatest(logged_seconds - overlap_seconds, 0)`; `status = 'approved'` requires `reviewed_at`, `reviewed_by_user_id`, `justification_enc`; `status = 'needs_changes'` requires `note_enc`; `airtable_record_id IS NULL OR status = 'approved'`.

Review history (the spec requires earlier "needs changes" notes to be kept) goes in a small `prototype_reviews` table: `prototype_id, decision, note_enc, justification_enc, decided_by_user_id, decided_at`. The latest-review columns on `prototypes` are a denormalised copy so the portal and feed don't need a join.

*Alternative considered:* status columns on `applications`. Rejected because the application's status checks (`applications_decision_recorded` and others) and `toView` would have to handle a second, independent lifecycle.

### 2. `PrototypeContent` and validation
`PrototypeContent = { hackatimeProject, codeUrl, playableUrl, description, screenshotKey? }`. In `shared.ts`, `projectFields` is split so `heardFrom` is optional, and `validatePrototype()` reuses the same `codeUrl`, `playableUrl` and `description` rules. The client form is built from `PartnerProjectForm`'s parts (`ProjectPicker`, `Field`, `ScreenshotField`, `TextArea`) as a new `PrototypeForm`, not by adding flags to `PartnerProjectForm`.

### 3. Hour crediting is a pure function
```
creditPrototypeHours({ logged, prototypeAccount, prototypeProject, application })
  application = { hackatimeId, hackatimeProject, snapshotSeconds } | null  (null for aid)
  overlap = application && same account && same project name ? min(snapshot, logged) : 0
  -> { logged, overlap, credited: logged - overlap }
```
It lives in `src/lib/prototypes/hours.ts` and is unit tested. The application's `hackatimeProject` comes from its decrypted `ProjectContent`, and `hackatimeId` and `snapshot` come from `toView()`. Partner projects are never compared: they're on different accounts, and only the founder's hours count.

### 4. Save and submit are one server function with an intent
`savePrototype(user, input, token, screenshot, { submit: boolean })` follows `savePartnerProjectFromForm`: validate → Hackatime (projects + account id) → `prepareScreenshot` → `cleanupScreenshot(() => tx)`. In the transaction:
- load the application with `FOR UPDATE`, and require `status = 'approved'`, `superseded_by_id IS NULL` and `application.user_id = user.id`;
- upsert the prototype only if its status is `draft` or `needs_changes`, otherwise refuse as `locked`;
- `submit: true` sets `status = 'submitted'` and `submitted_at`.

Refusal reasons: `not_accepted | not_founder | locked | screenshot_required`. They're mapped to copy the same way `REFUSED` is in `partner-project.ts`.

### 5. Review via a dedicated `decidePrototype()`
It's separate from `decide()` because the rules differ (no rounds, no team lifecycle, no funnel). It does a conditional `UPDATE prototypes SET ... WHERE id = $1 AND status = 'submitted'`. 0 rows means `already_decided`. In the same transaction it inserts a `prototype_reviews` row. It's guarded by `assertAdmin()` in the service and on the page, following the per-page guard rule.

### 6. Mixed admin feed
`listApplications` becomes a feed: it runs the existing query plus a prototype query (`status <> 'draft'`, joined to the application and the founder's user for the name), and merges them sorted by `submitted_at` / `created_at` descending. `ListRow` gains `type: "application" | "prototype"` and a `href`. The filter's `kind` becomes `type` with values `project | aid | prototype`. When the type is `prototype`, the status filter uses `PROTOTYPE_ADMIN_LABEL`. The list stays small enough (one program cohort) that an in-memory merge is fine, so a SQL UNION isn't needed.

### 7. Airtable: a third candidate kind
`Candidate.target` gains `{ kind: "prototype"; id }`. Prototypes are pending when `status = 'approved' AND airtable_record_id IS NULL`. Fields: `content` (cast to the shape `buildFields` reads, with `heardFrom: ""`), `loggedSeconds = logged_seconds`, `cappedSeconds = credited_seconds`, `submittedAt = submitted_at`. The justification is the review justification, followed by an overlap line when `overlap_seconds > 0`: "same hackatime project as the application; Xh already claimed there." `countPendingSync` adds the prototype count, and `resync` clears `prototypes.airtable_record_id`. `buildFields` is unchanged apart from tolerating an empty `heardFrom`.

### 8. Portal placement
For the founder, a "Ship your prototype" section renders below `ProgramSection`, under the same `showProgram` gate so it never spoils the letter. It shows:
- **draft / needs_changes:** the form, the needs-changes note (if any) above it, a live "credited: Xh (Yh overlap with your application)" line after each save, and two buttons, "Save draft" and "Submit for review".
- **submitted:** a read-only summary saying it's under review.
- **approved:** a read-only summary saying it's shipped.

Partners get a status line with the "founder ships, founder's hours count" copy.

## Risks / Trade-offs

- [Founder renames the Hackatime project to avoid the overlap check] → The admin page shows both project names and the application snapshot next to each other. The reviewer is the backstop, which is why review comes before sync.
- [Hours change between submit and sync] → Credited hours are frozen at submit, matching how application snapshots work. A later sync doesn't re-read Hackatime.
- [0h prototypes reach Airtable] → This is allowed by decision. The admin page and feed call out 0h so it's a conscious approval.
- [Approved prototype later found to be bad] → There's no un-approve. The record is deleted by hand in Airtable, same as round-2 fraud today.
- [Depends on the unfinished `project-screenshot` change] → Land that change first. This change only consumes `ScreenshotField`, `prepareScreenshot`/`cleanupScreenshot` and `screenshotUrl`.

## Migration Plan

1. Drizzle migration: create `prototype_status`, then `prototypes` and `prototype_reviews` with their checks. It's additive only, so no backfill is needed.
2. Deploy. Existing applications and Airtable records are untouched.
3. Rollback: drop the two tables and the enum. No other table is altered.

## Open Questions

- Copy for the portal section and the status labels (for example, "Shipped" vs "Approved" on the applicant side). It can be settled during implementation without changing behavior.
