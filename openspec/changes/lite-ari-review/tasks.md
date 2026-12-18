# Tasks

## 1. Contract and configuration

- [x] 1.1 Confirm Ari's ingest body, decision body and signature scheme from Ari's documentation and record the confirmed format in `docs/ari.md`; verify by a sample request and a sample decision captured in that doc
- [x] 1.2 Add optional `LITE_ARI_INGEST_URL`, `LITE_ARI_SIGNING_SECRET` and `LITE_ARI_OUTBOUND_SECRET` to `src/lib/env`, and list them (names only, no values) in `.env.example` and `docs/ari.md`; verify with typecheck and that the app starts with none of them set

## 2. Schema

- [x] 2.1 Add to `lite_ships`: `ari_ship_id`, `ari_sent_at`, `ari_attempts`, `ari_next_attempt_at`, `ari_error`, `ari_flag`, `ari_flag_at`, `claimed_technical_seconds`, `approved_technical_seconds`, `business_reviewed_at`, `business_reviewed_by_user_id`, `business_paid_at`, with a check that the two business-review columns are set together; verify the generated migration applies to a fresh database
- [x] 2.2 Add `part` (`all` | `technical` | `business`, existing rows `all`) to `lite_ledger` and replace the unique index on `(project_id, day)` with one on `(project_id, day, part)`; verify with an integration test that a technical and a business row for one day both insert and a second technical row is refused
- [x] 2.3 Make `lite_ship_reviews.decided_by_user_id` nullable and add `source` (`admin` | `ari`, existing rows `admin`) and an encrypted reviewer; verify the migration applies

## 3. Pricing a day in two parts

- [x] 3.1 Change `loadState` in `src/lib/lite/state.ts` to look up paid ledger rows per part (an `all` row counts as both), price technical and business coins separately, and expose `technicalPaid`, `businessPaid`, `technicalCoins`, `businessCoins` and `pendingCoins` on `DayPrice` with `paid` meaning no part with time is unpaid; verify with integration tests for an unpaid day, a technical-only-paid day and a fully paid day
- [x] 3.2 Make `pendingOf` and the streak totals use the per-part values; verify with tests that pending excludes a paid technical part and that a half-paid day counts the same seconds toward the streak as before it was paid
- [x] 3.3 Price a day's business coins as the day's price less its technical coins, so the two parts sum to what the day paid before and no existing expected amount changes; note the rounding rule in `docs/ari.md`; verify the Lite unit and integration suites pass

## 4. Sending ships to Ari

- [x] 4.1 Create `src/lib/lite/ari.ts` with the outbound payload builder (project id as `external_id`, maker, `program_seconds` = technical seconds, context in `meta`, absolute screenshot URL, no `hackatime_projects`, no journals) and the signer; verify with unit tests that the payload for a mixed ship contains no business time or journal text and that the signature matches a vector computed with openssl
- [x] 4.2 In `saveLiteShip`, refuse a submit when the maker has no Slack id or no email, before anything is locked, and on submit write the frozen `claimed_technical_seconds` and reset the delivery columns in the same transaction; verify with integration tests for the refusal (draft kept) and for a resubmit clearing `ari_ship_id`
- [x] 4.3 Implement `deliverToAri(shipId)`: POST with a timeout; 202, 200 and 409 record `ari_sent_at` and `ari_ship_id`; other 4xx (not 408 or 429) are final with the status and field stored; anything else backs off as in design.md decision 4; verify with tests against a fake endpoint for 202, 409, 422, a 500 and a timeout
- [x] 4.4 Call delivery once after the submit commits (`after()`), and add a 60-second loop in `src/instrumentation.ts` that delivers due unsent submitted ships whenever Ari is configured; verify with an integration test that a ship submitted while the fake endpoint is down is delivered by the next tick
- [x] 4.5 Verify that with no ingest URL configured a submit succeeds, nothing is sent and the ship is left marked unsent (integration test)

## 5. Receiving decisions

