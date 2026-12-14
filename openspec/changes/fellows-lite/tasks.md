# Tasks

## 1. Spikes and settings

- [ ] 1.1 Find out whether Hackatime's OAuth API can return one project's time per calendar day for a date range in a given timezone; record the endpoint, parameters and response shape in `docs/hackatime.md`. Verify with a real token that two known days return the expected minutes. If it can't, stop and raise the check-in fallback in design.md decision 6 with the user before continuing.
- [ ] 1.2 Confirm the Hack Club Auth app and the Hackatime app each accept a second redirect address; record the result and the registration steps in `docs/hackclub-auth.md` and `docs/hackatime.md`. Verify by completing one sign-in and one Hackatime connect against a non-default redirect address.
- [x] 1.3 Add optional `LITE_APP_URL` and `LITE_LAPSE_HOSTS` to `src/lib/env.ts` and `.env.example`, with tests in `src/lib/env.test.ts` for unset, valid and invalid values; verify `npm run test:unit` passes.

## 2. Host routing and shell

- [x] 2.1 Add the Lite host branch to `src/proxy.ts` (rewrite to `/lite/*`, set `x-ff-program`, Lite admin backstop, not found for `/lite*` on other hosts, strip the incoming header, widened matcher with the early return for `auth/` and `test-oauth/`); verify with unit tests covering each branch and `LITE_APP_URL` unset.
- [x] 2.2 Add `LiteShell` (header, footer, navigation), `src/app/lite/layout.tsx` with Lite metadata, a scoped Lite stylesheet and a placeholder Lite home page; edit `src/app/layout.tsx` to pick the shell from the header. Verify with a component test that the Lite shell has no Fund link and the Fund shell is unchanged.
- [x] 2.3 Configure the e2e run with a Lite host (for example `lite.localhost`) and add `e2e/lite.spec.ts` covering: Lite home on the Lite host, a Lite path on the Fund host is not found, `/apply` and `/auth/hackclub/start` on the Lite host are not found. Verify it passes and the existing e2e suite passes unchanged.

## 3. Sign-in, sign-out and joining

- [x] 3.1 Add the Lite flow module and route handlers for sign-in start and callback, Hackatime start and callback, and sign-out, reusing the shared session, cookie and profile helpers without editing them; confirm the test OAuth provider accepts the Lite redirect address. Verify with an integration test that a first sign-in through Lite creates the user and queues no welcome message.
- [x] 3.2 Add Lite guards for pages and actions (user, participant, admin) that redirect to Lite sign-in; verify with unit tests that a signed-out request redirects to the Lite path and a non-admin gets not found.
- [x] 3.3 Add the `lite_participants` table to the schema and start the Lite migration; add the join step (timezone prefilled from the browser, validated, fixed afterwards, refused for fraud-banned users). Verify with integration tests for join, invalid timezone, change refused and banned refused.
- [x] 3.4 Extend `e2e/lite.spec.ts`: sign in from a Lite page and land back on it, join, sign out to the Lite home page, failed sign-in message. Verify it passes.

## 4. Projects

- [x] 4.1 Add `lite_projects` to the schema and migration; add the project service (create, edit, list, limit of 5, owner checks, slug). Verify with integration tests for create, sixth project refused and forged edit refused.
- [x] 4.2 Add the Hackatime link at creation: read the participant's own projects, refuse a project that isn't theirs, one already linked, or Hackatime unreachable. Verify with integration tests for each refusal.
- [x] 4.3 Add the Fund claim check using `claimsOf` and `claimedBefore` read-only; verify with integration tests that a project claimed on an approved Fund application is refused and an unclaimed one is accepted, and that no Fund row changes.
- [x] 4.4 Build the dashboard project list, the new-project form and the edit form on the Lite host; verify with an e2e test that creates a project, including the connect-Hackatime detour returning to the Lite form.

## 5. Daily log and streak

