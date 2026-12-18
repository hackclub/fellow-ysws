# Tasks

## 1. Confirm what Hackatime says about Lapse (gate)

- [ ] 1.1 With a real Hackatime token, read `GET /api/v1/my/heartbeats` for a day that includes both editor coding and a Lapse recording on one project; record in `docs/hackatime.md` which field and value mark a Lapse heartbeat, what `entity` holds for it, and the response size for that day. Verify by the doc section existing with a redacted sample heartbeat of each kind.
- [x] 1.2 Decide the gate: if Lapse heartbeats can be told apart, continue; if not, stop and ask the user about the second-Hackatime-project fallback in design.md decision 2. Verify by a one-line note of the outcome under that doc section.

## 2. Data model

- [x] 2.1 In `src/db/schema.ts` add `liteDays.lapseSeconds` (with the 0..hackatime_seconds check), the `liteLapseTime` table (entry, day, seconds) and `liteLapseEntries.kind`, `kindSetByUserId`, `kindSetAt`; make `urlEnc`, `urlKey` and `minutes` nullable. Generate the drizzle migration. Verify by `npm run db:migrate` succeeding on a database with existing Lite rows and those rows reading back with `kind = 'business'` and their minutes intact.
- [x] 2.2 Update `test/lite-factories.ts` and `scripts/seed-lite.ts` for the new columns, with seeded entries of both kinds, with and without a link. Verify by `npm run db:seed` succeeding and the existing integration suite still passing.

## 3. Reading Lapse time

- [x] 3.1 Add the Lapse marker and the heartbeat timeout to `src/lib/lite/config.ts`, and a heartbeat fetch to `src/lib/lite/hackatime-days.ts` that returns Lapse windows per project and per recording id for a time range, throwing `HackatimeUnavailableError` like `fetchSpans`. Verify with unit tests over fixture heartbeats: windows merge within the timeout, split beyond it, recordings are told apart by the id in `entity`, and other heartbeats are ignored.
- [x] 3.2 Add the overlap of spans with Lapse windows per day in the participant's timezone, capped at the day's total. Verify with unit tests for no overlap, partial overlap, a window crossing midnight, and Lapse time never exceeding the day's seconds.
- [x] 3.3 Extend `syncHackatime` in `src/lib/lite/log.ts` to make one heartbeats read for the whole window, write `lapse_seconds` with the same rules as `hackatime_seconds`, replace the `lite_lapse_time` rows of entries not in a ship from the recordings their links name, and write nothing if either read fails. Verify with integration tests: a lapsed hour inside two total hours, an entry written the day after its recording, a recording on another project, a day in a ship left untouched, and the heartbeats read failing while spans succeed.
- [x] 3.4 Update `docs/hackatime.md` ("Time per day") to describe the second read and the overlap rule. Verify the endpoint and parameters named match the code.

## 4. Journal entries

