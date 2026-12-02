# Tasks

## 1. Config and data model

- [x] 1.1 Add `SLACK_WORKER` (`on`/`off`, default `off`) to `src/lib/env.ts`, and add it to `.env.example` with a comment. Verify with `src/lib/env.test.ts`: unset parses as `off`, and an invalid value is rejected.
- [x] 1.2 In `src/db/schema.ts`:
  - Add enums `slack_dm_kind` (welcome, review_update, campaign, stop_confirm), `slack_dm_state` (queued, sending, sent, skipped, failed), `slack_suppression_reason` (stop, deleted) and `outreach_segment` (the five segments).
  - Add tables `slack_campaigns`, `slack_dms`, `slack_suppressions`, `slack_poll_cursors`, and a single-row `outreach_status`, with the unique and partial indexes from design §1, §4, §5 and §8. Add a check that `campaign_id` is set if and only if `kind = 'campaign'`.
  - Add nullable `applications.decision_seen_at` and `prototypes.note_seen_at`.

  Verify `npm run typecheck` passes.
- [x] 1.3 Generate `drizzle/0011_slack_outreach.sql` (additive only). Verify it applies on a database with existing data, and that `drizzle-kit check` and the migrations integration test pass.
- [x] 1.4 Extend `src/db/constraints.int.test.ts`:
  - A second queued review_update for one user conflicts.
  - A second welcome for one user conflicts.
  - A duplicate (campaign, user) conflicts.
  - A campaign row without `campaign_id` fails.

  Verify it passes.

## 2. Slack client

- [x] 2.1 Add to `src/lib/slack.ts`:
  - `openDm(slackId)`, which calls `conversations.open` with one user and returns the channel id.
  - `postDm(channel, text)`, which calls `chat.postMessage` with unfurling off and returns the ts.
  - `dmHistory(channel, oldest)`, which calls `conversations.history` and returns `{ user, text, ts }[]`.

  Keep `postToTeam` unchanged. Verify in `src/lib/slack.test.ts` against the fake: the right params are sent, errors map to `SlackError` codes, and the token never appears in an error.
- [x] 2.2 Extend the fake Slack in `test/fake-providers.ts` to:
  - record opened DMs and posted messages
  - serve scripted history per channel
  - fail on demand, including `missing_scope` and `ratelimited`

  Verify the existing CRM Slack tests still pass.

## 3. Outbox, suppression and sender

- [x] 3.1 Create `src/lib/outreach/messages.ts` with:
  - fixed copy for welcome, review_update and stop_confirm
  - `renderTemplate(template, recipient)`, supporting `{first_name}` (given name, then first word of name, then "there"), `{name}`, `{dashboard_url}` and `{apply_url}`
  - `validateTemplate()`, which rejects empty text, unknown placeholders, and anything over 3000 characters

  Verify with unit tests for each fallback, unknown placeholder, and length limit, and that review_update copy contains no status words.
- [x] 3.2 Create `src/lib/outreach/queue.ts` with:
  - `enqueue(tx, { userId, kind, campaignId? })`, using `ON CONFLICT DO NOTHING`
  - `isSuppressed(conn, hcIdHash)`
  - `suppress(tx, hcIdHash, reason)` and `unsuppressDeleted(tx, hcIdHash)`

  Verify with an integration test:
  - Queuing review_update twice before sending leaves one row.
  - Queuing again after the first is sent adds a new row.
  - `unsuppressDeleted` leaves a `stop` row in place.
- [x] 3.3 Create `src/lib/outreach/worker.ts` `tick()` per design §3:
  - advisory lock
  - claim with `SKIP LOCKED`
  - per-row re-checks: not_configured, suppressed (stop_confirm passes a stop suppression once), banned (campaign only), expired, no_slack_id, self
  - about a 1s gap between sends
  - retries with backoff up to 3 attempts
  - startup sweep of `sending` rows stuck for more than 10 minutes to `failed/interrupted`
  - poll cursor upsert on each send
  - `outreach_status` updates

  Verify with an integration test against the fake Slack covering every skip reason, retry then failure, a stuck-row sweep, and two concurrent `tick()` calls sending each row exactly once. Inject a zero send gap in tests.
- [x] 3.4 Add STOP polling to `tick()` per design §5:
  - poll up to 40 channels active in the last 30 days, oldest first
  - ignore the token owner's messages
  - whole-word `stop|unsubscribe` match, case-insensitive
  - on a match, in one transaction: suppress, skip that user's queued rows, queue stop_confirm
  - advance the cursor
  - record poll errors in `outreach_status`

  Verify with an integration test covering "STOP TEXTING ME" (suppresses, skips the queued campaign row, sends one confirm), "nonstop" (ignored), the admin's own "stop" (ignored), a second "stop" (no second confirm), and `missing_scope` (sending continues, error recorded). Also check that no reply text is written to the database (grep a raw dump for the test string).
