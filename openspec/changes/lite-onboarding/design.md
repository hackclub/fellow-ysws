# Design

## Context

See proposal.md for why. What exists (from `lite-city-shop`, implemented, not archived):

- `/dashboard` server-renders a plain dashboard (figures plus a link to each place). `CityDashboard` (client) checks a gate (width at least 900px, no reduced motion, WebGL), then loads `CityScene` by dynamic import and switches the frame to `data-city="on"`, which restyles the same figures and links as an overlay.
- `CityScene` is a fixed orthographic view drawn on demand: it renders nothing while idle. Named buildings have a hit area, a hover outline and a label; a click calls `router.push`.
- `PLACES` in `src/lib/lite/city/places.ts` is the one list of places both views use.
- `lite_participants` holds only `timezone` and `joined_at`.
- `LiteShell` wraps every Lite page and persists across client navigations.

Constraints: the plain dashboard must stay complete without the city; an idle city must draw nothing; phones must never download three.js; nothing touches Fellows Fund.

## Goals / Non-Goals

**Goals:**
- One set of tour copy and one tour component for both the city and the plain view.
- Checklist state derived from data that already exists, so it can't drift.
- The enter and return animations add no waiting beyond what the page load already costs.

**Non-Goals:**
- A general product-tour framework, tooltips on other pages, or analytics on tour completion.
- A 3D coin, free camera movement, or interiors for the buildings.
- Explaining shop items.

## Decisions

### 1. Two timestamps on the participant, nothing else stored

`lite_participants` gains `tour_seen_at` and `checklist_dismissed_at`, both nullable. Two server actions set them, each guarded by `requireLiteParticipant`-style checks and scoped to the session's own user id; neither takes a user id from the form.

The tour's current step is client state only. Leaving mid-tour stores nothing, so it starts over next visit, which is what the spec asks for.

*Alternative considered:* a cookie or localStorage flag. Rejected: it resets per device, so someone who skipped on a laptop would get the tour again on a phone.

### 2. Checklist is computed, not stored

`src/lib/lite/onboarding.ts` exports a pure function from facts to steps, and a loader that gathers the facts:

| Step | Done when | Source | Link |
|---|---|---|---|
| Connect Hackatime | a Hackatime token exists | `readHackatimeToken` (already called by the dashboard) | `/auth/hackatime/start?next=/dashboard` |
| Create a project | at least one project | `loadState` (already loaded) | `/projects/new` |
| Log a 30-minute day | any day counted as productive | `loadState` | `/hq` |
| Ship | at least one ship in any status | one `exists` query on `lite_ships` | `/hq` |
| Spend coins | at least one order in any status | one `exists` query on `lite_shop_orders` | `/shop` |

The dashboard already loads the first three, so the checklist adds two small queries, and those are skipped once it is dismissed. The pure function is what gets unit-tested.

"Ship" completes on submission rather than approval: approval is a reviewer's action, and a step the participant can't complete themselves is a bad checklist item.

### 3. Tour copy lives on `PLACES`; one tour component

Each place gains a `tour` string. Tour order is a separate constant (`hq, facebook, amazon, yc`) because the link order on the page is different. `Tour` is a client component rendered by the dashboard with `initialOpen` from the server (`tour_seen_at` is null). Replay is a button on the dashboard that puts the tour back on its first step; it needs no address parameter, so a reload never restarts it.

It renders a labelled, non-modal panel (step text, "2 of 4", Back, Next, Skip; on the last step "Start a project" and "Done"). Focus moves to the panel on open and back to the dashboard on close; step text sits in a polite live region; Escape skips. It is not a modal dialog: the dashboard behind it stays usable, which is also what makes "skip" low-stakes.

Pointing at the place: the tour puts the current place id in a small context. The plain view marks the matching link with a class. `CityScene` reads the same id and shows that building's existing hover outline and dims nothing else. The camera does not move during the tour; all four buildings are already in view.

Marking the tour seen also revalidates `/dashboard`. Without that, the browser's cached copy of the page still says the tour is unseen, and coming back from a building started it again.

