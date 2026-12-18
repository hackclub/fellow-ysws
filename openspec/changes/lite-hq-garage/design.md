# Design

## Context

See proposal.md for why. What shapes the approach:

- `/hq` (`src/app/lite/hq/page.tsx`) is a server page that syncs Hackatime, loads `LiteState` and prints figures. The work itself (Lapse form, days, ship form, ship history, project details, visibility) is on `src/app/lite/projects/[id]/page.tsx`.
- The city (`src/components/lite/city/`) is built from code with `Mesher`, drawn on demand through React Three Fiber, loaded only when `gate.ts` passes, and its buildings are also offered as an ordinary link strip so keyboard users and tests never depend on the canvas.
- The streak is pure and derived (`src/lib/lite/streak.ts`): `computeStreak` walks every day from the first with work to today. `LiteState` already carries `streak.byDay`, the ledger and today's totals.
- Every Lite server action redirects to `/projects/<id>?…` when it succeeds (`src/app/lite/actions.ts`).
- `saveLiteShip` validates the whole ship on every save, drafts included. A draft with an empty field cannot be stored.
- Each page load of HQ calls Hackatime once through `syncHackatime`.
- Headless Playwright draws WebGL in software, so tests must not need the canvas to click anything.

## Goals / Non-Goals

**Goals:**

- One page, `/hq`, that holds everything the owner does, with the room as its navigation.
- Room state that is a pure function of data Lite already has.
- No change to what a ship is, what it covers, how it is validated or how it is paid.
- Opening and closing panels costs no server round trip.

**Non-Goals:**

- Choosing, buying or arranging furniture.
- A garage for phones, or a plain HQ page.
- Live timers or polling Hackatime.
- Changing `/projects/new`, the public project pages, admin review or the dashboard's figures.
- Sound.

## Decisions

### 1. The room is a pure description, drawn by a thin scene

`src/lib/lite/garage/room.ts` holds the object list as data, the way `places.ts` does for the city: id, label, what it opens, its position and footprint. `src/lib/lite/garage/condition.ts` and `items.ts` hold the rules. A pure `roomView(state facts) -> RoomView` turns them into everything the scene needs: condition, powered or not, which permanent items exist, trophy count, the table's box state. The scene (`src/components/lite/garage/GarageScene.tsx`) only draws a `RoomView`.

Why: the rules get unit tests with no canvas, and the scene has no logic to get wrong. Alternative considered: computing looks inside the scene from raw state. Rejected because nothing about it could be tested in jsdom.

### 2. Condition is derived by walking the same days as the streak

`roomCondition(byDay, today)` walks `streak.byDay` in day order: productive adds one, not productive subtracts one unless the day is today, clamped to 0..7. `byDay` already holds every day from the first with work through today, so no new query is needed and late Hackatime data or a struck Lapse entry moves the condition exactly as it moves the streak.

Why not store it: a stored number would need a nightly job to apply missed days, and would drift from the day history whenever a day is re-read or struck. Why a cap of 7: a week to full, a week of neglect to dark, and one missed day costs one visible step.

The eight steps, cumulative:

| Condition | What changes |
|---|---|
| 0 | dark; one bare bulb on a cord; dust; door stuck half open |
| 1 | bulb steady; bench cleared |
| 2 | monitor wakes up |
| 3 | overhead strip lights on, one flickering |
| 4 | flicker fixed; floor swept |
| 5 | radio on; wall sign lit |
| 6 | plants alive; coffee steaming |
| 7 | everything running; warm light through the window |

Light is the main signal: ambient and key light intensity and colour are interpolated from the condition, and the listed props switch on at their step.

### 3. Power is separate from condition

`powered = hackatime token exists`. Unpowered draws condition 0's lighting over the real condition's props and outlines the fuse box. "Connected but unreachable" stays powered and shows the existing failure notice, because a Hackatime outage is not the participant's doing.

### 4. Permanent items come from the ledger

Shipped seconds are the sum of `hackatimeSeconds + lapseSeconds` over `state.ledger`; approved ships are the distinct `shipId`s in it. Marks, in `items.ts`:

| Shipped hours | Item |
|---|---|
| 10 | a proper workbench replaces the folding table |
| 25 | a second monitor |
| 50 | a pegboard tool wall |
| 100 | a couch and rug |

One trophy per approved ship, the shelf drawing at most 12. The ledger never shrinks, so these can never be lost.

### 5. Panels are server-rendered once and toggled on the client

`HqPage` renders every panel's content as server components and passes them to a client `Garage` shell as named slots. The shell shows one at a time. Opening a panel updates the address with `window.history.pushState` to `/hq?at=<object>`, which Next keeps in step with `useSearchParams` without a server request. The server reads `at` on a full load so links and action redirects open the right panel.

Why: a panel opens instantly and Hackatime is not called again, which is the "no polling, no extra API call" decision. All panels stay mounted while hidden, so what the owner typed at the packing table survives closing it. Alternative considered: a route or search-param navigation per panel. Rejected because each one would re-run the page and its Hackatime sync.

Panels are HTML dialogs over the canvas (not `drei` `Html` inside it), using the existing form components and `lite.css`.

### 6. Controls follow the city's link-strip pattern

A row of real buttons, one per object, is always in the DOM (`GarageControls`), styled as a quiet strip along the bottom. The canvas is `aria-hidden`; its meshes are a second way to trigger the same handlers. Hover on a mesh marks it and shows its label; focus on a button marks the same mesh.

Why: keyboard and screen-reader access, and tests click buttons. It also gives the "room can't be drawn" case for free: with no WebGL, or when the scene's error boundary trips, the strip and panels remain.

