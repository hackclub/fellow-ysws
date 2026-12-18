# Tasks

## 1. Room rules and data

- [x] 1.1 Write `src/lib/lite/garage/condition.ts`: `roomCondition(byDay, today)` walking the streak's days, +1 productive, -1 missed, today never subtracting, clamped 0..7, plus what tomorrow brings; verify with unit tests for a first week, one missed day at 7, ten missed days then one productive, already full, morning of an unproductive today, and a day that turns productive.
- [x] 1.2 Write `src/lib/lite/garage/items.ts`: shipped seconds and approved-ship count from the ledger, the 10/25/50/100-hour marks, hours to the next mark; verify with unit tests at 0, 9.9, 10, 60 and 100+ hours and that unpaid days count for nothing.
- [x] 1.3 Write `src/lib/lite/garage/room.ts`: the nine objects as data (id, label, hover text, panel or href, position, footprint) and the pure `roomView` combining condition, power, items, trophies and the table's box state; verify with unit tests that every object has a label and a target, that unpowered keeps the condition but reports no power, and each box state (none, draft, under review, needs changes).
- [x] 1.4 Add nullable `active_project_id` to `lite_participants` in `src/db/schema.ts` with `ON DELETE SET NULL` and generate the migration; verify `npm run db:migrate` applies it and existing rows are null.
- [x] 1.5 Add `activeProject` (override, stored, latest recorded day, newest, none) to `src/lib/lite/projects.ts` and `setActiveProjectAction` to `src/app/lite/actions.ts`, and make `createProjectAction` set the new project active; verify with integration tests for each fallback, that a project owned by someone else is refused as override and as stored value, and that the caller's row alone changes.

## 2. HQ shell, strip and controls

- [x] 2.1 Add the garage predicates to `src/components/lite/city/gate.ts` (narrow: message; wide without WebGL: controls only; reduced motion: still room) without changing `canShowCity`; verify with unit tests for each combination and that the city's gate tests still pass.
- [x] 2.2 Build `GarageStrip` (two meters, streak, multiplier, balance with the coin, time of the last read) keeping the `lite-streak`, `lite-multiplier`, `lite-balance` and `lite-today` test ids; verify with a component test for a 5-day streak with 10 minutes today and for a day already productive.
- [x] 2.3 Build the client `Garage` shell and `GarageControls`: one labelled button per object, one panel open at a time read from `useSearchParams`, `pushState` on open and close, Escape to close, focus into the panel and back to its button, the desktop message on a narrow window, notices shown once then stripped from the address; verify with component tests for open, switch, Escape, focus return, a deep link opening its panel, and that a 390px window renders the message with no controls or panels.
- [x] 2.4 Rewrite `src/app/lite/hq/page.tsx` to guard, sync Hackatime once, load state, resolve the active project and render the strip, the shell and empty panel slots, with the Hackatime denied, failed, not-connected and unreachable notices carried over; verify with an e2e test that a new participant sees the strip and nine controls at 1440px, the message at 390px, and that a signed-out visit to `/hq?at=bench` returns there after sign-in.

## 3. Panels that hold existing work

- [x] 3.1 Workbench panel: `TodayProgress`, `LapseForm`, the days table and the entries list for the active project, or an offer to start a project when there is none; point `addLapseAction` and `deleteLapseAction` at `/hq?at=bench`; verify by moving the Lapse and days assertions in `e2e/lite.spec.ts` to the panel and that they pass.
- [x] 3.2 Whiteboard panel: every project with pending coins, the switcher, "New project" under the limit, `ProjectForm` in edit mode and the hide or show control for the active project; point `updateProjectAction` and `setHiddenAction` at `/hq?at=board`; verify with an e2e test that switching changes what the workbench shows and survives a second browser context, and that the visibility assertions pass from the panel.
- [x] 3.3 Boxes panel: every numbered ship across the participant's projects with project, number, status, submit date, days, coins and the reviewer's note, never the internal justification; verify with an integration test of the loader for two projects and an e2e check that an approved ship shows no justification text.
- [x] 3.4 Trophy shelf, coin jar, calendar and fuse box panels: approved ships and hours to the next mark; balance, pending coins per project, the payouts table and the shop link; condition of 7, streak and what tomorrow brings; Hackatime status with connect returning to `/hq?at=fuse`; verify with component tests for each and an e2e check that connecting from the fuse box returns to HQ.
- [ ] 3.5 Turn `src/app/lite/projects/[id]/page.tsx` into a guarded redirect to `/hq?project=<id>` that still 404s for a non-owner and writes nothing; verify with e2e tests for the owner, another participant and a signed-out visitor, and that the stored active project is unchanged afterwards.

## 4. Packing table