*Alternative considered:* a library such as a product-tour package. Rejected: four steps, and it would have to be taught about a WebGL canvas anyway.

### 4. Balance only, and where things sit

The dashboard's HUD becomes one stat. In the city layout it sits bottom-left; the link strip stays bottom-centre. The tour and the checklist share the top-left corner, which is clear of all four buildings: the tour shows first and the checklist takes its place when the tour closes. (A panel above the link strip was tried first and covered HQ, the building its first step describes.)

Signed in, there is no navigation bar on any page but the home page (asked for after the first build). `LiteHeader`, a client component in the shell, decides from `signedIn` and the path: nothing above the dashboard or the join step, one quiet "Back to the city" link in the page's own column above its heading on every other page (the shop instead carries the link inside its own bar, left of its name, so nothing sits on top of that bar), the full site header for visitors and on `/`. Sign-out, the tour replay and, for admins, "Review" are in the dashboard's bottom-right corner. On the plain page the order is title, balance, tour, checklist, links.

Pending, streak and multiplier are removed from `/dashboard`. `/hq` already shows all three, so nothing is lost. Existing e2e assertions on those figures move to `/hq`.

### 5. The coin is CSS

`Coin` is a small server-safe component: two faces and a rim built from a few elements, turned with a CSS 3D transform. It turns slowly, and `prefers-reduced-motion` stops it. It is `aria-hidden`; the number beside it carries an accessible label ending in "coins". Sizes: small beside the balance and in the shop header, large as the loading mark.

*Alternative considered:* a three.js coin. Rejected: beside the balance it would either need a second WebGL context or keep the city rendering forever, undoing draw-on-demand; and phones and the shop have no canvas at all.

### 6. Entering a building

```
click building
  -> router.prefetch(href) was already called on hover; called again here
  -> CityScene: camera target and zoom ease toward the building   600ms
  -> shell cover fades in, in the building's accent colour        200ms (overlaps the last 200ms)
  -> router.push(href)
  -> cover shows the large coin if the route hasn't changed 150ms after it is opaque
  -> pathname changes: cover fades out                             200ms
```

- The camera move is a `useFrame` interpolation of the orthographic camera's zoom and look-at point that calls `invalidate()` while it runs, so draw-on-demand is kept: frames are drawn for 600ms, then none.
- The cover is a `TransitionCover` client component mounted in `LiteShell`, with a context exposing `enter(placeId, { delay })`. A building click passes a 400ms delay so the cover fades over the last 200ms of the camera move; the link strip passes none. It must live in the shell, not the city, because the city unmounts on navigation. It clears on `usePathname()` change and on a 6-second safety timer.
- Total time before the push is 600ms, inside the spec's one-second limit.
- YC: no camera move; the padlock shakes for 300ms and the "opening soon" label shows.
- Link clicks in the strip (pointer or keyboard) call `enter` with no camera move when the city is on. On the plain view they are ordinary links with no cover.
- While entering, further clicks on buildings are ignored.

*Alternative considered:* the View Transitions API. Rejected for now: it can't animate from inside a WebGL canvas, which is the whole effect.

### 7. Returning, and no flash of the plain page

On entering, the place id is written to `sessionStorage`. When `CityScene` first draws on the dashboard and finds one, it starts zoomed on that building and eases out to the default view over 500ms, then clears it.

To avoid the plain layout flashing on desktop before the gate runs, the client sets a cookie `ff_lite_city=1` (Lite host, path `/dashboard`, one year, not httpOnly, no personal data) whenever the gate passes, and deletes it when the gate fails. The cookie's name lives in `src/lib/lite/city/places.ts`, not in a client component: a constant imported from a `"use client"` file into a server component is a reference, not the string. The server reads it and renders the frame as `data-city="loading"`: the city's layout, a dark background the colour of the city's asphalt, and the large coin where the city will be. The balance and link strip are positioned by the same CSS as `on`, so they are usable immediately. When the gate fails on the client despite the cookie, the frame falls back to `off` and the cookie is removed.

