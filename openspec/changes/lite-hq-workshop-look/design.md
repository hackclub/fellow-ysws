# Design

## Context

See proposal.md for why. The source is five mockups in `~/Downloads/Workshop redesign-png/` (workbench, whiteboard, past ships, trophy shelf, calendar open). What shapes the approach:

- `Garage.tsx` (client) renders, in order: the strip slot, then a stage holding the room, the notices, the controls `nav` and the panel `section`. Every panel body is mounted and hidden; the open one comes from `?at=` through `useSearchParams`. It sets `data-mode`, `data-room` and `data-open` on `main.garage`.
- `GarageStrip.tsx` (server) is one `section` holding both the meters and the figures, with test ids `lite-stats`, `lite-today`, `lite-streak`, `lite-multiplier`, `lite-balance`, `lite-read`. Meters read "Hackatime: 0 of 30 minutes". The balance shows the `Coin` icon and a hidden " coins".
- Each control renders two spans, the object's name and what it opens (the table's is the ship's state; the fuse box's is a warning without power).
- `LiteHeader` returns nothing on `/hq`; `LITE_NAME` in `src/components/lite/nav` is the product's name.
- `lite-hq-garage` design decisions 5, 6 and 12 say: panels are dialogs over the canvas, controls are a quiet strip along the bottom, and one strip holds all of today's numbers. This change replaces the layout half of each and keeps the rest.
- Not inspected while planning: `lite.css`, `globals.css`, `panels.tsx`, `PackingTable.tsx` and `GarageScene.tsx`. Decisions 1, 5 and 7 name what to check in them first.

## Goals / Non-Goals

**Goals:**

- HQ matches the mockups in layout, type, colour and spacing at 1280 to 1920 pixels wide.
- Every existing test id, form label, button name and address keeps working.
- The new rules touch HQ only.

**Non-Goals:**

- New panels, new objects or new copy inside panels.
- Restyling the city, the shop, the public project pages or the phone message beyond matching type.
- Changing how the room is modelled or lit.

## Decisions

### 1. Type and colour come from the site's tokens, scoped to HQ

The mockups use one condensed serif for everything: uppercase for names, headings and labels, lowercase sentences for prose, italics for emphasis. Ink is near-black; labels are slate; rules are a pale grey; the stage and filled inputs are an off-white; the primary button is the site's orange. Use the custom properties `globals.css` already defines for these and add only what is missing, as properties on `.garage`. All new rules are written under `.garage` in `lite.css`.

Uppercase is applied with `text-transform`, never by changing the text, so accessible names and test selectors do not move. Section headings get their trailing colon from CSS (`::after`) for the same reason.

First task: confirm the condensed serif in the mockups is the face the Fellows site already loads. If it is not, stop and ask which face to load, because adding a font is a dependency this change does not otherwise have.

Alternative considered: a separate `garage.css`. Rejected: the garage rules already live in `lite.css`, and the public pages are the only ones with a stylesheet of their own.

### 2. The page is a fixed-height grid

```
+--------------------------------------------------+
| masthead: name + line              figures       |  auto
+--------------------------------------------------+
| bar: WORKBENCH  PACKING TABLE  ...  GARAGE DOOR  |  auto
+--------------------------------------------------+
| TODAY:  hackatime ---  lapse ===  note     read  |  auto
+--------------------------------+-----------------+
|                                | TITLE     CLOSE |
|  room                          | panel body      |  1fr
|  (notices at its top)          | (scrolls)       |
+--------------------------------+-----------------+
```

`main.garage` is a grid filling the viewport height with rows `auto auto auto 1fr`. The last row is a second grid: `1fr` for the room, plus a panel column of `clamp(420px, 36vw, 620px)` only when `data-open` is set. The panel has `overflow-y: auto`; nothing else scrolls. Horizontal padding is one shared property so the masthead, bar and band line up on the same left edge as in the mockups.

Why a fixed height: the panel must scroll on its own with the room still in view (spec: "A long panel").

### 3. The strip becomes two server components

`GarageStrip` is split into `GarageFigures` (streak, today earns, balance) and `GarageToday` (the band). `Garage` takes them as two slots, `figures` and `today`, in place of `strip`, and renders the masthead around `figures` itself. Test ids stay on the same elements; `lite-stats` moves to the band, which keeps `aria-label="Today"`.

- Masthead name is `LITE_NAME` as plain text inside the page's `h1` (replacing the hidden "Your garage" heading), with the line under it: "the workshop. *your* company, one day at a time."
- Figures: label above, large value below. The balance drops the `Coin` icon and shows "coins" as small visible text, as the mockups do.
- Band: "TODAY:", then each meter as label, bar, "N / 30 min", then the note in italics, then the read time pushed to the right. Meter bars are 4px, ink on pale grey. The meter keeps `role="progressbar"` and its label.

Alternative considered: keep one component and position its halves with CSS. Rejected: the halves sit in different rows of the grid with the bar between them, which would need `display: contents` and break the `section` landmark.

### 4. The controls bar

The `nav` moves above the band and keeps its buttons, link, refs, hover and focus marking, and test id. Changes:

