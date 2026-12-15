# Design

## Context

See proposal.md for why. What shapes the approach, from reading the code:

- **One app, one address today.** `env().APP_URL` is the only address. Both OAuth clients in `src/lib/auth/providers.ts` build their redirect address from it, and the session cookie (`ff_session`) and Hackatime cookie (`ff_hackatime`) are set without a domain, so they belong to one host.
- **One proxy file.** `src/proxy.ts` already exists (anonymous funnel id, `/admin` backstop). Next.js allows only one, so host routing has to go in it. Its matcher skips `auth/` and `test-oauth/`.
- **One root layout.** `src/app/layout.tsx` wraps every page in `SiteShell` (Fund navigation) with the Fund title and description.
- **Sign-in has Fund side effects.** `finishHackClub` in `src/lib/auth/flows.ts` queues the Fund welcome DM and records Fund funnel events. `startHackatime` only returns to `/apply` or `/submissions`. `requireUser` and `requireAdmin` redirect to `/auth/hackclub/start`.
- **Hackatime is read only during the user's own request.** The token lives in a 30-minute encrypted cookie and is never stored. The integration reads all-time project totals (`/api/v1/authenticated/projects`); nothing reads time per day.
- **Fund claims are already queryable.** `claimsOf` in `src/lib/prototypes/service.ts` and `claimedBefore` in `src/lib/prototypes/hours.ts` return what a person has claimed per Hackatime account and project.
- **Conventions to follow.** User-written content is stored encrypted in `_enc` columns; every admin page and admin data function guards itself; pure accounting lives in small tested modules; Drizzle migrations are numbered in `drizzle/`.

The user's constraint: no Fund page, copy, table or behaviour changes.

## Goals / Non-Goals

**Goals:**

- Lite code lives in its own folders and tables, so removing Lite is deleting those folders and reverting two small edits.
- Fund's behaviour on its own address is byte-for-byte the same, and its existing test suite proves it.
- Streak and coin maths are pure functions of stored day data, testable without a database or Hackatime.
- Lite is off by default and switched on by configuration.

**Non-Goals:**

- Sharing a session between the two addresses. Signing in to Lite does not sign you in to Fund.
- Background reads of Hackatime. Time is read when the participant visits.
- Verifying a Lapse recording's length automatically. The app never fetches the link.
- Spending coins, a second currency, Airtable or Ari reporting, Slack messages.

## Decisions

### 1. Host routing in the existing proxy

A new optional setting `LITE_APP_URL` gives the Lite address. `src/proxy.ts` gets a host branch at the top:

- **Request host is the Lite host:** rewrite `/<path>` to `/lite/<path>` and set a request header `x-ff-program: lite`. Every path is rewritten, so a Fund path such as `/apply` becomes `/lite/apply`, which doesn't exist, and is not found. The Lite admin backstop (no session cookie on `/admin`) redirects to Lite sign-in, not Fund's.
- **Any other host:** strip an incoming `x-ff-program` header, answer not found for `/lite` and `/lite/*`, then run the existing logic unchanged.
- **`LITE_APP_URL` unset:** the Lite branch never runs and `/lite/*` is always not found.

The matcher drops its `auth/` and `test-oauth/` exclusions so the proxy can refuse Fund sign-in paths on the Lite host. To keep Fund identical, the non-Lite branch returns `NextResponse.next()` immediately for those two prefixes, exactly what skipping them did before.

*Alternatives:* a path-only program (`/lite`) was rejected by the user because the bare domain would always show Fund. A separate app was rejected because it rebuilds sign-in, Hackatime and storage. Host conditions in the matcher itself don't work because the matcher must be static and the host comes from configuration.

### 2. One root layout that picks the shell

`src/app/layout.tsx` reads the `x-ff-program` request header and renders `LiteShell` when it is `lite`, otherwise `SiteShell` as today. `src/app/lite/layout.tsx` sets Lite's title and description, which override the root's. The layout already reads cookies through `getCurrentUser`, so reading a header doesn't change how pages are rendered. Lite styles go in their own stylesheet scoped under a Lite class so `globals.css` rules for Fund are untouched.