- [x] 3.5 Create `src/instrumentation.ts`. In the nodejs runtime, when `SLACK_WORKER=on`, it starts a 60s interval running `tick()` behind a module-level guard, catching and logging errors without message text. Verify manually: `npm run dev` with the worker off logs nothing and sends nothing; with it on, a queued row against the fake URL is processed within a minute.
- [x] 3.6 Update `docs/slack.md`:
  - add `im:history` to the user scopes and explain why
  - document reinstalling the app
  - add `SLACK_WORKER`
  - describe how outreach DMs are queued and throttled
  - describe STOP and delete suppression and that they're permanent
  - note that reply text is never stored
  - add an outreach first-test checklist

  Update the Slack comment in `.env.example` to match. Verify the docs' scope list matches the code's calls.

## 4. Automated DMs and suppression hooks

- [x] 4.1 In `src/lib/auth/flows.ts` `finishHackClub`, when `upsertUser` returns `created`, enqueue welcome. Verify in `src/lib/auth/flows.int.test.ts`: first sign-in queues one welcome, a second sign-in queues none.
- [x] 4.2 In `src/lib/admin/service.ts` `decide()`, inside the transaction, reset `decision_seen_at` to null and enqueue review_update for every `application_members` row of the application. Verify in `src/lib/admin/admin.int.test.ts` for needs changes, fraud and an interview-round decision: all members are queued, and a rejected decision (for example `already_decided`) queues nothing.
- [x] 4.3 In `src/lib/prototypes/admin.ts` `decidePrototype()`, inside the transaction, reset `note_seen_at` and enqueue review_update for the founder. Verify in `src/lib/prototypes/prototype.int.test.ts`: approve and needs changes each queue one, and deciding the application and the prototype back to back leaves one queued row.
- [x] 4.4 In `src/lib/applications/service.ts`:
  - `deleteApplication()` inserts a `deleted` suppression for the acting user's `hc_id_hash`.
  - `submitApplication()` removes the submitter's `deleted` suppression.

  Verify in `src/lib/applications/service.int.test.ts`:
  - Deleting suppresses the founder but not their released partners.
  - Resubmitting lifts it.
  - A user with both `stop` and `deleted` stays suppressed after submitting.

## 5. Seen markers

- [x] 5.1 Set `applications.decision_seen_at` (only if null) when an application member loads `/submissions/decision`. Set `prototypes.note_seen_at` (only if null) when the founder loads `/submissions` while their prototype is `needs_changes`. Do it in the existing server data loaders, not client effects. Verify with an integration test of the loader functions, and that an admin viewing the application doesn't set either marker.

## 6. Campaigns

- [x] 6.1 Create `src/lib/outreach/segments.ts`, with one query per segment per design §7, excluding `program_bans`, plus an optional sign-in date range. Add `previewSegment()`, which decrypts PII in batches and returns recipients with name, a has-Slack-id flag, and suppression state. Verify with an integration test that builds one user per segment boundary: signed in only, started only, submitted, needs changes seen vs unseen, prototype draft vs submitted, banned, and outside the date range.
- [x] 6.2 Create `src/lib/outreach/campaigns.ts`, calling `assertAdmin()` on every export:
  - `preview({ segment, from?, to?, template })`: counts by outcome, names, rendered sample, and a fresh campaign id
  - `createCampaign({ id, ... })`: re-validate, re-run the segment, insert the campaign and delivery rows idempotently
  - `listCampaigns()`: per-state and per-skip-reason counts

  Verify with an integration test: a non-admin is refused, a double create queues once, someone joining the segment after creation isn't added, and suppressed people are counted but not queued.
- [x] 6.3 On `src/app/admin/funnel/page.tsx`, add a "Message a segment" panel:
  - segment select, an "apply date range" checkbox, and a template textarea with a placeholder legend
  - a server-action preview showing counts, names, the rendered sample and any validation errors
  - a confirm button labelled "Send to N people" carrying the campaign id
  - a campaigns table and a worker status line (last tick, STOP-check error if any)

  Keep `requireAdmin` on the page and `assertAdmin` in the actions. Verify the page renders with no campaigns and with a sent one.
- [x] 6.4 Add an e2e test in `e2e/admin.spec.ts`. The admin:
  - previews `signed_in_not_started` with a `{frist_name}` typo and sees the error
  - fixes it, previews again and sees the right count and sample
  - sends, and sees the campaign listed with queued rows

  Also check that a non-admin gets not found on `/admin/funnel`. Verify that `npx playwright test e2e/admin.spec.ts` passes.

## 7. Integration check

- [x] 7.1 With the fake Slack and the worker invoked directly, run one end-to-end path:
  1. First sign-in, then the welcome is sent.
  2. Submit, then needs changes, then the review_update is sent with no status words.
  3. A scripted "STOP" reply, then the confirmation is sent.
  4. A later prototype review queues a row that ends skipped/suppressed.

  Verify that `npm test` and `npm run test:int` pass in full.

## Workflow follow-up

- Add `im:history` to the real Slack app and reinstall. Deploy with `SLACK_WORKER=off`, run the outreach first-test checklist in `docs/slack.md`, then turn the worker on.
- Archive the change after review.
