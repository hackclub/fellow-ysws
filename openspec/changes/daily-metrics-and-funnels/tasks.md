# Tasks

Start after `submit-checks` lands. Don't run Prettier on this repo.

## 1. Database

- [ ] 1.1 Add `hackatime_grants`, `coding_days`, `ship_submissions` and `funnel_events.program` to `src/db/schema.ts`; generate the next migration and verify it applies to an empty and an existing test database
- [ ] 1.2 Add the `ship_submissions` backfill to the migration; verify with an integration test covering a single submission, a resubmitted ship (marked estimated) and a draft (no row), for Fund and Lite

## 2. Events per program

- [ ] 2.1 Take a program in `recordFunnelEvent`, `recordVisit` and `hasFunnelEvent`, with `lite:` dedupe keys; verify one person can have `signed_in` in both programs
- [ ] 2.2 Filter outreach segments and `funnelReport` to Fund; verify a Lite-only sign-in is in no Fund segment and no Fund count
- [ ] 2.3 Set the anonymous cookie on Lite page requests in `src/proxy.ts`, not on `/api` or `/auth`; verify with proxy tests that rewrites and the admin redirect still work
- [ ] 2.4 Record Lite visits on the home page and public project pages, and Lite sign-in (linking the earlier visit) and Hackatime connect; verify with integration tests including a bot user agent

## 3. Submission record

- [ ] 3.1 Insert a `ship_submissions` row in `saveShip`; verify a submit, a resubmit and a refused submit give 1, 2 and no new rows
- [ ] 3.2 Do the same in `saveLiteShip` with the covered seconds; verify the same three cases and that pay tests still pass

## 4. Hackatime access

- [ ] 4.1 Add `HACKATIME_SYNC` (default off) to `src/lib/env.ts` and `.env.example`; verify with env tests
- [ ] 4.2 Add one shared save, read and delete for stored access and call save from both connect flows; verify it is encrypted, replaced on reconnect, and not stored when the setting is off
- [ ] 4.3 Add the notice beside every Hackatime connect link on Fund and Lite; verify it shows only when the setting is on
- [ ] 4.4 Add "disconnect Hackatime" on the Fund submissions page and the Lite dashboard, and delete access on a ban; verify access is gone, hours stay, and signing out keeps access
- [ ] 4.5 Update the README data protection section and the token section of `docs/hackatime.md`; verify neither still says tokens are never stored

## 5. Hours reader

- [ ] 5.1 Add `linkedProjects`; verify Lite links with their dates, each Fund source, and that cut, banned and departed people return no Fund projects
- [ ] 5.2 Tell a 401 apart from other failures in `HackatimeUnavailableError`; verify existing Lite sync tests still pass
- [ ] 5.3 Add the per-person read into `coding_days`; verify midnight splits, overlaps, late time, removed time, the `all` figure, and that a partial failure changes nothing
- [ ] 5.4 Add the worker with lock, batches, 6-hour schedule and backoff, start it in `src/instrumentation.ts`, and mark a person due when they link a project; verify with fixed-clock tests
- [ ] 5.5 Verify with a test that a read leaves `lite_days`, ledger rows and ships unchanged

## 6. Daily metrics

- [ ] 6.1 Add the daily report for Fund, Lite and both; verify zero days, admin exclusion, resubmitted hours, reduced Lite approvals and people active in both
- [ ] 6.2 Add latest-day, day-before and 7-day comparisons as plain functions; verify with unit tests including zero and unfinished today
- [ ] 6.3 Build `/admin/metrics` on both sites with headline numbers, SVG charts, table, date range, program switch and coverage line; verify in the browser at phone and desktop widths, and that non-admins are refused
- [ ] 6.4 Write `docs/metrics.md` with what each number means and how to switch the reader on; verify each number on the page is defined there

## 7. Funnels

- [ ] 7.1 Add first-date-per-step queries for Fund and Lite; verify each step from its source, including a refunded order and a direct approval
- [ ] 7.2 Add weekly groups, implied and optional steps, and medians as plain functions; verify with unit tests for each spec scenario
- [ ] 7.3 Add stuck lists; verify order, links, exclusions and that non-admins are refused
- [ ] 7.4 Update Fund `/admin/funnel` and add it to Lite, with nav links for both new pages; verify outreach still works and update the existing funnel tests

## 8. Hackatrack

- [ ] 8.1 Add the path-to-pattern list and referrer cleaning; verify with unit tests that invite tokens, slugs, ids, query strings and unlisted pages never come out
- [ ] 8.2 Add the settings and the sender in the root layout; verify page moves, no key, Global Privacy Control, Do Not Track and a failing request
- [ ] 8.3 Add a browser test that catches outgoing requests while opening an invite link and moving on; verify no request contains the token
- [ ] 8.4 Update the README analytics line and document the settings in `docs/metrics.md`; verify both name what is sent

## 9. Whole-system check

- [ ] 9.1 Extend the mock Hackatime and run one browser journey on Lite from visit to approved ship; verify it appears in the daily view and funnel
- [ ] 9.2 Run typecheck, lint, unit, integration and browser tests; verify all pass

## Workflow follow-up

- After deploying: compare one real account's hours with Hackatime before setting `HACKATIME_SYNC=on`.
- After deploying: check Hackatrack's consent guidance, set a key, and confirm its dashboard receives our page views.