*Alternative:* two root layouts using route groups is the framework's native answer, but it means moving every Fund page into a group folder. That is a far larger diff to Fund for the same result.

These two files, plus new optional settings in `src/lib/env.ts`, are the only shared files edited.

### 3. Lite has its own sign-in routes

Lite gets route handlers under `src/app/lite/auth/`: `start`, `callback`, `hackatime/start`, `hackatime/callback` and `signout`, served on the Lite host as `/auth/start` and so on. They sit under `/auth` because the shared OAuth flow cookie is scoped to that path, and the helper that sets it can't be edited. A Lite flow module builds its own OAuth clients with redirect addresses on `LITE_APP_URL`, using the same client ids and secrets, and reuses `upsertUser`, `createSession`, `saveHackatimeToken`, the flow cookie helpers and `fetchHackClubProfile` without editing them. It does not queue the welcome DM or record Fund funnel events. Cookies stay host-only, so the Lite session exists only on the Lite host.

Lite also gets its own guards (`requireLiteUser`, `requireLiteParticipant`, `requireLiteAdmin`, and action variants) that redirect to Lite sign-in. Every Lite page calls its guard itself, and every Lite admin data function asserts admin, matching the existing rule that a layout guard alone is not enough.

This needs a second redirect address registered on both OAuth apps. That is checked first (task group 1).

*Alternative:* widening the session cookie to the parent domain would share one sign-in, but it edits `session.ts` and changes Fund's cookies. Rejected.

### 4. Data model: new tables only

All new, all prefixed `lite_`, in one migration. No existing table gains a column.

| Table | Holds | Key rules |
|---|---|---|
| `lite_participants` | user id, timezone, joined at | one row per user |
| `lite_projects` | owner, slug, name and description (encrypted), linked Hackatime project and account id (encrypted), a keyed hash of account id plus project name, hidden at, created day | hash unique per owner |
| `lite_days` | project, day, Hackatime seconds, read at, covering ship | one row per project and day |
| `lite_lapse_entries` | project, day, link (encrypted) and its keyed hash, minutes, journal (encrypted), struck at and by, covering ship | link hash unique across everyone |
| `lite_rates` | coins per hour in hundredths, effective at, set by | append-only |
| `lite_ships` | project, number, status, content (encrypted), submitted at, last covered day, decision fields | one draft and one under review per project, enforced by partial unique indexes |
| `lite_ship_reviews` | every review of every submission | append-only |
| `lite_ledger` | user, project, ship, day, Hackatime seconds, Lapse seconds, rate, multiplier, coins | unique per project and day; no update or delete path in code |

Money and multipliers are integers: coins and rates in hundredths, multipliers as 100 to 200.

### 5. Streak and coins are computed, not stored

A pure module takes a participant's days (Hackatime seconds per project and day, Lapse entries, which entries are struck) and returns, per day, whether it was productive and its multiplier. A second pure function prices a project's day from its seconds, the rate and the multiplier. Nothing about the streak is stored for unpaid days, so late Hackatime data, a deleted Lapse entry or a struck entry just changes the inputs and everything downstream follows.

Paid days are different: the ledger row freezes the seconds, rate, multiplier and coins. The computation treats paid days' inputs as frozen (their `lite_days` rows no longer change) and never rewrites a ledger row.

The streak is per participant, across their projects, because the user defined it by "a productive day", not by project.

*Alternative:* storing a running streak counter and bumping it daily needs a scheduled job and goes wrong whenever data arrives late. Rejected.

### 6. Daily Hackatime time comes from a per-day read, verified first

The specs need a project's time per calendar day in the participant's timezone. The existing integration can't provide that, and whether Hackatime's OAuth API can is unverified. Task group 1 is a spike that settles it and records the endpoint in `docs/hackatime.md`.

The read sits behind one function (project, date range, timezone in; seconds per day out) so the rest of Lite doesn't care how it is fetched. It runs in the participant's request when they open the dashboard and at submit, covering days from the last locked day to today, one range request per project (at most 5).