- [x] 4.1 Build `PackingTable` in place of `LiteShipForm`: one form posting to `saveLiteShipAction`, four fieldsets shown one at a time with "n of 4", Back and Next, Next blocked on empty or client-invalid fields, the reviewer's note on every stage, values kept across stages and across closing the panel; verify with component tests for first ship, going back, an empty stage, a prefilled second ship opening at stage 1, and the note on each stage.
- [x] 4.2 Build the seal stage: ship number, covered days with dates, time and coins, the today and permanence lines, "send" and "keep as a draft", and the three refusals (nothing to pay, another ship under review, Hackatime not connected) hiding "send"; verify with component tests for each case.
- [x] 4.3 Map server field errors to their stage and jump there keeping all input; point `saveLiteShipAction` at `/hq?at=table&ship=saved` and `/hq?ship=submitted`; verify with a component test for an unsupported code URL returned from the seal, and by moving the ship draft, submit, needs-changes and resubmit flows in `e2e/lite.spec.ts` to the packing table.
- [x] 4.4 Delete `LiteShipForm.tsx` and its tests once nothing imports it; verify `npm run typecheck` and `npm run lint` pass.

## 5. The room

- [x] 5.1 Build `GarageScene` with the fixed orthographic camera, floor, two walls and the nine objects from `room.ts` through `Mesher`, loaded with `next/dynamic` behind the gate and an error boundary, drawn on demand; verify by screenshot at 1440x900 and 1920x1080 that all nine objects are in view, and with a component test that a failing scene leaves the controls and panels usable.
- [x] 5.2 Wire pointer and focus: hover marks an object and shows its label, click opens its panel or the dashboard for the door, focusing a control marks the same object, the floor and walls do nothing; verify by hand with pointer and keyboard and that the frame counter stops rising when the pointer is still.
- [x] 5.3 Draw the eight conditions and the unpowered state from `RoomView`: light levels and the props listed in design decision 2, a faint rim on every object at all levels, the flicker at 3; verify by saving a screenshot of each condition and of unpowered into this change's folder, and that objects can be told apart at condition 0.
- [x] 5.4 Draw the permanent items, up to 12 trophies and the table's box states; verify by screenshot with seeded data at 0, 10, 25, 50 and 100 shipped hours and for draft, under review and needs changes.
- [ ] 5.5 Play the box leaving through the door once on `?ship=submitted`, and hold everything still under reduced motion; verify by hand, and with an e2e test emulating reduced motion that the submitted message shows and the room still opens every panel.
- [ ] 5.6 Use `useEnterPlace` for the garage door so leaving is bridged by the cover like entering; verify by hand that HQ to city and back reads as one motion.

## 6. Copy, links and docs

- [x] 6.1 Update the HQ entry in `src/lib/lite/city/places.ts` and the "day" and "ship" steps in `src/lib/lite/checklist.ts` to `/hq?at=bench` and `/hq?at=table`, and confirm the auth `next` handling keeps a query string; verify the unit tests in `checklist.test.ts`, `onboarding.test.tsx` and `layout.test.ts` are updated and pass, and an e2e check that the checklist's "Ship it" opens the packing table.
- [x] 6.2 Remove the styles in `src/app/lite/lite.css` that only the old HQ and project pages used and add the garage's, scoped to Lite; verify no unused `lite-stat` rules remain and the shop and dashboard screenshots are unchanged.
- [x] 6.3 Rewrite the HQ part of the Fellows Lite section in `README.md` (the garage, the objects, condition, permanent items, desktop only, the active project column) and update `scripts/seed-lite.ts` if it links to project pages; verify each statement against the running app.

## 7. Integration

- [x] 7.1 Add `e2e/lite-garage.spec.ts` covering the whole loop from the controls: start a project, log a Lapse entry at the workbench, pack and send a ship, see it in the boxes, approve it as an admin, see the trophy, the payout in the coin jar and the balance in the strip; verify it passes with the rest of the Lite e2e suite.
- [ ] 7.2 Run `npm run typecheck`, `npm run lint`, the unit and integration suites and all e2e specs; verify everything passes with no test skipped.
- [ ] 7.3 Review in a real browser with a GPU at 1440x900 and 1920x1080: the strip, controls, panels and notices don't overlap, each condition reads as better than the one below it, and the room draws at 60fps with the pointer moving; save final screenshots in this change's folder.

## Workflow follow-up

- Archive `fellows-lite`, `lite-city-shop` and `lite-onboarding` before this change, so the `lite-shipping` spec it adds to and the `lite-city-dashboard` requirement it modifies exist in the main specs. `openspec validate` reports that archive would refuse the `lite-city-dashboard` delta until then.
