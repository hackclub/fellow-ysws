# Design

## Context

- `src/lib/slack.ts` already calls Slack's Web API with `fetch`, using the user token `SLACK_USER_TOKEN` (xoxp-). It has a 5s timeout, `tokenOwner()` via `auth.test`, and `postToTeam()` for group DMs. Tests point `SLACK_API_URL` at a fake (`https://slack.test/api`).
- The token today has `chat:write`, `im:write` and `mpim:write`. It can't read DMs.
- Names and Slack ids exist only inside `users.pii_enc` (`{ hcId, name, email, slackId, givenName, ... }`), encrypted per user. SQL can select segments by status and funnel event, but names and Slack ids have to be decrypted in the app.
- `upsertUser()` already returns `created`. That gives an exact "first sign-in" signal, with no race on concurrent sign-ins.
- `decide()` and `decidePrototype()` each run in a single transaction. `deleteApplication()` and `submitApplication()` lock the user with `lockUser()`.
- `application_members` holds the founder and partners per application, with a `role` column.
- The app runs as one long-lived `next start` process in a cloud container. There's no cron, no API routes, and no `instrumentation.ts` yet.
- team-crm's non-goal of "no background job infrastructure" was about CRM replies. This change introduces the first background job, on purpose.

## Goals / Non-Goals

**Goals:**
- A single path for every participant DM: queue, then the sender, then a recorded outcome.
- Opt-out is checked at the last moment, so no gap between queuing and sending can leak a DM.
- No new runtime dependency or extra service.

**Non-Goals:**
- Storing or showing participants' Slack replies. Replies are only scanned for STOP.
- Moving CRM thread replies (`postToTeam`) onto the queue. They stay inline, as built in team-crm.
- Scheduling campaigns for later, A/B tests, or rich Slack blocks. Messages are plain text.
- Editing the automated copy from the UI. It lives in code.

## Decisions

### 1. Transactional outbox in Postgres
A `slack_dms` row is inserted in the same transaction as the event that triggers it: the decision, the prototype review, or the campaign create. The welcome DM goes in right after `upsertUser` when `created` is true; it doesn't need to share a transaction because `created` is decided exactly once.

```
slack_dms
  id uuid pk
  user_id uuid fk users           -- recipient
  kind enum(welcome, review_update, campaign, stop_confirm)
  campaign_id uuid fk NULL        -- set iff kind = campaign
  state enum(queued, sending, sent, skipped, failed)
  send_after timestamptz          -- now() for everything today
  attempts int default 0
  detail text NULL                -- skip reason or Slack error code, never the token or text
  channel_id text NULL, slack_ts text NULL
  created_at, updated_at
  unique (campaign_id, user_id)                                  -- one per person per campaign
  unique (user_id) where kind = 'welcome'                        -- belt and braces
  unique (user_id) where kind = 'review_update' and state = 'queued'   -- collapses duplicate review updates
  index (state, send_after)
```

Review-update de-duplication is the partial unique index plus `ON CONFLICT DO NOTHING`, so it's race-free without extra locking.

*Alternative:* send inline with a timeout, like CRM replies. Rejected: bulk sends must be throttled to about 1/sec, and a decision shouldn't wait on Slack.

### 2. Render at send time and store no bodies
- Campaign rows don't store rendered text. The sender decrypts the recipient's PII and renders `slack_campaigns.template`.
- Automated kinds use fixed copy in `src/lib/outreach/messages.ts`.
- No message bodies with PII are stored, only the template, which an admin wrote and which contains placeholders, not names.

### 3. Sender runs inside the app process
- `src/instrumentation.ts` `register()`: when `NEXT_RUNTIME === "nodejs"` and `env().SLACK_WORKER === "on"`, it starts `setInterval(tick, 60_000)`.
- A module-level guard prevents a second interval from hot reload. Each tick is wrapped so an error never crashes the process.
- `tick()`:
  1. Take `pg_try_advisory_lock(hashtext('slack-outreach'))` on a dedicated connection. If it isn't granted, return. Unlock in `finally`.
  2. Run the reply poll (decision 5).
  3. Claim up to 50 due rows with `UPDATE ... SET state='sending' WHERE id IN (SELECT ... FOR UPDATE SKIP LOCKED) RETURNING *`.
  4. For each row, about 1 second apart, re-check everything: suppression, ban (campaign only), expiry (more than 24h past `send_after`), Slack configured, Slack id present, recipient isn't the token owner. Then send with `conversations.open(users=<id>)` and `chat.postMessage`. Record the outcome.
- Failures go back to `queued` with `send_after = now + 2^attempts minutes` until `attempts = 3`, then stay `failed`.
- On startup, rows stuck in `sending` for more than 10 minutes (from a crash mid-send) are marked `failed` with detail `interrupted`, not re-sent, because Slack may already have delivered them.
- `tick()` is exported, and tests call it directly against the fake Slack.

*Alternative:* host crontab plus a secret API route. Rejected: it needs host access the app doesn't control, and it adds an authenticated public route.

*Alternative:* a job library (pg-boss, graphile-worker). Rejected: it's a new dependency for one queue.

### 4. Suppression keyed on identity
```
slack_suppressions
  hc_id_hash text
  reason enum(stop, deleted)
  created_at
  pk (hc_id_hash, reason)
```
- **STOP** inserts `(hash, stop)`. It's never deleted.
- **deleteApplication** inserts `(hash, deleted)` inside its transaction for the acting user only. **submitApplication** deletes `(hash, deleted)` for the submitter in its transaction. The `stop` row is untouched.
- A person is suppressed if any row exists. `stop_confirm` is the one kind allowed past a `stop` row, and only once (unique per user).

