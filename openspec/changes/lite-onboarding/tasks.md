# Tasks

## 1. Data and actions

- [x] 1.1 Add nullable `tour_seen_at` and `checklist_dismissed_at` to `lite_participants` in `src/db/schema.ts` and generate the migration; verify `npm run db:migrate` applies it to the test database and existing rows have both null.
- [x] 1.2 Write `src/lib/lite/onboarding.ts`: the pure checklist function (facts in, five steps with done flags, links and a count out) and the facts loader (Hackatime connected, has a project, has a productive day, has a ship in any status, has an order in any status); verify with unit tests for each step and count, and integration tests that a refunded order and a rejected ship still count.
- [x] 1.3 Add server actions to mark the tour seen and dismiss the checklist, each acting only on the signed-in participant's own row; verify with integration tests that the caller's row changes, another participant's does not, and a signed-out or non-participant call records nothing.

## 2. Balance and coin

- [x] 2.1 Build the `Coin` component in CSS (two faces with `$`, a rim, slow turn, small and large sizes, still under reduced motion, hidden from assistive technology) with styles scoped to Lite in `src/app/lite/lite.css`; verify with a component test that it is `aria-hidden` and by screenshot at both sizes.
- [x] 2.2 Reduce the dashboard's figures to the balance alone beside the coin, with an accessible label ending in "coins", placed bottom-left in the city layout and under the title on the plain page; move the e2e assertions on streak, multiplier and pending coins from `/dashboard` to `/hq`; verify `e2e/lite.spec.ts` and `e2e/lite-shop.spec.ts` pass and a new e2e check finds no streak or pending figure on the dashboard.
- [x] 2.3 Use the coin beside the balance in `src/components/lite/ShopBar.tsx`; verify by screenshot at 390px and 1440px that the header doesn't wrap badly.

## 3. Checklist

- [x] 3.1 Build the checklist panel (count, five steps with links, a dismiss button) and render it on the dashboard from the loader, hidden when complete or dismissed, top-left in the city layout and in the page flow on the plain view; verify with component tests for 0 of 5, partly done and all done, and an e2e test that the count rises from 1 to 2 after creating a project and that dismissing survives a second browser context.

## 4. Tour

- [x] 4.1 Add tour copy for each place and the tour order to `src/lib/lite/city/places.ts`; verify with a unit test that every place has copy, the order is HQ, facebook, amazon, YC, and the YC copy says it isn't open yet.
- [x] 4.2 Build the `Tour` component (step text, "n of 4", Back, Next, Skip, Escape to skip, last step offering "Start a project" and "Done", focus moved in on open and back on close, step text in a polite live region) and a context carrying the current place; verify with component tests for forward, back, skip, Escape, the last step's two choices and focus.
- [x] 4.3 Start the tour on the dashboard when `tour_seen_at` is null, mark it seen on skip, done or "Start a project", and add a "take the tour again" button; verify with an e2e test that a new participant sees it, skipping persists across a reload and a second browser context, leaving mid-tour starts it over, and replay works.
- [x] 4.4 Mark the current place: a class on its link in the plain view and the building's outline in the city; verify with an e2e check at 390px that the right link is marked on each step and no canvas exists, and by screenshot in the city for each of the four steps.

## 5. Entering and returning

- [x] 5.1 Add `TransitionCover` and its context to `src/components/lite/LiteShell.tsx`: a full-screen cover in a place's colour, the large coin after 150ms opaque, cleared on pathname change and by a 6-second timer; verify with component tests for show, clear on route change and clear on timeout, and that the shell test still finds no Fund link.
- [x] 5.2 In `CityScene`, on clicking an unlocked building, ease the camera toward it for 600ms while invalidating, start the cover for the last 200ms, then navigate; ignore further clicks while entering; shake the padlock on YC instead; verify by hand and screenshots at the start, middle and end, that the canvas frame counter stops rising after the move, and that the time from click to `router.push` is under one second.
- [x] 5.3 Route the link strip through the cover without a camera move when the city is on, and leave plain-view links as ordinary links; verify with an e2e test (where headless WebGL exists) that Enter on the amazon link reaches the shop and the cover is gone, and at 390px that no cover element appears.
- [x] 5.4 Remember the entered place in `sessionStorage` and, on the city's first draw, start zoomed on it and ease back over 500ms; verify by hand that returning from each of the three buildings pulls back from the right one and that a direct visit starts at the default view.
- [x] 5.5 Add the `loading` frame state: set or clear the `ff_lite_city` cookie from the gate, read it on the server to render the city layout with the large coin, and fall back to plain when the gate fails; verify with a component test of the three states, an e2e test that a second desktop visit never shows the plain layout class, and one that the same cookie at 390px still gives the plain dashboard with no city chunk requested.

## 6. Polish and docs

- [x] 6.1 Review in a browser at 1440x900 and 1920x1080: tour panel, checklist, balance and link strip don't overlap each other or the Hackatime notice; the camera move, cover and return read as one motion; save final screenshots in this change's folder.
- [x] 6.2 Add the tour, checklist and the `ff_lite_city` cookie to the Fellows Lite section of `README.md`; verify each statement against the running app.

## 7. Integration

- [x] 7.1 Run the full flow as a new participant in a browser: join, take the tour, start a project from its last step, return to the city, enter the shop from the building; verify each step works and the console shows no errors.
- [x] 7.2 Run `npm run test:unit`, `npm run test:int`, `npm run test:e2e` and `npm run build`; verify all pass and `openspec validate lite-onboarding --strict` passes.

## Workflow follow-up

- Archive `lite-city-shop` before archiving this change, so the `lite-city-dashboard` delta has a main spec to apply to.
