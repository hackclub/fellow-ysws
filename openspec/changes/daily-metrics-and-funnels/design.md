# Design

## Context

See `proposal.md` for why. What shapes the approach:

- Hackatime tokens live in `ff_hackatime`, a 30-minute cookie (`src/lib/hackatime.ts`). `docs/hackatime.md` says tokens last about 16 years and there is one Hackatime app for both sites.
- `lite_days` is written by `syncHackatime` only when a participant loads a page or ships. It follows their timezone and freezes once a ship covers the day, so it can't be the metric.
- `funnel_events` has no program. Outreach segments and `hasFunnelEvent` read it directly.
- `liteProxy` in `src/proxy.ts` returns before the anonymous cookie is set. Lite sign-in and Hackatime connect record no events.
- `saveShip` and `saveLiteShip` overwrite `submitted_at` on every submit. Reviews are already append-only in `ship_reviews` and `lite_ship_reviews`.
- Background work already runs from `src/instrumentation.ts` on 60-second timers.

This replaces three rules in the unarchived `incubator-fund-application` change: "Hackatime credentials not retained", "Admin funnel view" (conversion now follows weekly groups), and the visit and sign-in part of "Funnel event recording" (now per program). "Funnel privacy" still holds: funnel events stay in our database. Hackatrack gets separate, anonymous page views.

## Goals / Non-Goals

**Goals:** numbers that don't change after the fact except where stated; no effect on pay; nothing sent anywhere until a setting turns it on.

**Non-Goals:** using stored access in place of the cookie on existing pages; revoking tokens at Hackatime (its docs note this can affect reuse); real-time numbers.

## Decisions

### 1. Store the user's own access
New table `hackatime_grants`: `user_id` (primary key), `token_enc`, `connected_at`, `last_read_at`, `next_read_at`, `failures`, `needs_reconnect_at`. `token_enc` is null once access is refused; a check allows null only with `needs_reconnect_at`. It uses the existing `encrypt` with a row binding. Both connect flows call one shared function, so they can't drift.

*Alternatives:* an admin-level Hackatime key would avoid storing tokens, but we don't have one. Reading only while the cookie lasts leaves inactive people looking like zeros.

### 2. A separate `coding_days` table
`(user_id, program, day)` primary key, `seconds`, `read_at`. `program` is `fund`, `lite` or `all`. `all` is the person's merged spans across both, so "both" doesn't double count. It never writes to `lite_days`.

Spans come from the existing `fetchSpans`, are joined with `mergeSpans`, then split with `spanSecondsByDay(spans, "UTC")`. `HackatimeUnavailableError` gains a flag for a 401, so refused access is told apart from an outage.

*Alternative:* storing raw spans would allow any timezone later, but keeps a minute-by-minute record of when teens code. If we change timezone, we re-read instead.

### 3. Which projects count
A new `linkedProjects(userId)` returns `{ program, name, since }`:
- **Lite:** `hackatimeLinks` on every project, with its own `since`.
- **Fund:** projects named on a live application that isn't cut or fraud, a partner's saved or submitted project, and ship contributions. `since` is the first Fund `signed_in` event or the application date, whichever is earlier. Banned people and teams that left are skipped.

### 4. The reader
`src/lib/metrics/hours-worker.ts` runs from `src/instrumentation.ts` when `HACKATIME_SYNC=on`, every 60 seconds. It copies the outreach worker's pattern: advisory lock, small batch (10 people), one request at a time. A healthy person is due again in 6 hours. Failures back off from 5 minutes to 6 hours. All of a person's network reads finish before one transaction replaces their days in the window.

A new link sets `next_read_at` to now and a "read from the start" marker, so its history is filled in.

### 5. `program` on `funnel_events`
Text column, not null, default `fund`, checked against `fund` and `lite`. Existing rows are all Fund, so the default is the backfill. Every reader filters on it: `funnelReport`, `hasFunnelEvent` and outreach `hasStep`.