- [x] 4.1 Rework `addLapseEntry` in `src/lib/lite/log.ts`: require `kind`, make the link optional (when given: a recording's address on an accepted host, unique), drop minutes, journal 300 to 8000 characters; update `LapseView` with `kind` and a nullable `url`. Verify with integration tests for every scenario under "Business work is logged with a Lapse link and a journal" and "A Lapse entry belongs to the day it is added" in the lite-daily-log delta.
- [x] 4.2 Update `addLapseAction` in `src/app/lite/actions.ts` to pass the new fields and ignore any `minutes` sent. Verify with a test posting `minutes` and asserting the stored row has none.
- [x] 4.3 Add `react-markdown` and one shared journal component with the element allow-list, no images and safe links (design.md decision 6). Verify with component tests: a list renders as a list, a script tag appears as text, an image produces no `img`, links carry `rel="noopener noreferrer nofollow"`.
- [x] 4.4 Rewrite `src/components/lite/LapseForm.tsx` as the journal form: kind choice, markdown field with the three prompts, write/preview toggle, optional Lapse link, the Hackatime, no-AI and same-day statements, the 300-character counter, and no duration field. Verify with component tests for the stated text, the missing duration field, the disabled submit under 300 characters and preview keeping the text.
- [x] 4.5 Render journals with the shared component in the workbench entry list (`garage/panels.tsx`), showing each entry's kind and its link only when present. Verify with a component test covering an entry with no link and one a reviewer reclassified.
- [x] 4.6 Render journals with the shared component on the public project page (`src/lib/lite/public.ts` and its page). Verify by extending `src/lib/lite/public.int.test.ts` and a page test with markdown and hostile input.

## 5. Business and technical time

- [x] 5.1 In `src/lib/lite/state.ts` derive each project-day's struck, business, paid and technical seconds from the time its entries carry (`lite_lapse_time`), counting only same-ship entries for a day in a ship, keeping the old rule for rows with `minutes` set (design.md decisions 3 to 5). Verify with unit tests for every scenario under "Business time comes from entries marked as business", plus a legacy entry.
- [x] 5.2 Change `DayTotals` and `productive` in `src/lib/lite/streak.ts` to technical and business seconds. Verify with the three scenarios under "A productive day needs 30 minutes from one source" and the existing streak tests passing with renamed fields.
- [x] 5.3 Make `src/lib/lite/ships.ts` and coin pricing use paid seconds. Verify with integration tests for the four scenarios under the lite-earnings delta, including Lapse time not being counted twice.
- [x] 5.4 Update `TodayProgress.tsx`, `GarageStrip.tsx`, the workbench "today" line and days table, the dashboard figures and the checklist hint to say technical and business time. Verify with component tests and by updating the affected expectations in `garage.test.tsx` and `lite.test.tsx`.
- [x] 5.5 Update the README's Lite section where it describes logging business work and stated minutes. Verify no mention of typing a duration remains.

## 6. Review

- [x] 6.1 Add a server function and admin action to change an entry's kind while its ship is submitted, recording who and when, refused after a decision and for non-admins. Verify with integration tests for the four scenarios under "The reviewer can change an entry's kind".
- [x] 6.2 Make striking remove the time the entry carries, and make submitting a ship also lock entries that carry time on a covered day. Verify with integration tests for "Striking an entry", "Striking one of two" and "After the decision".
- [x] 6.3 Update the Lite ship admin page to show each day's total, Lapse, business and technical time, and each entry's kind, optional link and rendered journal, with the kind and strike controls. Verify with a page test for the two scenarios under "The ship admin page shows the days being paid".

## 7. Guided first run

- [x] 7.1 Add a pure tour module beside `src/lib/lite/checklist.ts`: the five steps, their words, their targets, and the function from facts and location to the current step, including replay behaviour. Verify with unit tests for each scenario under "A step is finished by doing it" and "The tour resumes where the participant is".
- [x] 7.2 Remove `TOUR_ORDER` and the per-place `tour` text from `src/lib/lite/city/places.ts` and move `TourProvider` so the dashboard and HQ share it, fed the facts from each page's loader. Verify the dashboard and HQ pages both render with a tour in progress in component tests.
- [x] 7.3 Rewrite `src/components/lite/Tour.tsx` for action-driven steps: step text and count, "next" only where allowed, no "back", the skip confirmation as an alert dialog opened by the skip control and by Escape, and no auto-start on a narrow window. Verify with component tests for every scenario under "The tour can be skipped at any step" and the phone scenario.
- [x] 7.4 Over the city, mark HQ on step 1 and let only HQ and its link be entered; arriving in HQ continues the tour. Verify with a component test that another building's click does nothing and HQ's enters.
- [x] 7.5 In `garage/Garage.tsx`, during a tour mark the step's object, ignore the others except the door, keep the open panel usable, and trap focus across tour, target control and panel. Verify with component tests for the scenarios under "The garage hosts the tour" and "The tour holds the page until it ends".
- [x] 7.6 Make the fuse box step continue after the Hackatime round trip, the packing table step continue when the first project is created, the workbench step explain each part in turn, and the last step mark the tour seen and mark the door. Verify with component tests driving the facts through each change.
- [x] 7.7 Replay from the dashboard walks all five steps with "next" on steps already done. Verify with a component test for a participant with Hackatime and a project.
- [x] 7.8 Rewrite `e2e/lite-onboarding.spec.ts` for the new run: city to HQ, connect, start a project, workbench, finish; plus skip with confirm, decline, and reload mid-tour. Verify the spec passes.

## 8. The box and the monitor

- [x] 8.1 Add the draft store module in `src/components/lite/garage/` and write to it from `ProjectForm` (create mode), `PackingTable` and the journal form, clearing on unmount and panel close. Verify with unit tests on the store and component tests that typing updates it and closing clears it.
- [x] 8.2 Add a canvas-text helper (wrap, clip, last-lines) and verify with unit tests on its line breaking for short, long and multi-paragraph text.
- [x] 8.3 In `GarageScene.tsx` draw the workbench monitor's screen from the store: text as typed, last lines in view, a prompt when empty, dark without power, back to its condition look when the panel closes. Verify by extending `e2e/lite-garage.spec.ts` to type in the journal and assert the scene's exposed monitor text, and by a manual check on a real GPU.
- [x] 8.4 Make the box on the table its own group with open and sealed states, a name area, a label, a slip and a photo plane; frame the camera closer on it while starting or packing. Verify existing box-state tests (`boxState`, the leaving animation) still pass.
- [x] 8.5 Drive the box from the store: name and Hackatime project while starting; slip, photo from a local object URL, label text, and seal by packing stage, undone on going back; previous ship's photo and description on a later ship. Verify by extending `e2e/lite-garage.spec.ts` across the four stages and back.
- [x] 8.6 Reduced motion and no-WebGL paths: content without camera moves or animation, and forms unaffected when the scene never loads. Verify with the existing reduced-motion and no-WebGL e2e cases extended to starting a project, packing and journaling.
- [x] 8.7 Add the new styles to `src/app/lite/lite.css` for the journal form, preview, kind choice, tour confirmation and garage tour marking. Verify visually at 1440 pixels wide in both lit and unlit rooms.

## 9. Integration checks

- [x] 9.1 Run the unit, integration and e2e suites and the build; verify all pass.
- [ ] 9.2 Walk the whole first run by hand as a new participant on a real GPU: city, HQ, connect Hackatime, start a project and watch the box, write a journal entry and watch the monitor, finish. Verify each tour step appears at the right moment and nothing outside the step responds.
- [x] 9.3 Run `openspec validate lite-journal-and-guided-tour --strict` and verify it passes.
