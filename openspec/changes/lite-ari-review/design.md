# Design

## Context

See proposal.md for why. What exists today, as read from the code:

- `saveLiteShip` (`src/lib/lite/ships.ts`) submits a ship inside one transaction: it sets `status = submitted` and stamps `ship_id` on the covered `lite_days` and `lite_lapse_entries`, which is what "locked" means.
- `decideLiteShip` (`src/lib/lite/admin.ts`) is the only writer of `lite_ledger`. It flips the status with `WHERE status = 'submitted'`, so a ship is decided once, and on approve inserts one ledger row per covered day in the same transaction. It requires a signed-in Lite admin and, for approve, an internal justification.
- `lite_ledger` has a unique index on `(project_id, day)`: a day is paid once, as a whole. Each row keeps the technical seconds in `hackatime_seconds` and the business seconds in `lapse_seconds`, with one `coins`.
- `loadState` (`src/lib/lite/state.ts`) prices everything. A day with a ledger row is frozen from that row; any other day is priced from current data. The streak is computed from each day's technical and business seconds, taking paid days from the ledger.
- A day's coins are computed on its total seconds in one go: `coinsFor(technical + business, rate, multiplier)`.
- The Lite host rewrites every path under `/lite` (`src/proxy.ts`), so `https://lite.hackclub.com/api/webhooks/ari` is served by a handler at `src/app/lite/api/webhooks/ari/route.ts`. The proxy only gates `/admin` on a session cookie, so a cookieless POST reaches the handler. No route under `api/` exists yet.
- A background loop already runs in the server process, started from `src/instrumentation.ts` for the Slack sender when `SLACK_WORKER=on`.

Ari's contract is recorded in `docs/ari.md`, confirmed from Ari's own documentation sources. This design follows it.

## Goals / Non-Goals

**Goals:**

- Ari is the only thing that decides a ship or causes technical time to be paid.
- A decision is applied exactly once however often it is delivered.
- A ship is never stranded: if Ari can't be reached, it gets there later without anyone acting.
- Business time is reviewed and paid here, and never before Ari approves the ship.
- Everything that knows Ari's wire format sits in one module, so confirming the real format changes one file.

**Non-Goals:**

- A local override that decides a ship without Ari. If Ari never answers, an admin resends; there is no "approve anyway".
- Re-reviewing ships decided before this change.
- Clawing back or topping up coins after a payout (for example a later change of mind in Ari).
- Slack or email notifications of Ari's decision.
- Any change to how the Fund reviews ships.

## Decisions

### 1. One module owns the Ari contract

`src/lib/lite/ari.ts` holds the outbound payload builder, the signer, the inbound verifier and the parser that turns Ari's body into `{ event, decision, externalId, ariId, note, internalNote, approvedSeconds, reviewer }`. Nothing else imports Ari field names. The formats are those in `docs/ari.md`:

- **Outbound**: `X-Ari-Timestamp` and `X-Ari-Signature`, the hex HMAC-SHA256 of `"<timestamp>.<raw body>"` keyed with the signing secret as given.
- **Inbound**: `X-Ari-Timestamp`, `X-Ari-Delivery-Id` and `X-Ari-Signature`, the hex HMAC-SHA256 of `"<timestamp>.<delivery id>.<raw body>"` keyed with the outbound secret. More than 300 seconds off is refused. Comparison is constant-time.

### 2. Technical time goes as program-vouched seconds, and nothing else does

The body sends `maker.program_seconds` = the ship's frozen technical seconds, and deliberately no `hackatime_projects` and no `journals`. Ari then has exactly one time source for the ship, the one we state, which its reviewer can lower and never raise. The approved technical time is read back from `review.seconds_breakdown.program`, falling back to `review.approved_seconds`.

Sending `hackatime_projects` instead would have Ari pull the time itself. That was rejected: business work recorded with Lapse is Hackatime time too, so it would be reviewed by Ari, and Ari's window is the project rather than the ship's days, so its total would not be comparable with what the ship claims.

The Hackatime project's name, the ship number, the covered days and the Fund claim go in `meta`, which Ari shows reviewers as notes and never counts.

