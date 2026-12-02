# Tasks

## 1. Config and Slack setup

- [x] 1.1 Add `SLACK_USER_TOKEN` (optional, `xoxp-` prefix check when set) and `SLACK_API_URL` (default `https://slack.com/api`) to the schema in `src/lib/env.ts`. Verify with `src/lib/env.test.ts`: a missing token parses, a non-`xoxp-` token is rejected with a readable message, and an empty string counts as unset.
- [x] 1.2 Add a Slack section to `.env.example` with `SLACK_USER_TOKEN=` and a comment covering: optional, user token (not bot), user scopes `chat:write im:write mpim:write`, token rotation off, admin replies are sent as the token owner, and a pointer to `docs/slack.md`. Verify the comment matches `src/lib/env.ts` and that `.env.example` contains no real values.
- [x] 1.3 Write `docs/slack.md` covering app creation, user scopes, turning rotation off, installing to the workspace (which may need workspace admin approval), copying the User OAuth Token, the "only the token owner's replies are mirrored" rule, and a first-test-DM checklist. Link it from `README.md`'s env/integrations section. Verify the links resolve.

## 2. Data model

- [x] 2.1 In `src/db/schema.ts`, add enums `program_milestone_state`, `program_thread_kind`, `program_thread_state`, `program_message_role`, `program_slack_status` and tables `program_milestones`, `program_notes`, `program_threads`, `program_messages`, `program_exits` with the checks from design §2 (state/timestamp consistency, `paid` requires an amount, non-negative cents, `slack_status` only on admin messages). Verify `npm run typecheck` passes.
- [x] 2.2 Generate `drizzle/0009_team_crm.sql` (additive only). Verify it applies cleanly on a database with existing applications, and that `src/db/migrations.int.test.ts` and `drizzle-kit check` pass.
- [x] 2.3 Add binding helpers for every new `_enc` column, following the existing `<table>:<column>:<id>` style. Extend `src/db/plaintext.int.test.ts` to write a note, milestone, paid note, message and exit reason with known strings, then assert none appear in a raw dump. Verify the test passes.
- [x] 2.4 Extend `src/db/constraints.int.test.ts`: paid without an amount fails, hit without `hit_at` fails, a second exit row for the same application fails. Verify it passes.

## 3. Program membership and admin CRM (server)

- [x] 3.1 Create `src/lib/program/membership.ts` with `programFor(userId)` (approved, live, project application the user is on via `application_members`, plus role, roster and exit state) and `programByApplication(id)` (admin side, null for aid or non-approved). Verify with an integration test: founder and partner of an approved team resolve to it, a solo founder resolves with one member, aid/interview/rejected resolve to null.
- [x] 3.2 Create `src/lib/program/admin.ts` with `assertAdmin()` on every export: `listPrograms()` (founder, member count, milestone counts including owed, left flag, unread-flag and unseen-exit flag, flagged first), `getProgram(id)` (marks `admin_seen_at` on the exit), and `addNote`. Verify with an integration test covering flag ordering, note order and author, blank note refused, and non-admin callers getting `ForbiddenError`.
- [x] 3.3 Add milestone functions to `admin.ts`: `addMilestone`, `editMilestone` (not paid), `deleteMilestone` (open only), `markHit`, `undoHit`, `markPaid(amount default, note)`, `undoPaid`, all as conditional updates on the expected state. When the team has left, refuse everything except `markPaid`. Verify with an integration test for every transition in the program-crm and program-exit specs, including skip-step refusals and a concurrent double `markHit`.
- [x] 3.4 Confirm `src/lib/airtable/sync.ts` reads no program tables. Add an assertion in `sync.int.test.ts` that a synced approved team with milestones and notes sends the same fields as before. Verify it passes.

## 4. Requests and threads (server)

- [x] 4.1 Create `src/lib/program/team.ts`: `portalProgram(user)` (milestones without the hit/paid-by or paid note, threads with team-unread), `openRequest(kind, body)`, `replyAsTeam(threadId, body)` (reopens a resolved thread), `markTeamRead(threadId)`. All of them resolve access through `programFor` and refuse after exit. Verify with an integration test: a partner can open a request, a non-member gets not found, a reply after exit is refused, a reply on a resolved thread reopens it and sets the admin-unread flag.
- [x] 4.2 Add `getThread`, `replyAsAdmin`, `resolveThread`, `reopenThread` and `markAdminRead` to `admin.ts`. Verify with an integration test that messages are in order with correct roles, admin read clears the flag in `listPrograms`, and resolve/reopen are refused on closed threads.

