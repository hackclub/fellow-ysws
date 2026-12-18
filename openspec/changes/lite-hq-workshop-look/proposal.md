# Proposal

## Why

HQ works, but it looks like a 3D scene with controls laid over it: a strip of small figures, a quiet row of buttons along the bottom and panels floating on the canvas. The "Workshop redesign" mockups (five screens: workbench, whiteboard, past ships, trophy shelf, calendar) give it the editorial look of the rest of Hack Club Fellows: a named masthead, a row of plain links, and a panel that reads like a page beside the room. HQ is where a participant spends their time, so it should look finished before more is built on it.

## What Changes

- HQ gets a masthead: the name "HACK CLUB FELLOWS LITE™" (never "Fellows Fund"), the line "the workshop. *your* company, one day at a time.", and the streak, what today earns and the balance as large figures on the right.
- The object controls move from the bottom of the room to a bar under the masthead, as underlined uppercase links. The open panel's control is marked with a heavier underline.
- Today's two meters move into a "TODAY:" band under the bar, with the "today counts" line and when Hackatime was last read. Each meter reads "0 / 30 min".
- An open panel is a column docked to the right of the room, from the band to the bottom of the window, with its title and a "Close" link. The room keeps the space to its left and is no longer covered. With no panel open the room has the full width.
- Every panel's content is restyled to the mockups: uppercase section headings, bordered record cards, ruled lists, label-over-value grids, filled inputs and the orange primary button.
- The page around the room is light at every room condition. The room still shows its condition.
- Nothing changes in what the panels contain, what the controls open, the addresses, the actions, the room's rules or the desktop-only rule.

Not in this change:

- The mockups' "IDEA BOX" link. No such object exists, and the mockups show nothing for it. The bar lists the nine objects the room has today, fuse box included.
- Renaming the garage. "Workshop" appears only in the masthead line; the door, the page title and the notices keep "garage".
- The typed minutes field on the workbench, which `lite-journal-and-guided-tour` removes. This change styles whatever the workbench holds.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lite-hq-garage`: a panel opens beside the room instead of over it; the controls are a bar above the room; HQ carries a masthead naming Fellows Lite; the page stays light whatever the room's condition. This capability is defined by the unarchived `lite-hq-garage` change and is not yet under `openspec/specs/`, so that change must be archived before this one.

## Impact

- `src/components/lite/garage/Garage.tsx`: order and markup of masthead, bar, band, room and panel.
- `src/components/lite/garage/GarageStrip.tsx`: split into the masthead figures and the today band; meter wording.
- `src/components/lite/garage/panels.tsx`, `PackingTable.tsx`: class names and wrapping markup only.
- `src/components/lite/garage/GarageScene.tsx`: the room fits a stage whose width changes when a panel opens.
- `src/app/lite/lite.css`: the garage rules are rewritten, scoped to HQ.
- `src/components/lite/garage/garage.test.tsx`, `e2e/lite-garage.spec.ts`, `e2e/lite.spec.ts`, `e2e/helpers.ts`: assertions on the strip's wording and layout.
- `README.md`: the description of HQ.
- No schema, action, route or dependency change.
