# Design

## Context

See proposal.md for motivation and the specs for requirements. Constraints from the current code:

- `applications` rows are replaced through `superseded_by_id`, but the `applications_only_rejected_superseded` check means an **approved** application is never superseded. `teams` is optional: solo project applications are stored with `team_id` NULL, and `application_members` always holds the frozen roster (one founder row for solo).
- Personal free text is stored in `*_enc` columns using `encrypt(value, binding)` from `src/lib/crypto.ts`, and `src/db/plaintext.int.test.ts` checks that PII never lands in plaintext.
- Admin pages call `requireAdmin` in every page, and the admin data layer calls `assertAdmin` (see `src/lib/auth/guards.ts`). The layout guard alone is not enough.
- Users' Slack IDs live inside `users.pii_enc` (`{ hcId, name, email, slackId }`). They can be missing.
- Env is validated by the zod schema in `src/lib/env.ts`, and the integrations are optional (Airtable, R2). The user has already set `SLACK_USER_TOKEN` in `.env`.

## Goals / Non-Goals

**Goals:**
- One program record per approved project application, with notes, milestones, threads and exit hanging off it.
- Slack mirroring that is best-effort and can't break or slow the main write path into failure.
- Every write path enforced server-side (admin vs. team member vs. founder), not only in the UI.

**Non-Goals:**
- Live updates (websockets, SSE, polling). Pages are server-rendered, and actions revalidate.
- Reading Slack replies back into the platform, Slack for anything other than admin thread replies.
- Edit or delete for notes and messages (append-only keeps the record honest).
- Background job infrastructure. Slack posting is inline with a short timeout, plus a manual retry.

## Decisions

### 1. Anchor everything on the approved application id
Program tables reference `applications.id` of the approved project application (`program_application_id`), not `teams.id`.
- Works for solo founders (no team row) and teams alike.
- Stable: approved applications are never superseded.
- Roster = `application_members` for that application, and founder = `applications.user_id`. Membership is frozen at submit, which matches who was accepted.
- *Alternative:* key on `teams.id`. Rejected because solo applications have no team, and team rows track pre-submit membership, not the accepted roster.

A helper `programFor(user)` resolves "the approved project application this user is a member of, if any" via `application_members` joined to `applications` (status `approved`, kind `project`, `superseded_by_id` NULL). Every team-side action goes through it, so access is never decided by a client-supplied id alone.

### 2. Data model (one migration, `drizzle/0009_team_crm.sql`)

```
program_milestones
  id uuid pk, application_id fk -> applications
  content_enc            -- { title, goal }
  amount_cents int NULL  -- NULL = unpaid milestone; CHECK >= 0
  state enum(open, hit, paid) default open
  hit_at, hit_by_user_id
  paid_at, paid_by_user_id, paid_amount_cents, paid_note_enc
  position int, created_by_user_id, created_at
  CHECK state/timestamps consistent; CHECK paid => amount_cents NOT NULL

program_notes
  id uuid pk, application_id fk, author_user_id fk, body_enc, created_at

program_threads
  id uuid pk, application_id fk
  kind enum(meeting, resource)
  state enum(open, resolved, closed)
  opened_by_user_id, created_at
  last_team_message_at, last_admin_message_at
  admin_read_at, team_read_at

program_messages
  id uuid pk, thread_id fk, author_user_id fk
  author_role enum(team, admin), body_enc, created_at
  slack_status enum(sent, skipped, failed) NULL   -- admin messages only
  slack_detail text NULL   -- non-PII reason / error code / unreached count
  slack_ts text NULL       -- Slack message ts once sent

program_exits
  application_id pk fk, founder_user_id fk
  reason_enc, acknowledged_at, created_at, admin_seen_at
```

- Unread is derived: admin unread = `last_team_message_at > coalesce(admin_read_at, -inf)`, team unread similarly. Read markers are per thread, not per user. That's enough for a small admin group and teams of 4 or fewer.
- Encryption bindings follow the existing `<table>:<column>:<id>` style so ciphertext can't be swapped between rows.
- Thread `closed` is only set by an exit, and it's terminal.
- *Alternative:* one generic `program_events` table. Rejected because the state machines and constraints are clearer as separate tables.