- [x] 5.1 Add the verifier and parser to `src/lib/lite/ari.ts` (signature over `timestamp.delivery id.raw body` with the outbound secret, constant-time compare, 300-second window; events and fields per `docs/ari.md`); verify with unit tests for a valid delivery, a wrong signature, a stale timestamp, each event and an empty note
- [x] 5.2 Replace `decideLiteShip` with `applyAriDecision`, matching on the project, `status = 'submitted'` and Ari's ship id when recorded, with no admin session, storing Ari's note (or the standard sentence), internal notes, reviewer and approved seconds and appending a review row with `source = ari`; verify with integration tests for approve, changes (days released, note stored), changes with an empty note, and reject
- [x] 5.3 On approve, write one `technical` ledger row per covered day with the claimed seconds and coins scaled by approved over claimed (capped at 1, 1 when absent); verify with integration tests for a full approval, a two-thirds approval, an approved time above the claim, and that the streak and multipliers are identical before and after a deflated approval
- [x] 5.4 Record `review.reverted`, `review.requeued` and `review.fraud` as a flag on the project's latest ship without changing its status, days or coins, and acknowledge `ship.updated`; verify with integration tests that a requeue of a paid ship leaves the ledger and status unchanged and sets the flag
- [x] 5.5 Add the route handler at `src/app/lite/api/webhooks/ari/route.ts` (Node runtime, reads `req.text()`, 404 when Lite or the outbound secret is off, 401 / 400 / 200 as in design.md decision 4a); verify with tests that a signed POST applies a decision, a bad signature gets 401 and a non-JSON body gets 400
- [x] 5.6 Verify idempotency with integration tests: the same approval delivered twice pays once, a decision carrying an earlier submission's Ari id changes nothing, and an unknown project is acknowledged and changes nothing
- [x] 5.7 Document the endpoint, its responses and how to replay a decision locally in `docs/ari.md`; verify the documented command works against a dev server

## 6. Business review and payout

- [x] 6.1 Implement `payBusinessIfDue(tx, ship)` writing `business` ledger rows and stamping `business_paid_at` only when the ship is approved and its business time is reviewed, and call it from `applyAriDecision`; verify with integration tests for reviewed-then-approved, approved-then-reviewed, and reviewed-then-rejected (nothing paid)
- [x] 6.2 Add the admin action that marks a ship's business time reviewed (Lite admin only, ship `submitted` or `approved`, refused otherwise) and calls `payBusinessIfDue`; verify with integration tests including a non-admin and a needs-changes ship
- [x] 6.3 Restrict `strikeLapseEntry` to business entries and allow it while the ship is `submitted` or `approved` with business unpaid; verify with tests for a strike after Ari's approval (technical rows unchanged, business priced without it), a strike after the business payout (refused) and a technical entry (refused)
- [x] 6.4 Remove `setLapseEntryKind`, `setLapseKindAction` and their tests; verify nothing imports them and typecheck passes
- [x] 6.5 On resubmit, clear `business_reviewed_at` only when a covered business entry was created after it; verify with integration tests for both branches and that strikes survive
- [x] 6.6 Stamp a ship with no unstruck business time as business-paid on approve without a review; verify with an integration test that such a ship needs no admin action

## 7. Admin pages

- [x] 7.1 Remove `LiteDecisionForm` and the decide action from `src/app/lite/admin/ships/[id]/page.tsx` and `src/app/lite/admin/actions.ts`; verify the page for a ship under review has no approve, needs-changes or reject control (e2e)
- [x] 7.2 Show on the ship page: sent to Ari or not (with attempts and last error), Ari's id, decision and reviewer, claimed and approved technical time, any flag from Ari, the business review state with the mark-reviewed button, strike controls on business entries only, and a resend button for ships under review; verify with e2e checks for an unsent ship, a deflated approval and marking business reviewed
- [x] 7.3 Add "not sent", "business time to review" and "needs a look" markers to the admin ships list, with the second also shown for approved ships; verify with an e2e or integration check for each marker
- [x] 7.4 Implement the resend action (Lite admin only, ship under review); verify with an integration test that the fake endpoint receives the ship and it is recorded as sent

## 8. Participant views

- [x] 8.1 Add approved technical seconds, the note on an approved ship and business-pending state to `LiteShipView` and `projectShips`; verify with integration tests on the view for a deflated approval and for approved-with-business-unreviewed
- [x] 8.2 Show them in the ship history: "approved for 6 of 9 hours" with the note, technical coins paid, business coins "still being reviewed"; verify with a component or e2e check for each of the three
- [x] 8.3 Verify the needs-changes path end to end: a webhook decision with a note to maker appears on the participant's ship form, which can be edited and resubmitted (e2e)
- [x] 8.4 Update the payout history so a ship whose business time is paid later shows one payout per part with its date; verify with a test on `payoutHistory`

## 9. Integration checks

- [x] 9.1 Replace the admin-approval helper in the e2e helpers with one that posts a signed decision to the webhook, and run the full Lite e2e suite; verify it passes
- [x] 9.2 Run type-check, lint, unit and integration suites for the whole repository; verify all pass (do not run Prettier)
- [ ] 9.3 With the real ingest URL and secrets in a staging environment, submit a ship, decide it in Ari and confirm the decision, note and payout appear; verify by the ledger rows and the participant's ship history

## Workflow follow-up

- Register `https://lite.hackclub.com/api/webhooks/ari` as the decision destination in Ari and set the three environment variables on the Lite deployment.
- Roll both secrets in Ari after go-live, since they were shared in a chat.
- Archive the change once the staging check in 9.3 has passed.