### 7. Who gets what

`gate.ts` gains a second predicate beside `canShowCity`:

- width below `CITY_MIN_WIDTH`: the desktop message only. The server always renders the panels, so on a narrow window the shell renders the message instead of them and never imports the scene.
- wide, no WebGL or scene error: strip, controls and panels, no room.
- wide, WebGL, reduced motion: the room with `frameloop="never"`-style single draws, no flicker, no van.
- otherwise: the full room.

Before hydration the shell renders the strip and controls, which are correct for every desktop case; the message replaces them only once the width is known to be small. A `ff_lite_city` style hint is not needed, because HQ is reached through the transition cover.

### 8. Active project: a column, with a request-level override

`lite_participants.active_project_id` (nullable, `ON DELETE SET NULL`). `activeProject(state, participant, override?)` returns, in order: the owned project named by `?project=`, the stored one if still owned, the project with the latest recorded day, the newest project, or null. `setActiveProjectAction` checks ownership, stores it and redirects to `/hq?at=board`.

`/projects/[id]` keeps `requireLiteParticipant` and `ownedProject` (404 for anyone else) and then redirects to `/hq?project=<id>`. It does not write, so a GET never changes state. Creating a project makes it active.

Alternative considered: a cookie. Rejected because the choice would differ per browser and tests could not set it from the database.

### 9. The packing table is one form shown as four stages

`PackingTable` replaces `LiteShipForm`. It is a single `<form>` posting to the unchanged `saveLiteShipAction`; the stages are fieldsets, three hidden at a time, so one `FormData` carries everything and the server contract does not move. Stage order and the field each owns live in a small table so a server field error maps to its stage.

- Next is blocked by the same client checks the current form makes (non-empty, `screenshotSelectionError`).
- A new ship always opens at stage 1, prefilled by `projectShips` as today. Opening at the first incomplete stage was rejected: a second ship is complete on arrival, and would open at the seal with last time's description.
- "Keep as a draft" lives on the seal stage only, because the server refuses incomplete drafts. In-progress input is held by the mounted form (decision 5), not saved.
- The seal stage renders `form.covers`, `form.inReview` and the Hackatime check that the current form shows inline.

### 10. Actions return to the garage

Every `redirect` in `src/app/lite/actions.ts` that targets `/projects/<id>` changes to `/hq?at=<panel>&<notice>`: Lapse to `bench`, ship saved to `table`, ship sent to `/hq?ship=submitted` with no panel, project saved and visibility to `board`, project created to `bench`. The `NOTICES` map moves from the project page to HQ and renders in a toast area over the room. `?ship=submitted` is what triggers the one-time leaving animation; the shell strips the notice params from the address after showing them so a reload does not replay it.

### 11. Scene build

- Fixed orthographic camera at the city's angle, framed on a room about 14 by 10 units, front and right walls omitted. No controls.
- Static geometry (floor, walls, furniture) merged through `Mesher` into a few meshes with vertex colours, rebuilt only when the `RoomView` changes. Clickable objects are separate meshes so they can be raycast and outlined.
- `frameloop="demand"`, invalidated on hover, on `RoomView` change and during the two animations (flicker at condition 3, the van). The scene is small enough to skip instancing and the still poster the city needs.
- Loaded with `next/dynamic`, `ssr: false`, behind the gate, inside an error boundary.
- The existing `TransitionCover` already bridges the load from the HQ building; the door uses `useEnterPlace` in reverse to go back.

### 12. The strip

`GarageStrip` is a server component above the room: two compact meters from `TodayProgress`'s logic, streak, multiplier, balance with `Coin`, and "read 3:42 pm". It replaces the three stat tiles and keeps their test ids (`lite-streak`, `lite-multiplier`, `lite-balance`, `lite-today`) so existing assertions move with little change.

## Risks / Trade-offs

- [The room looks crude, since furniture from boxes is harder to read than buildings] → Budget a visual pass with screenshots at each condition (task 7), keep the object count at nine, and lean on lighting, which carries most of the mood for little geometry.
- [Removing the project page breaks every e2e test that uses it] → Keep the forms' labels, button names and test ids unchanged inside the panels, and migrate the specs in the same task group as each panel.
- [Phones lose HQ entirely, including logging a Lapse entry] → Accepted; the message says so plainly and links back. The dashboard and shop still work on a phone.
- [A dark room at condition 0 hides the objects] → Objects keep a faint rim light at every condition and the control strip is always legible; covered by the "neglected garage" scenario.
- [A participant returns after two weeks to a dark room and leaves] → The calendar says one productive day brings it back a step, and permanent items never go; the multiplier already resets harder than this.
- [`pushState` and action redirects disagree about which panel is open] → The server's `at` wins on a full load; the shell reads `useSearchParams` as its only source of truth.
- [All panels rendered on every load makes the page heavier] → At most five projects and one active one; the boxes panel lists ships across projects in one query per project, the same queries the project pages run today.
- [MODIFIED delta for `lite-city-dashboard` targets a requirement that lives in the unarchived `lite-onboarding` change] → Archive `lite-city-shop` and `lite-onboarding` before this change.

## Migration Plan

1. Ship the column migration (nullable, no backfill; null means "use the default").
2. Deploy. `/projects/<id>` links in old emails or bookmarks redirect into the garage.
3. Rollback is a code revert; the column can stay unused.

## Open Questions

- The exact props at each condition step and the four permanent items are placeholders to tune during the visual pass; the counts and marks are fixed by the spec.