- [x] 5.1 Write the pure streak module (productive day per source, multiplier of 1.00 plus 0.01 per consecutive day capped at 2.00, reset on a missed day, today not counted as missed until it ends, struck entries ignored). Verify with unit tests for every scenario in `specs/lite-daily-log/spec.md`, including the 30-minute split case and day 101.
- [x] 5.2 Add timezone day helpers (start and end instants of a participant's day, today's date for a timezone); verify with unit tests across a daylight-saving change and a late-night session.
- [x] 5.3 Add `lite_days` to the schema and migration and the per-day Hackatime read from task 1.1 behind one function; add the sync that replaces unpaid, unlocked days and never touches locked or paid days. Verify with integration tests for catch-up after days away, time before project creation ignored, late data, Hackatime unreachable and a paid day unchanged.
- [x] 5.4 Add `lite_lapse_entries` to the schema and migration and the entry service (accepted hosts, 1 to 480 minutes, journal of 100 to 4000 characters, dated today, link single-use, delete until submitted). Verify with integration tests for each refusal and for backdating being ignored.
- [x] 5.5 Build the dashboard log: today's progress against 30 minutes per source, streak, today's multiplier, last-read time, the Lapse entry form and the day list. Verify with a component test of the progress display and an e2e test that adds a Lapse entry.

## 6. Earnings

- [x] 6.1 Add `lite_rates` to the schema and migration, the rate lookup for a participant's day, and the Lite admin rate page (set, history). Verify with integration tests that a change applies only to days beginning after it, that a non-admin is refused, and that an invalid rate is refused.
- [x] 6.2 Write the pure pricing function (seconds, rate and multiplier in hundredths, rounded down) and the pending-coins computation per project; verify with unit tests for the three worked examples in `specs/lite-earnings/spec.md`.
- [x] 6.3 Add `lite_ledger` to the schema and migration with its unique key per project and day, a balance query and no update or delete function. Verify with an integration test that a second insert for the same project and day fails.
- [x] 6.4 Show pending coins per project, balance and payout history on the dashboard, and the admin participant earnings page; verify with an e2e test that pending coins appear and the balance excludes them.

## 7. Shipping and review

- [x] 7.1 Add `lite_ships` and `lite_ship_reviews` to the schema and migration, finish and generate the single Lite migration file, and add draft save reusing the Fund URL and screenshot rules. Verify `npm run db:migrate` applies cleanly on a fresh database and integration tests cover a complete draft, an unsupported code URL and prefill from the previous ship.
- [x] 7.2 Add submit: per-participant lock, Hackatime re-read, cover unpaid complete days only, refuse when nothing to cover or Hackatime is unavailable, lock days and entries, sequence number, one under review at a time. Verify with integration tests for each scenario in `specs/lite-shipping/spec.md` up to "Projects ship repeatedly".
- [x] 7.3 Add review: approve with justification, needs changes with a note, reject with a message, strike and unstrike Lapse entries before a decision, decided once. Approval inserts the ledger rows and sets the status in one transaction. Verify with integration tests for payout on approval, days released on rejection, re-pricing after a strike, and two simultaneous decisions.
- [x] 7.4 Build the Lite admin ship list (status filter, oldest first) and the ship admin page (fields, per-day table with Lapse links, durations and journals, totals, Fund claim warning, review history and form); every page and data function asserts admin. Verify with an e2e test that reviews a ship end to end and a test that a non-admin gets not found.
- [x] 7.5 Build the participant's ship section: draft form, submit, ship history with notes and rejection messages and no justification. Verify with an e2e test: ship, needs changes, resubmit, approve, balance updated.

## 8. Public pages

- [x] 8.1 Add the public project query (approved ships and paid, unstruck journal entries only; first name only) and the `/p/<slug>` page on the Lite host; verify with integration tests that a project with no approved ship is not found and that drafts, ships under review, rejected ships and struck entries never appear.
- [x] 8.2 Add hide and show for the owner, effective immediately; verify with an integration test that a hidden project's page is not found and it leaves the directory.
- [x] 8.3 Replace the placeholder Lite home page with the program introduction and the public project directory ordered by latest approved ship; verify with an e2e test that an approved project is listed and a hidden one is not.

## 9. Integration checks

- [x] 9.1 Run `npm run typecheck`, `npm run lint`, `npm run test` and `npm run test:e2e`; verify all pass, with every pre-existing Fund test unmodified.
- [x] 9.2 Verify with `git diff --stat main` that the only edited pre-existing source files are `src/proxy.ts`, `src/app/layout.tsx`, `src/lib/env.ts` and `src/db/schema.ts` (additions only), plus docs and test configuration.
- [x] 9.3 Run the app with `LITE_APP_URL` unset and verify by hand that every `/lite` path is not found and the Fund home page, apply form and portal look as before.
- [x] 9.4 Add a Lite section to the README covering the settings, the OAuth redirect addresses and the launch steps from design.md; verify the steps by following them on a local Lite host.
