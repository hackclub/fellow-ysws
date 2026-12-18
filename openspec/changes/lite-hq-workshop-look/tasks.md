# Tasks

## 1. Tokens

- [x] 1.1 Compare the mockups' condensed serif with the faces loaded by the root layout and `globals.css`; verify by naming the matching font variable in a comment at the top of the garage rules in `lite.css`. If no loaded face matches, stop and ask which to load
- [x] 1.2 Define the HQ properties on `.garage` in `lite.css` (ink, slate, rule, off-white ground, shared horizontal padding), reusing existing custom properties where they match; verify in the browser's inspector that `.garage` resolves each one and that `/dashboard` and `/shop` are unchanged

## 2. Page frame

- [x] 2.1 Split `GarageStrip` into `GarageFigures` and `GarageToday`, keeping every test id on the same element, with meters reading "N / 30 min" and the balance showing "coins" as text; verify with updated unit tests in `garage.test.tsx` for both components, including the never-read case
- [x] 2.2 Change `Garage` to take `figures` and `today` slots, render the masthead (`LITE_NAME` in the `h1`, the line beneath, the figures on the right) and order the page masthead, bar, band, room and panel; update `hq/page.tsx` to pass the two slots; verify a unit test finds the `h1` reading "HACK CLUB FELLOWS LITE™" and no "Fellows Fund" inside `main`
- [x] 2.3 Write the grid in `lite.css` (rows `auto auto auto 1fr`, the panel column only with `data-open`, the panel scrolling alone); verify at 1440 wide that opening the workbench leaves the masthead, bar and band fixed while the panel scrolls
- [x] 2.4 Style the masthead and the today band to the mockups, including the top band as a border on the masthead; verify side by side with "Workshop · Workbench open.png" at 1440 wide

## 3. Controls bar

- [x] 3.1 Move the controls `nav` above the band and add `aria-current` to the open panel's control; verify with a unit test that opening the calendar marks only its control
- [x] 3.2 Style the bar: uppercase names with a thin underline, a heavy underline when current, the second line hidden while `data-room="on"` and shown when off, the fuse warning always shown, wrapping instead of scrolling; verify with an e2e check in `lite-garage.spec.ts` that with no WebGL the packing table control shows its ship line, and that the bar holds exactly the nine objects
- [x] 3.3 Update `e2e/helpers.ts` `openPanel` and any assertion in `e2e/lite.spec.ts` or `e2e/lite-garage.spec.ts` that read the old strip wording or the controls' position; verify `lite-garage.spec.ts` and `lite.spec.ts` pass

## 4. Docked panel

- [x] 4.1 Style the panel as the right column (left rule, white ground, title and "Close" on one line) and move the notices to the top of the room's cell; verify focus still moves into the panel on open and back to its control on close, with the existing unit tests passing unchanged
- [x] 4.2 Add the shared content classes from design decision 5 to `lite.css` (section heading, record card, label-over-value grid, ruled list, meter row, step blocks, table, field, note); verify each renders to its mockup in the panel it comes from
- [x] 4.3 Apply the classes in `panels.tsx` to the workbench, whiteboard, boxes, trophy shelf and calendar panels without changing labels, names, test ids or text; verify each against its mockup at 1440 wide and that `garage.test.tsx` passes with no selector changed
- [x] 4.4 Apply the same classes to the coin jar and fuse box panels and to `PackingTable.tsx`, all four stages; verify by opening each and walking a ship through the packing table in `lite-garage.spec.ts`

## 5. The room in its cell

- [x] 5.1 Make `GarageScene` fit the whole room to its cell from the cell's size, re-fitting on resize, eased unless reduced motion is asked for, with a transparent clear colour; verify at 1280 and 1440 wide, panel open and closed, that all nine objects are in view
- [ ] 5.2 Check conditions 0, 3 and 7 and the no-power case with a panel open, using a real GPU (see the Metal flags note for Playwright); verify with a screenshot of each that the chrome is unchanged and the dark room reads as an object on the page, applying design decision 7's fallback if it does not
- [x] 5.3 Add an e2e check that at condition 0 the masthead and panel text colours equal those at condition 7; verify it passes in `lite-garage.spec.ts`

## 6. Whole-page checks

- [x] 6.1 Run the unit, integration and e2e suites and the type check; verify all pass
- [ ] 6.2 Check HQ at 1280, 1440 and 1920 wide, with reduced motion, without WebGL and below the city's minimum width; verify the phone message still replaces everything on a narrow window
- [x] 6.3 Update the README's description of HQ to the masthead, bar, band and docked panel; verify it names no layout the page no longer has

## Workflow follow-up

- Archive `lite-hq-garage` before this change, since this delta modifies its requirements.
- Whichever of this change and `lite-journal-and-guided-tour` lands second re-checks the tour's anchors against the controls bar.