**The outreach filter matters most.** Without it, a Lite sign-in would put that person in "signed in, never started the form" and a campaign would DM them about the Fund.

Lite records only `visit`, `signed_in` and `hackatime_connected`. All its dedupe keys start with `lite:`, because the column is unique and Fund uses `signed_in:<user id>`. Every other Lite step is read from its own table, which also gives us history.

### 6. `ship_submissions`
`id`, `fund_ship_id` or `lite_ship_id` (exactly one), `seconds`, `submitted_at`, `estimated`. Inserted in the submit transactions. Hours are summed `put_in_seconds` for Fund and summed `hackatime_seconds` of covered days for Lite. Lite's Hackatime time already includes Lapse, so nothing is added on top. Old Lite entries with typed-in minutes are not counted.

Backfill: one row per submitted ship at its current `submitted_at`. `estimated` is true when it has an earlier "needs changes" review, since the first date was overwritten.

*Alternative:* adding `first_submitted_at` to ships loses the middle submissions and hours.

### 7. Funnels are computed when viewed
One query per program returns each person's first date per step; plain functions do the weekly grouping, implied steps, medians and stuck lists. "First hour" is the day a person's running total reaches 3,600 seconds in `coding_days` or `lite_days`, whichever is earlier. No summary tables until a page is measurably slow.

### 8. Pages
- `/admin/metrics` on both sites, sharing one server component. Each page calls its own guard, as existing pages do.
- `/admin/funnel` on Fund keeps the date range, split cards and Slack outreach, and swaps the step table for weekly groups and stuck lists. Lite gets `/admin/funnel` with the same funnel component and no outreach.
- Charts are server-rendered SVG with the table beside them. No chart library.
- Admins are left out by hashing `adminIds` the way sign-in does and matching `users.hc_id_hash`.

### 9. Our own Hackatrack sender
I read `t.js` on 2026-12-21. It sends `location.href`, `document.referrer` and timezone. Skipping `/join/[token]` alone wouldn't help, because the next page sends it as the referrer.

A client component in the root layout sends `{ key, type: "pageview", visitor, url, referrer }` to `/ingest` with `sendBeacon`. A pure function maps a path to a pattern from an explicit list, and returns nothing for anything else. The browser's real path is used because Lite pages are rewritten under `/lite`. The visitor id has its own storage key and is unrelated to `ff_anon`.

Keys are per site. The key we have (`pk_BytuKWIEwI03EZsFa4gDK6RF`) can go in both settings to start; the origin tells the sites apart. Someone using both sites counts as two visitors there, because browser storage is per site.

## Risks / Trade-offs

- **A database and key leak would expose long-lived Hackatime access** → encrypted with row binding, never logged, deletable by the person, deleted on refusal or a ban. The scope is `profile read`.
- **Breaks a written promise** → the notice ships with storage, only new connections are stored, and the README changes in the same task.
- **Hours look low at first** → the page shows coverage. Lite's pages already need a fresh connection every 30 minutes, so active people should reconnect quickly.
- **The spans endpoint hasn't been checked with a real token** (noted in `docs/hackatime.md`) → check one real account before turning the reader on.
- **Hackatime rate limits are unknown** → one request at a time, back off on any failure.
- **Cookie consent for visitor ids** → Hackatrack stays off until someone has checked its setup guide and set a key. If a consent prompt is needed, that is a follow-up change.
- **`submit-checks` has uncommitted edits in both ship submit paths** → land it first.

## Migration Plan

1. Land `submit-checks`, then deploy this with every new setting off. The migration adds tables, the column and the submission backfill.
2. Daily ship numbers and funnels work straight away. Lite visits start counting.
3. Check one real account's hours against Hackatime, then set `HACKATIME_SYNC=on`.
4. Check consent, set a Hackatrack key, and confirm page views arrive.

**Rollback:** turn the settings off. To remove stored access, delete the rows in `hackatime_grants`. The tables and column can stay; older code ignores them. Older code would record Lite nothing, as today.

## Open Questions

- Should Lite get its own Hackatrack project later? It only changes a setting.