- Visible text is the name only, uppercase, with a 1px underline; the open panel's control gets a 3px ink underline and `aria-current="true"` beside its existing `aria-expanded`.
- The "what it opens" span stays in the DOM. It is visually hidden while the room is drawn (`data-room="on"`), where the room and its hover label say the same thing, and shown as a small line under the name when the room is off, so the fallback loses nothing.
- The fuse box without power keeps its `warn` class and shows its warning line in both cases.
- The bar wraps onto a second line rather than scrolling if nine names do not fit.

The mockups' "IDEA BOX" is not rendered: the bar maps `OBJECTS`, and no object is added.

### 5. The panel docks; it stays a labelled dialog

The panel `section` keeps its id, role, labelling, focus handling, Escape handling and mounted bodies. Only its place changes: second column of the last row, a left rule, white ground, generous padding, title in large uppercase and "Close" as an underlined uppercase text link on the same line.

Panel content is restyled through a small set of shared classes rather than per-panel rules, taken from what the five mockups repeat:

| Pattern | Seen in | Look |
|---|---|---|
| section heading | all | large uppercase, colon |
| record card | past ships, approved ships, projects | 1px rule, off-white head or ground, uppercase title |
| label-over-value grid | past ships | two columns, slate uppercase label, ink value |
| ruled list | the shelf | rows between 1px rules, name left, state right |
| meter row | trophy shelf, calendar | label and value on one line, bar beneath |
| step blocks | calendar | seven blocks, filled to the condition |
| table | workbench days | off-white head, ruled body |
| field | workbench, whiteboard | slate uppercase label, off-white filled input, slate help text |
| primary button | workbench, whiteboard | the site's orange button, unchanged |
| note | all | slate, smaller |

`panels.tsx` and `PackingTable.tsx` gain these class names and, where a group has no wrapper today, a wrapping element. Labels, names, test ids and text do not change. The coin jar, fuse box and packing table have no mockup; they are built from the same patterns.

### 6. Notices sit at the top of the room

The notices stay in the room's cell, at its top left, as plain bordered lines in the same type. With the panel docked they no longer compete with it for the same space. Their roles and the address clean-up are unchanged.

### 7. The room fits its cell

The room's cell is the off-white stage of the mockups. Opening a panel narrows it by about a third. Found while applying: the scene's camera already frames from the canvas's size, fitting the whole room when nothing is open and moving in on the open object otherwise (eased, or at once for reduced motion), so it needed no change. The first draft of the spec asked for all nine objects to stay in view beside an open panel; that contradicted the existing move-in, which the tour and the packing table's box rely on, so the spec was corrected to keep it.

The canvas clears to transparent so the stage colour shows around the room; the room's own floor and walls carry the darkness of a low condition. Check at conditions 0, 3 and 7 and without power that the dark room reads as an object on a light page and not as a hole in it; if it does not, give the cell a 1px rule and a slightly darker ground at low conditions rather than darkening the page.

Alternative considered: keep the panel over the canvas and only restyle it. Rejected: the mockups show the room beside the panel, and an overlay hides the object the participant just clicked.

### 8. The dark band at the top

All five mockups have a dark slate band across the top. Found while applying: it is the site's own top bar (the 13px `--topbar` border on `body`), which HQ used to switch off. HQ now leaves it on and sizes the desk to the window less that bar.

## Risks / Trade-offs

- [The condensed serif is not a face the site loads] → Task 1.1 checks before anything is styled, and stops to ask.
- [Tests assert the strip's old wording or the controls' visible second line] → Test ids are kept; wording changes are limited to the meter text, and the specs that read it are updated in the same task group.
- [A dark room looks broken beside white panels] → Decision 7's check at three conditions, with a named fallback.
- [The room is small beside a 620px panel at 1280px wide] → The panel column is clamped, and the fit keeps the whole room in view; check at 1280.
- [Hiding the controls' second line removes the ship's state for sighted users] → It is hidden only while the room, which shows that state, is drawn.
- [This delta modifies a requirement that is not archived yet] → Archive `lite-hq-garage` first.
- [`lite-journal-and-guided-tour` rewrites the workbench form and its tour points at controls] → Shared field classes mean the new form inherits the look; whichever change lands second re-checks the tour's anchors against the bar.

## Migration Plan

One deploy, no data. Rollback is a code revert.

### 9. Found while applying

- The face is Instrument Serif, already loaded as `--font-serif`; ink, slate, rules and grounds are existing properties in `globals.css`. Nothing was added but `--hq-*` aliases on `.garage`.
- `lite-journal-and-guided-tour` landed in the same files first. The meters are technical and business time, the tour's box sits at the foot of the room's cell, its ring on a control is an outline, and it fades the figures and the band where it faded the strip.
- After review (2026-12-18): the three rows above the room took almost a third of a laptop window and outweighed the room. The masthead is now one line with the figures inline, the bar is thinner, a warning sits beside its control's name, and today's band lies along the foot of the room's cell, so about 83px is above the room where 250px was. The panel column is narrower (`clamp(380px, 31vw, 540px)`). The grid in decision 2 is now rows `auto auto 1fr`.
- Past ships were a table and are now cards, as the mockup shows; the test id stays on the list.
- The trophy shelf gained the meter towards the next item and the calendar the seven steps, both from data the panels already had.
- The calendar's two meters come from `TodayProgress`, which other pages share, so they keep its wording ("Technical: 0 of 30 minutes") and take only the thin bar.