Other fields: `external_id` is the Lite **project** id (Ari's model: one id per project, a new version per ship). `title` is the project's name, `description` the ship's, `repo_url` the code URL, `demo_url` the playable URL, `thumbnail_url` an absolute screenshot URL. `maker` carries name, email, Slack id and Hackatime id. From the second submission of a project on, `is_update` is set, with the previous note in `update_message` when resubmitting after changes.

`maker.slack_id` and `maker.email` are required by Ari. `saveLiteShip` checks for both before it locks anything and refuses the submit with a message when one is missing (see the spec). Drafts are unaffected.

### 3. A decision is matched on the project and Ari's ship id

Ari echoes `external_id` (our project id) and its own `id` for the ship. A decision is applied to the ship with `project_id = external_id AND status = 'submitted'`, and additionally `ari_ship_id = id` when we have recorded one. `ari_ship_id` is cleared by every submit and set from Ari's ingest response (202, 200 duplicate and 409 `already_queued` all carry it).

That predicate covers the idempotency cases in the spec: a repeat delivery finds the status already changed; a late decision for an earlier submission carries an old Ari id; an unknown project finds no row. All are answered 200 so Ari stops retrying, and logged with ids only. A decision that arrives before the ingest response was stored still applies, because a null `ari_ship_id` is not compared.

`X-Ari-Delivery-Id` is logged but not stored: the state predicate already makes a repeat harmless.

### 4. Delivery is an outbox on the ship row, drained by a loop

Submit writes `claimed_technical_seconds` and clears `ari_ship_id`, `ari_sent_at` and the attempt columns inside its existing transaction. Sending happens after commit: once right away via `after()`, and from a 60-second loop that picks ships with `status = 'submitted' AND ari_sent_at IS NULL AND ari_next_attempt_at <= now()`.

- 202, 200 and 409 `already_queued` set `ari_sent_at` and `ari_ship_id`.
- 422 and other 4xx (except 408 and 429) are final: `ari_error` records the status and the field Ari named, and `ari_next_attempt_at` is set to null so the loop leaves it until an admin resends.
- Anything else bumps `ari_attempts` and backs off (1, 5, 15, 60 minutes, then hourly).

The loop is its own timer in `src/instrumentation.ts`, on whenever the ingest URL is configured, not behind `SLACK_WORKER`. Two server processes may send the same ship twice; the second gets 200 or 409, both of which count as delivered. With no ingest URL configured (development, tests) nothing is sent and ships show as not sent; tests drive decisions by posting to the webhook.

An admin resend clears the error and attempts and calls the same delivery function.

*Alternative*: send inside the submit transaction and refuse the submit on failure. Rejected: an HTTP call inside a transaction holding the participant lock, and Ari's downtime becomes the participant's problem.

### 4a. A decision is a function of the ship, not of an admin

`decideLiteShip` becomes `applyAriDecision(parsed, now)` with no session and no admin assertion; the route handler is the only caller and has already verified the signature. `lite_ship_reviews.decided_by_user_id` becomes nullable and the table gains `source` (`admin` for existing rows, `ari` from now on) and an encrypted reviewer (the email Ari sends). `review.audit_note` and `review.justification.deflation_reason` are stored together as the internal justification; approve no longer requires one. `review.note_to_maker` is stored as the message, also on an approval. When Ari sends changes or a rejection with an empty note, a standard sentence is stored instead, because answering Ari with a 4xx would stop it retrying and strand the ship.

Events other than the three decisions don't touch the ship's state. `review.reverted`, `review.requeued` and `review.fraud` set `ari_flag` (the event name, plus the verdict for fraud) and `ari_flag_at` on the project's latest numbered ship, which `/admin` shows; `ship.updated` is acknowledged and dropped. Nothing is clawed back automatically: the ledger is append-only and the coins may be spent.

The handler reads the raw body with `req.text()` before any parsing. Responses: 401 for a bad or stale signature, 400 for a body that isn't JSON, 200 otherwise.

### 5. A day is paid in two parts

`lite_ledger` gains `part`: `technical`, `business`, or `all` for every row written before this change. The unique index becomes `(project_id, day, part)`. Code treats an `all` row as both parts paid, and never writes `all` again.

- A **technical** row has `hackatime_seconds` = the technical seconds the ship claimed for that day and `lapse_seconds = 0`.
- A **business** row has `lapse_seconds` = the day's business seconds and `hackatime_seconds = 0`.

A day's price stays `coinsFor(technical + business, rate, multiplier)`, as before. Its technical coins are `coinsFor(technical, rate, multiplier)` and its business coins are the rest of the day's price, so the two parts always add up to exactly what the day paid before this change and no hundredth is lost to rounding each part on its own. Pending amounts are computed the same way, so what is shown is what is paid.

`loadState` changes to match: the paid lookup is per part; `DayPrice` gains `technicalPaid`, `businessPaid`, `technicalCoins`, `businessCoins`; `paid` means no part with time is still unpaid; `pendingOf` sums only unpaid parts. Streak totals take a paid part's seconds from the ledger and an unpaid part's from live data, as today.

*Alternative*: keep one row per day and update it when the business part is paid. Rejected: the ledger is append-only by design and by spec.

### 6. Deflation is one factor on coins; seconds stay as claimed

`claimed_technical_seconds` is frozen on the ship at submit (it is the `program_seconds` Ari was sent). On approve, `approved_technical_seconds` is stored from Ari's program slice and each covered day's technical coins are `floor(coinsFor(technicalSeconds, rate, multiplier) * approved / claimed)`, with the factor capped at 1 and treated as 1 when Ari sends no approved time or the claim is zero.

The ledger row still records the **claimed** seconds. That is what keeps the streak and every multiplier exactly where they were, as the user asked: the streak is computed from ledger seconds, so recording deflated seconds would shrink days and could un-make productive ones. The approved amount lives on the ship, where the pages read it.

The claimed figure can't drift during review: the days are locked, and the only local action left, striking a business entry, removes time from the business side only.

Time Ari did not approve is gone: the day's technical part is paid, so a later ship can't claim it again.

### 7. Business review is a mark on the ship, and business pay has two keys

`lite_ships` gains `business_reviewed_at`, `business_reviewed_by_user_id` and `business_paid_at`. One function, `payBusinessIfDue(tx, ship)`, pays business rows when `status = 'approved' AND business_reviewed_at IS NOT NULL AND business_paid_at IS NULL`. It is called from both places that can turn the second key: `applyAriDecision` on approve, and the admin's mark-reviewed action. Both run under the participant lock, so the two can't both pay. A ship with no unstruck business time has nothing to pay and is stamped paid on approve without a review.

Business rows are priced when they are paid, with the multipliers of that moment. A strike made after Ari's approval can therefore lower the multiplier used for the business part of later days in the ship; technical rows already written don't move.

Strikes are allowed while `business_paid_at IS NULL` and the ship is `submitted` or `approved`, and only on entries whose kind is `business`.

On needs changes or reject, days and entries are released as today. Strikes live on the entries and survive. On resubmit, `business_reviewed_at` is cleared only if a covered business entry was created after it.

*Alternative considered*: pay business time independently of Ari. The user ruled it out: no business pay for a ship Ari didn't approve.

### 8. Kind changes by reviewers go away

`setLapseEntryKind` and its form are removed (see the spec's removal reason). The `kind_set_at` columns stay so past reviewer changes still display.

### 9. Configuration

`LITE_ARI_INGEST_URL`, `LITE_ARI_SIGNING_SECRET` and `LITE_ARI_OUTBOUND_SECRET`, all optional in `src/lib/env`. Sending needs the URL and the signing secret; the webhook route needs the outbound secret and answers 404 without it. None of the values is written in the repository; `docs/ari.md` and `.env.example` name the variables only.

## Risks / Trade-offs

- [Ari's contract changes] → `docs/ari.md` records what was confirmed and when; decision 1 confines a change to one module and its tests.
- [The maker's email and Slack id leave this system] → Required by Ari, which is Hack Club's own review tool; only name, email, Slack id and Hackatime id are sent, never the address or journal.
- [A ship with no technical time may be refused by Ari, which wants some time source] → It surfaces as a final 422 in `/admin`; rare, since such a ship is business work only. Revisit if it happens.
- [Both secrets were shared in a chat transcript] → Roll them in Ari's Settings once the integration is live; the code only ever reads it from the environment.
- [Ari never decides a ship: days stay locked] → The admin list shows how long a ship has been with Ari and offers resend. No local override, by choice; revisit if it happens in practice.
- [Ari approves, nobody reviews the business time] → The admin list flags ships with business time to review, including approved ones, and the participant sees "still being reviewed" rather than silence.
- [Forged or replayed decisions pay coins] → Signature over the raw body, constant-time compare, 5-minute window, and a decision only applies while that project has a ship under review.
- [A decision arrives before our send is marked delivered] → Applying a decision doesn't look at `ari_sent_at`; the loop only picks `submitted` ships, so a decided ship is never re-sent.
- [Ships sit unsent when the loop isn't running] → The immediate `after()` attempt covers normal operation; the admin list shows unsent ships; resend is manual and safe.
- [One-hundredth rounding difference from splitting a day] → Avoided: business coins are the day's price less its technical coins, so the parts sum to the old price. Pending and paid use the same arithmetic.
- [Screenshot URL may not be reachable from Ari] → Task 4.1 checks what `screenshotUrl` returns and makes it absolute and openable without a session.

## Migration Plan

1. Migration: add the `lite_ships` columns, `lite_ledger.part` defaulting existing rows to `all`, swap the ledger unique index, make `lite_ship_reviews.decided_by_user_id` nullable and add `source` defaulting to `admin`. Ships currently `submitted` have a null `ari_sent_at` and so are picked up by the loop; their `claimed_technical_seconds` is filled the first time they are sent.
2. Set the three environment variables on the Lite deployment, and register `https://lite.hackclub.com/api/webhooks/ari` as the decision destination in Ari.
3. Deploy. The loop sends every ship that was under review; from here Ari decides them.
4. Rollback: redeploy the previous build. The added columns are ignored by it. If any `technical` or `business` ledger rows were written, the old build would read each as a whole paid day, so restore the old unique index only after checking none exist, and otherwise roll forward.

## Open Questions

- Whether Ari accepts a ship whose only time source is `program_seconds: 0`. Affects only the rare business-only ship and how its 422 is shown.