### 5. STOP detection by polling DM history
```
slack_poll_cursors
  channel_id text pk
  user_id uuid fk
  oldest_ts text          -- newest message already checked
  last_sent_at timestamptz
```
- On each successful send, upsert the cursor for the DM channel. A new cursor starts at the first sent message's `ts`, so older history is never read. Set `last_sent_at` to the send time.
- Each tick polls up to 40 channels with `last_sent_at` in the last 30 days, oldest-polled first, using `conversations.history(channel, oldest=oldest_ts, limit=50)`.
- For messages whose `user` isn't the token owner, test the text against `/\b(stop|unsubscribe)\b/i`. The text is only held in memory for the test.
- On a match, in one transaction: insert the `stop` suppression, mark that user's queued rows `skipped/suppressed`, and queue `stop_confirm`. Then advance the cursor.
- Poll errors (for example `missing_scope`) go to a single `outreach_status` row with the last tick time, the last poll error and the last send error. The funnel page shows it.
- This needs the new user scope `im:history`. It technically allows reading every DM the admin has, but the code only ever requests channels it opened itself.

*Alternative:* Events API with user-scoped `message.im`. Rejected by the user: every DM the admin receives would be pushed to the server.

### 6. Seen markers
- `applications.decision_seen_at`: set to null by `decide()` on each round. Set when any member of the application loads `/submissions/decision` (only the first time, `WHERE decision_seen_at IS NULL`).
- `prototypes.note_seen_at`: set to null by `decidePrototype()`. Set when the founder loads `/submissions` while the prototype is `needs_changes`.
- These are plain timestamps, not per person. "Has anyone on the team looked" is good enough to decide whether to nudge.

### 7. Segments in SQL, names decrypted in batches
Each segment is a query returning `user_id`s, excluding `program_bans`:
- **signed_in_not_started**: has a `signed_in` funnel event, no `form_started` event, and no `applications` row as founder.
- **started_not_submitted**: has a `form_started` event and no application ever submitted. A deleted application leaves no row, and that person is already suppressed.
- **app_needs_changes_unseen**: founder of a live application (`superseded_by_id IS NULL`) with `status = 'rejected_malformed'` and `decision_seen_at IS NULL`.
- **prototype_needs_changes_unseen**: founder of an application whose prototype has `status = 'needs_changes'` and `note_seen_at IS NULL`.
- **approved_no_prototype**: founder of an application with `status = 'approved'` and a prototype that's missing or still `draft`.

The optional date range filters on the `signed_in` event's `created_at`. Preview decrypts PII for the result set (at most a few thousand people, which is fine) to get names, Slack-id presence, and suppression state (via `hc_id_hash`).

### 8. Campaign create
```
slack_campaigns
  id uuid pk     -- generated by the preview form, so a resubmit reuses it
  segment, date_from, date_to, template text
  created_by uuid fk, created_at
```
- The confirm action re-runs the segment, inserts the campaign with `ON CONFLICT (id) DO NOTHING`, and inserts the delivery rows with `ON CONFLICT DO NOTHING`. That makes a double-click harmless.
- Template validation is shared by preview and confirm: allowed placeholders, non-empty, at most 3000 characters.

### 9. Copy
- **welcome**: "hey {first_name}! I'm super excited to see what you end up shipping. applications are still open and we're still looking for cool ideas to fund: {apply_url}"
- **review_update**: "hey {first_name}, there's an update on your dashboard: {dashboard_url}"
- **stop_confirm**: "got it, you won't get any more messages from me here."

The final wording is the admin's to tweak in `messages.ts`.

## Risks / Trade-offs

- **The personal account looks spammy in bulk, or Hack Club Slack admins object.** → Throttle to 1/sec. Only fixed segments, no free-form "everyone." Always a preview with a count. STOP honored within one tick.
- **`im:history` lets the token read all of the admin's DMs.** → Code only reads channels in `slack_poll_cursors`. Reply text is never stored or logged. Documented in `docs/slack.md`.
- **A STOP lands between polls.** → At most one tick (about 60s) of exposure. Each send re-checks suppression, so even a DM already queued won't go out after the next poll.
- **More than 40 recently messaged channels.** → They're polled round-robin, so detection can lag a few minutes after a large campaign. That's acceptable, and it's shown via `outreach_status`.
- **A false-positive STOP ("don't stop me now").** → That person stops getting DMs. That's the safe direction, and the admin can't undo it, by design.
- **Crash mid-send.** → The row is marked `interrupted` and not retried. A rare missed DM is better than a double DM.
- **Multiple app replicas in the future.** → The advisory lock plus `SKIP LOCKED` already handle it.
- **Dev or e2e accidentally sending real DMs.** → `SLACK_WORKER` defaults to off, and tests use the fake Slack URL.

## Migration Plan

1. Add `im:history` to the Slack app's User Token Scopes and reinstall. The `xoxp-` token value may change; update `SLACK_USER_TOKEN`.
2. Deploy migration `0011_slack_outreach` (new tables and the two seen columns, both null). Existing decisions count as unseen, so they'd show up in `*_unseen` segments. That's acceptable; the admin sees the preview first.
3. Deploy with `SLACK_WORKER=off`. Hooks queue rows, nothing sends. Check queued rows on the funnel page.
4. Before turning the worker on, mark everything that piled up during the off period as skipped, so turning the sender on doesn't fire a backlog. The 24h expiry also covers this.
5. Send one test campaign to a segment containing only a test account. Check that it arrives, then that replying STOP suppresses the account and sends the confirmation.
6. Rollback: set `SLACK_WORKER=off`. The tables are unused by old code and can be dropped by a down migration.

## Open Questions

- Should the funnel page offer a "cancel queued" button for a running campaign? It's easy to add later; rows are only `queued` until claimed.
