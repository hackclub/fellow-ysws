# Proposal

## Why

HQ is where a Fellows Lite participant does everything that earns coins, and it is the plainest page in the program: three figures, a list and a table, with the real work one click deeper on a long project page whose ship step reads like a survey form. The city outside promises a place; clicking the HQ building should arrive in one, and that place should show how the participant is doing without them reading a number.

## What Changes

- **HQ becomes a garage.** `/hq` draws a room built from code, in the same fixed isometric style as the city, seen with the front wall cut away. It replaces the current HQ page.
- **Objects in the room open the work.** Each object opens one panel over the room:
  - workbench: today's log, the Lapse entry form, the days of the active project
  - packing table: the next ship of the active project
  - whiteboard: switch project, start a new one, project details, public or hidden
  - boxes in the corner: every past ship and its review note, across projects
  - trophy shelf: approved ships
  - coin jar: balance, pending coins, payouts, a link to the shop
  - calendar: the streak and the room's condition
  - fuse box: the Hackatime connection
  - garage door: back to the city
- **One active project at a time.** The room shows one project; the whiteboard switches it. The choice is remembered per participant.
- **The room has a condition, from 0 to 7.** Each productive day raises it one step and each missed day lowers it one step. At 0 the room is dark with one bare bulb; at 7 everything is lit and running. It is worked out from the day history, the same way the streak is; nothing is stored.
- **Shipped hours add permanent things.** Hours paid by approved ships unlock furniture at fixed marks, and each approved ship puts a trophy on the shelf. These are never taken away, though they sit in the dark when the condition is low.
- **No Hackatime, no power.** Without a Hackatime connection the room is unlit whatever its condition, and the fuse box is marked as the thing to fix.
- **Shipping is packed in four stages** at the packing table instead of one stacked form: the links, the photo, the label, then seal and send. The fields, the rules and what a ship covers do not change.
- **Today's numbers are always on screen in HQ.** A strip above the room shows today's time against the 30-minute mark, the streak, today's multiplier, the balance and when Hackatime was last read. It shows what was read when the page loaded; it does not re-read on a timer.
- **BREAKING: HQ is desktop only.** On a window narrower than the city's minimum width, HQ shows a message asking the participant to use a desktop, and nothing else. The dashboard keeps its plain version.
- **BREAKING: the owner's project page is gone.** `/projects/<id>` redirects into the garage with that project shown. Everything it held is in the panels above. `/projects/new` stays as it is.

Decided while exploring, and assumed here:

- The room improves by itself. Participants do not choose or buy upgrades, and coins are not spent on the room.
- The payout multiplier keeps its hard reset on a missed day. Only the room decays a step at a time.
- A participant who asks for reduced motion gets the same room, held still.
- The always-on strip is in HQ only. The dashboard keeps showing the balance alone.

## Capabilities

### New Capabilities

- `lite-hq-garage`: the garage room at HQ, the objects that open a participant's work, the active project, the room's condition and permanent items, the always-on numbers, and who can use it.

### Modified Capabilities

- `lite-shipping`: the owner prepares a ship in stages at the packing table. Added requirements only; the existing ship rules are unchanged.
- `lite-city-dashboard`: "Signed-in pages have no navigation bar" changes for HQ, where the way back to the city is the garage door.

## Impact

- **Pages:** `src/app/lite/hq/page.tsx` is rewritten. `src/app/lite/projects/[id]/page.tsx` becomes a guarded redirect. `src/app/lite/actions.ts` redirects into the garage instead of the project page and gains an action to switch the active project.
- **New code:** a garage scene and its panels under `src/components/lite/garage/`, and pure room rules (condition, permanent items, object list) under `src/lib/lite/garage/`.
- **Reused:** `Mesher`, the city gate, `TransitionCover`, `LapseForm`, `ProjectForm`, `TodayProgress`, `saveLiteShip` and the ship validation, all with their current rules.
- **Data:** one nullable column, `lite_participants.active_project_id`, and its migration.
- **Copy:** the HQ entries in `src/lib/lite/city/places.ts` and `src/lib/lite/checklist.ts` point at the garage and its panels.
- **Tests:** every e2e test that visits `/hq` or `/projects/<id>` (`e2e/lite.spec.ts`, `e2e/lite-onboarding.spec.ts`, `e2e/lite-shop.spec.ts`) changes to open panels; new unit, component and e2e tests for the room.
- **Not affected:** admin review, payouts, the shop, the public project pages, the streak and multiplier rules, Fellows Fund.