**If the spike finds no usable per-day read, stop and revise this change before building further.** The fallback is a daily check-in that snapshots the all-time total and credits the difference to that day. It works with today's endpoint but means a participant must visit every day to keep a streak, which changes the `lite-daily-log` spec and is the user's call.

### 7. Rates

`lite_rates` is append-only. A day's rate is the latest rate whose effective time is at or before the instant that day began in the participant's timezone. With no rate, days price at 0, so a rate must be set before launch.

### 8. Shipping and payout

Submit takes a per-participant advisory lock (Lite's own, in `src/lib/lite/keys.ts`, since the streak spans all of a participant's projects), re-reads Hackatime, stamps the covered day rows and Lapse entries with the ship id, and sets the status. Approval, in one transaction under the same lock: recompute the covered days (so strikes are honoured), insert one ledger row per day, set the ship approved, and add a review row. The ledger's unique key on project and day makes a double payout impossible even if the lock is bypassed. Reject and needs-changes clear or keep the stamps as the spec says.

Ship field validation and screenshot handling reuse the Fund helpers in `src/lib/applications/shared.ts` and `src/lib/screenshots/` by import only.

### 9. Double-dip check

At project creation, Lite calls `claimsOf` for the person and `claimedBefore` for the chosen account and project; any claimed seconds refuse the link. The ship admin page repeats the check and shows a warning, which covers a Fund claim that appears later. Lite never writes Fund tables. Nothing is sent to Ari: the codebase has no Ari integration, and adding reporting from Fund would break the "Fund doesn't change" rule.

### 10. Lapse links

A link is accepted when it is https and its host is in a configured list (`LITE_LAPSE_HOSTS`). The server never fetches it, which avoids server-side request forgery. Duration is stated by the participant and judged by the reviewer.

### 11. Public pages

On the Lite host: the home page lists public projects and `/p/<slug>` shows one. Both read only approved ships and ledger-paid journal entries, decrypt on the server, and show the owner's first name using the existing `firstName` helper. A project is public when it has an approved ship and `hidden_at` is null.

## Risks / Trade-offs

- [Hackatime may not offer per-day time for a project in a timezone] → Spike first, with an explicit stop and a named fallback (decision 6).
- [An OAuth app may refuse a second redirect address] → Spike first. If refused, register separate Lite OAuth apps and add Lite-specific client settings; the Lite flow module already builds its own clients.
- [The proxy and root layout edits could change Fund] → Both are small and guarded by host; the full existing unit, integration and e2e suites must pass unchanged, and a final check confirms no other Fund file is in the diff.
- [Time is only read when the participant visits, so the dashboard can be stale] → Show when Hackatime was last read; submit always re-reads.
- [Stated Lapse durations can be inflated] → Reviewer sees every link and can strike entries; entries are capped at 480 minutes and each link is single-use.
- [Journal entries become public and may contain personal details] → Only reviewed, approved content is published; first name only; the owner can hide instantly.
- [A hard streak reset after one missed day may discourage participants] → Accepted by the user; the pure streak module makes a later rule change (such as freeze days) a contained edit.
- [Review volume is unbounded with no application filter] → Accepted for launch; the status filter and oldest-first queue keep it workable.
- [Days before a rate exists price at 0 forever] → Setting the rate is a launch step in the migration plan.

## Migration Plan

1. Merge with `LITE_APP_URL` unset. The migration adds tables only. Fund is unaffected and Lite is unreachable.
2. Add the DNS record for the Lite subdomain and point it at the app.
3. Register the Lite redirect addresses on the Hack Club Auth and Hackatime OAuth apps.
4. Set `LITE_APP_URL` and `LITE_LAPSE_HOSTS` and redeploy.
5. An admin sets the hourly rate in the Lite admin area before sharing the address.

Rollback: unset `LITE_APP_URL` and redeploy. Lite becomes unreachable and its tables are left in place.

## Open Questions

- The subdomain name. It is only a setting.
- The exact Lapse address or addresses for `LITE_LAPSE_HOSTS`.
- What the coin is called in Lite's copy.
- What Ari needs, for the later change that reports to it.
