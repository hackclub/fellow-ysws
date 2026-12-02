# Tasks

## 1. Data model

- [x] 1.1 In `src/db/schema.ts`, replace `prototypes` / `prototype_reviews` and their enums with `ship_status`, `ship_decision`, `ships`, `ship_contributions` and `ship_reviews` (design §1, including both partial unique indexes and the put-in check). Generate `drizzle/0012_weekly_ships.sql` and verify it applies to a fresh test DB through the integration test global setup
- [x] 1.2 Append the no-delete / no-rewrite triggers from design §2 to the migration by hand. Verify with integration tests in `src/db/constraints.int.test.ts`: deleting a submitted ship, its contributions or its reviews raises; editing an approved ship's content raises; a second draft or a second ship in review for one application raises; deleting a draft works
- [x] 1.3 Add encryption bindings for ship content, message, justification, contribution project and Hackatime id, and review message and justification. Verify `src/db/plaintext.int.test.ts` dumps `ships`, `ship_contributions` and `ship_reviews` with no plaintext URLs, descriptions, project names, messages or Hackatime ids

## 2. Hours accounting

- [x] 2.1 Replace `creditPrototypeHours` in `src/lib/prototypes/hours.ts` with a pure `claimedBefore` / `available` per design §3. Verify with unit tests: founder application overlap, partner "each pays" snapshot overlap, approved ships counted, rejected and needs-changes ships not counted, different account with the same name not counted, aid with no baseline, floor at 0
- [x] 2.2 Add `minimumSeconds(teamSize) = 10h × teamSize` beside it and verify with unit tests for teams of 1 and 4

## 3. Ships service (team side)

- [x] 3.1 Replace `PrototypeContent`, `validatePrototype` and the prototype labels in `src/lib/applications/shared.ts` with `ShipContent`, `validateShip`, `ShipStatus` and applicant/admin labels including rejected. Verify by updating `src/lib/applications/prototype.test.ts` (renamed to `ship.test.ts`)
- [x] 3.2 Implement `addMyHours` in `src/lib/prototypes/service.ts` per design §4: member check, accepted and not exited, adds to the draft or needs-changes ship, creates the draft, own-token Hackatime read, claimed hours, keeps the put-in amount capped. Verify with integration tests: partner and founder add hours, a non-member is refused, Hackatime disconnected is refused, a refresh updates the hours, the put-in amount is lowered when available hours shrink
- [x] 3.3 Implement `saveShip` (draft save and submit) per design §4: founder only, content and screenshot, split check, one in review, claimed-hours recheck, founder hours re-read, minimum, numbering, resubmit keeps the number, draft prefilled from the latest ship. Verify with integration tests covering each refusal (not accepted, exited, not founder, another ship in review, over available, under minimum), numbering #1/#2, and the prefill
- [x] 3.4 Implement `portalShips(userId)`: role, team size, minimum, the draft (full for the founder; for partners, existence and their own contribution only) and the history with messages but no justifications. Verify with an integration test of the partner view and the exited-team read-only view
- [x] 3.5 Replace `src/app/submissions/prototype-actions.ts` with ship actions (add my hours, save draft, submit) that read the caller's Hackatime token. Verify with an integration test that a partner can add hours but not save or submit

## 4. Portal UI

- [x] 4.1 Build the founder ship draft (content form, split table with per-member available hours and an amount input, running total against the minimum, Save draft / Submit ship #N using the native `submitter` for intent) and the member "Add my hours" picker, replacing `PrototypeForm`. Verify with component tests: the total vs minimum disables submit, an amount over available is flagged, the submitter intent is sent, the needs-changes note is shown
- [x] 4.2 Build the ship history list (number, status, date, hours per member, note or rejection message) and render the section in `src/app/submissions/page.tsx` under the existing gate, read-only for exited teams. Verify with a component test of history rendering, and in e2e (7.1)
- [x] 4.3 Rewrite the "Shipping your prototype" docs section in `src/content/docs.tsx` (weekly ships, everyone adds hours, the 10h-per-teammate minimum, the founder's split, review outcomes including reject, ships are permanent) and verify the docs e2e test asserts the new copy

## 5. Admin

- [x] 5.1 Implement `decideShip` (approve / needs changes / reject, required justification or message, conditional on submitted, review row, seen reset, review-update DM to the founder and contributors). Verify with tests in `src/lib/admin/admin.int.test.ts`: each decision, required fields, double decide, non-admin refused, the reject message is visible to the team, the DM recipients
- [x] 5.2 Change the admin feed in `src/lib/admin/service.ts` to ship rows (`kind: "ship"`, "Ship #N", total hours, statuses including rejected; drafts excluded) and update the filter UI in `src/app/admin/page.tsx`. Verify with feed integration tests filtering by ship and submitted, and ship and rejected
- [x] 5.3 Replace `/admin/prototypes/[id]` with `/admin/ships/[id]` (own `requireAdmin` guard): content, per-member table, total vs minimum, links to earlier ships and the application, review history, `ShipDecisionForm` with Approve / Needs changes / Reject and required fields, and Airtable links per member. Verify with a component test for `ShipDecisionForm` and in e2e (7.1)

## 6. Airtable

- [x] 6.1 Change the sync candidates to one per approved ship contribution with more than 0h put in (design §8), with the mailing-address hold-back per member, record ids written back to the contribution, and resync clearing them; include them in `countPendingSync`. Verify in `src/lib/airtable/sync.int.test.ts`: two members give two records with their own hours, a 0h member gives no record, unapproved ships aren't pushed, a member without an address is held back alone, resync re-pushes
- [x] 6.2 Update `buildFields` prototype wording to ship #N plus claimed-before hours, and verify in `src/lib/airtable/fields.test.ts`
- [x] 6.3 Update `docs/airtable.md` (ships, per-member records, claimed hours, permanence and the triggers) and verify it matches `fields.ts`

## 7. Slack outreach

- [x] 7.1 Point the `prototype_needs_changes_unseen` and `approved_no_prototype` segment queries and labels at ships (design §9), and replace `markPrototypeNoteSeen` with `markShipMessageSeen` wired into the portal. Verify by updating `src/lib/outreach/segments.int.test.ts` and `seen.int.test.ts` (including "no ship in the last 7 days")

## 8. End-to-end

- [x] 8.1 Replace `e2e/prototype.spec.ts` with a ships journey: a 2-person accepted team, the partner adds hours, the founder splits and is blocked under 20h, submits ship #1 → needs changes → resubmit → approve → sync creates 2 records; ship #2 → reject with a message the partner sees; ship #3 can be started; a non-admin gets 404 on the ship page. Verify it passes with `npx playwright test e2e/prototype.spec.ts`
- [x] 8.2 Run `npm run typecheck`, `npm run lint`, `npm test` and `npx playwright test` and verify all are green

## Workflow follow-up

- Coordinate with the session that owns `slack-outreach` before applying, since group 7 edits its files.
- Archive the change after review. Archiving syncs the modified `prototype-shipping` main spec.