## 5. Slack mirroring

- [x] 5.1 Create `src/lib/slack.ts` with `slackConfigured()`, `tokenOwner()` (`auth.test`, cached), and `postToTeam(slackIds, text)` (`conversations.open` then `chat.postMessage`, `unfurl_links=false`, 5s timeout, typed errors, never logs the token). Add a fake Slack server for tests (pattern: `test/fake-screenshots.ts` / the Airtable fake). Verify with unit tests: one id gives a DM, several ids give one group DM call, a Slack `ok:false` error maps to a failure with its error code.
- [x] 5.2 Wire mirroring into `replyAsAdmin`: commit the message first, then compute the skip reason (`not_configured`, `sender_not_token_owner`, `no_member_slack_ids`, `team_left`) or post `body + "\n\n(reply on the platform: <APP_URL>/submissions/requests/<id>)"`, then record `slack_status`, `slack_detail` (including the count of members not reached) and `slack_ts`. Add `retrySlack(messageId)` for failed admin messages only. Verify with an integration test against the fake: sent, each skip reason, a failure that still saves the reply then a retry that succeeds, and team messages never posted.

## 6. Exit (server)

- [x] 6.1 Add `leaveProgram(reason, acknowledged)` to `team.ts`: founder only, non-empty reason, `acknowledged === true`, one transaction that inserts `program_exits` and closes all threads. Verify with an integration test: a partner is refused, missing ack or reason is refused, a second exit is refused with the original unchanged, threads become `closed`, the application stays `approved`.

## 7. Admin UI

- [x] 7.1 Add the `/admin/program` page (with `requireAdmin`): a table of teams with flag markers, a left badge, and milestone progress/owed. Add a "Program" link to the admin nav in `src/app/admin/layout.tsx`. Verify with an e2e test that an admin sees an approved team flagged after a team request.
- [x] 7.2 Add the `/admin/program/[applicationId]` page (with `requireAdmin`, UUID check, `notFound` for non-program): exit banner (founder, date, reason), milestones with add/edit/delete/hit/paid/undo forms, notes timeline with an add form, and a thread list with unread markers. Add server actions in `src/app/admin/program/actions.ts`. Verify with component tests for the milestone form (amount optional, paid only offered when hit and funded) and an e2e test of add milestone → hit → paid.
- [x] 7.3 Add the `/admin/program/[applicationId]/threads/[threadId]` page (with `requireAdmin`; marks read): messages, a reply form, resolve/reopen, a per-message Slack status ("sent", "not sent: <reason>", "failed" + retry, "not reached: N"). Verify with an e2e test that an admin reply appears for the team and shows its Slack status.
- [x] 7.4 Link to the program page from `src/app/admin/applications/[id]/page.tsx` when the application is an approved project. Verify it's absent on aid and on non-approved applications.

## 8. Applicant portal UI

- [x] 8.1 Add a "Program" section to `src/app/submissions/page.tsx` for program members: read-only milestones (title, goal, amount or "unpaid", state), a requests list with new-reply dots, "Request a meeting" / "Request a resource" forms, and a founder-only "Leave the program" link. After exit, show the "your team left the program" notice and a read-only view. Verify with component tests for founder vs partner and before vs after exit.
- [x] 8.2 Add the `/submissions/requests/[threadId]` page (with `requireUser`, `notFound` for non-members; marks team-read): messages (admins labeled as the program team), a reply box unless closed. Verify with an e2e test of the full back-and-forth between a partner and an admin.
- [x] 8.3 Add the `/submissions/leave` page (with `requireUser`, founder only, otherwise redirect to `/submissions`): a required reason, a required acknowledgement checkbox ("I understand I cannot unship this project or ship it anywhere else"), and confirm. Verify with an e2e test: the founder leaves, the partner sees the notice, the admin list shows the team flagged as left.

## 9. Integration checks

- [x] 9.1 Run `npm run typecheck`, `npm run lint`, unit, integration and e2e suites. Verify all pass.
- [ ] 9.2 Manual check with the real `SLACK_USER_TOKEN` against a test team: one admin reply arrives as a group DM from the admin's own account with the platform link, and it shows (or doesn't show) a "via app" label. Record the result in `docs/slack.md`.

## Workflow follow-up

- Archive the change once implemented and reviewed (`/opsx:archive`).