The frame therefore has three states: `off` (plain), `loading` (city layout, coin), `on` (city drawn).

*Alternative considered:* deciding from the `Sec-CH-Viewport-Width` client hint. Rejected: it doesn't say anything about WebGL or reduced motion, and isn't sent by every browser.

### 8. Testing

- Unit: the checklist function for each step and count; tour order and that every place has tour copy.
- Integration: the two actions (sets only the caller's row; refuses a non-participant), and the facts loader against real rows (refunded order still counts; a ship in any status counts).
- Component: `Tour` (next, back, skip, Escape, last step, focus), the checklist states, the frame's three states, `Coin` being hidden from assistive tech.
- E2E: first visit shows the tour, skip persists across a reload and a second browser context; replay; checklist count moves as a project is created; plain view at 390px; with headless WebGL, clicking the amazon link strip reaches the shop and the cover is gone afterwards.
- By hand, with screenshots: the camera move, the cover, the return, the coin, the layout at 1440 and 1920.

## Risks / Trade-offs

- [The enter animation makes navigation feel slower for frequent users] → it is 600ms, the page loads during it, and the link strip skips the camera move entirely.
- [The cover gets stuck if navigation fails] → cleared on pathname change and by a 6-second timer.
- [The cookie says "city" but this visit can't show it (window resized, WebGL lost)] → the gate still decides; the frame drops to plain and the cookie is removed. One frame of city layout may show first.
- [The tour panel covers part of the city on short screens] → it sits above the link strip at a fixed maximum width; on the plain view it is in the page flow.
- [A `$` on the coin may read as dollars] → accepted at the user's request; the label always says "coins".
- [Removing three figures from the dashboard breaks existing tests] → those assertions move to `/hq` in the same task that removes them.

## Migration Plan

1. Archive `lite-city-shop` first so `lite-city-dashboard` exists as a main spec.
2. Deploy. The migration adds two nullable columns; existing participants have both null, so each sees the tour once and the checklist until done or dismissed.
3. Rollback: redeploy the previous build. The columns can stay.

If existing participants should not get the tour, the migration can set `tour_seen_at = joined_at` for rows that already exist. Default here: they do get it, once, since the city is new to them too.

## Changes after the first build

Three things were asked for after trying the first build, and replace what is written above where they differ.

**The tour is a spotlight, not a side panel.** A panel in the corner was easy to ignore. `Tour` now renders a dimmer over the page and is a modal dialog: Tab cycles inside it and clicks on anything else land on the dimmer. Over the city, `CityScene` projects the current building's box to screen pixels (`SpotOn`) and hands `CityDashboard` a circle; that sets `--spot-x/y/r` on the frame, the dimmer draws a ringed hole there with a radial gradient, and the words sit on whichever side of the ring has room (`data-tour-side`). The three properties are registered with `@property` so the ring glides between steps. On the plain page the dimmer is a fixed layer and the current place's link is raised above it. The checklist is hidden during the tour.

**The cover is an iris with the place's name.** The flat colour with a spinning coin read as a blank screen whenever the next page was slow (and every page is slow the first time in `next dev`, which compiles on demand). The cover now closes in with a `clip-path` circle in the building's colour, shows the place's name in large type, and only shows a thin running line along the bottom if the page takes more than about 0.7s. With reduced motion it fades.

**A still of the city replaces the loading coin.** `public/lite/city-poster.webp` is a capture of the city at rest. The camera fits a 61 x 46 piece of ground into the frame, so the still is sized in CSS from the frame's own size (`min(100cqw / 61, 100cqh / 46) * 101.2`) and every building sits exactly where the canvas will draw it at any window shape the frame allows; the live city then fades in over it. `onReady` now fires on the second drawn frame, not when the canvas is created, so the fade never reveals an empty canvas. The still must be captured again if the city's layout, colours or camera change: it is two screenshots at 20px a unit (2024x920 and 1220x976, overlays hidden) joined on a 2024x976 canvas and scaled to 1800px wide.