### 3. Service layer: `src/lib/program/`
- `admin.ts`: list and detail for the admin side, notes, milestone CRUD and transitions, admin replies, resolve/reopen, retry Slack. Every export calls `assertAdmin()` first.
- `team.ts`: portal state, open request, reply, mark read, leave. Every export resolves the caller with `programFor(user)` and checks the exit state and founder role server-side.
- Milestone transitions use a conditional `UPDATE ... WHERE state = <expected>` so double clicks and races can't skip steps.
- Exit: a single transaction inserts `program_exits` (PK prevents a second exit) and sets every thread of the application to `closed`.

### 4. Slack client: `src/lib/slack.ts`
- Uses `fetch` against `https://slack.com/api/*` with the user token (no SDK dependency). `SLACK_API_URL` in env (default `https://slack.com/api`) so tests can point at a fake, like `AIRTABLE_API_URL`.
- `tokenOwner()`: `auth.test`, cached per process, returns the owner's Slack user id.
- `postToTeam(memberSlackIds, text)`: `conversations.open` with `users=<ids>`. Two or more ids give a group DM, one gives a DM, and the token owner is implicit. Then `chat.postMessage` with `channel`, `text`, `unfurl_links=false`. Teams have at most 4 members, which is well under Slack's group DM limit, so no fan-out fallback is needed.
- Message text: the reply body, a blank line, then `(reply on the platform: <APP_URL>/submissions/requests/<threadId>)`.
- Flow in the admin reply action: save the message first (committed), then try Slack with a ~5s timeout, then update `slack_status`/`slack_detail`. Skip reasons: `not_configured`, `sender_not_token_owner`, `no_member_slack_ids`, `team_left`. The replying admin's Slack id comes from their decrypted PII and is compared with `tokenOwner()`.
- *Alternative:* bot token with a custom display name. Rejected because the user wants messages to read as personal.

### 5. Routes and UI
- Admin: `/admin/program` (list, flagged first), `/admin/program/[applicationId]` (exit banner, milestones, notes, threads), `/admin/program/[applicationId]/threads/[threadId]`. Each page calls `requireAdmin`. Plus a "Program" nav link and a link from `/admin/applications/[id]` when approved.
- Portal: a "Program" section on `/submissions` for accepted members (milestones, request list with unread dots, new-request buttons, founder-only leave link), plus `/submissions/requests/[threadId]` and `/submissions/leave`. Each page calls `requireUser`.
- Forms are server actions with `useActionState`, matching `DecisionForm` / `LeaveButton` patterns. Opening a thread page marks it read on the server.

## Risks / Trade-offs

- [The user token can post anywhere the admin can] → Request only `chat:write`, `im:write`, `mpim:write`. Never log the token, and only post to conversations opened from team members' ids.
- [Hack Club's Slack workspace may require admin approval for the app] → Mirroring stays optional, and replies work without it (`not_configured`).
- [Slack shows "via app" on user-token posts] → Verify with one test DM before rollout. If it does, the content is still correct, and only the look differs.
- [Team replies on Slack instead of the platform] → Every DM ends with the platform link. Slack replies are not captured (accepted limitation).
- [Inline Slack call adds latency to an admin reply] → Short timeout. The message is already committed, and failures are retryable.
- [Frozen roster: a partner added after acceptance isn't in the program] → Matches how accepted rosters work today. Changing rosters is out of scope.
- [Shared per-thread read markers] → One admin reading clears the flag for all admins. That's acceptable for a small team.

## Migration Plan

1. Generate and apply `0009_team_crm` (additive only: new enums and tables, no changes to existing rows).
2. Deploy with `SLACK_USER_TOKEN` unset first if desired. Everything works, and replies are marked `not_configured`.
3. Set `SLACK_USER_TOKEN` and send one test reply to confirm how it looks.
4. Rollback: revert the deploy. The new tables are unused by old code and can be dropped by a down migration.
