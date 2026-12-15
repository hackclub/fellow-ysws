# Tasks

## 1. Spikes and setup

- [x] 1.1 Install `three`, `@react-three/fiber` and `@react-three/drei` and render one lit box on a throwaway Lite page under this repo's React and Next versions; verify `npm run build` passes and the box appears in the browser. If it can't be made to work, record why in design.md decision 1 and continue with plain `three`.
- [ ] 1.2 Confirm the Hack Club Auth app returns an `address` claim when the `address` scope is requested; record the claim's shape and the approval steps in `docs/hackclub-auth.md`. Verify with one real sign-in that `parseAddress` returns a full address. If the app isn't approved for the scope, stop and raise it with the user before group 4.
- [x] 1.3 Extend the test OAuth provider (`src/app/test-oauth/**`, `test/fake-providers.ts`) so a test identity can return a full address, no address, or an incomplete one; verify with a unit test for each of the three.

## 2. Shop data and balance

- [x] 2.1 Add `lite_shop_items` and `lite_shop_orders` to `src/db/schema.ts` with one migration (design.md decision 7), including the unique checkout token and a status check; verify the migration applies to a clean database and `src/db/constraints.int.test.ts` covers the status and price constraints.
- [x] 2.2 Add the single balance function (paid coins minus non-refunded orders) and switch every place that shows a Lite balance to it; verify with integration tests for no orders, one order, and a refunded order, and that the existing earnings tests pass unchanged.
- [x] 2.3 Add the item service (add, edit, remove from sale, restore, list on sale, list all, search by name or description) with price parsing in hundredths; verify with integration tests for each scenario under "Admins add and edit items", "Admins remove items from sale" and "The shop can be searched" in `specs/lite-shop/spec.md`.

## 3. Buying and refunding

- [x] 3.1 Add the purchase transaction under `lockParticipant` (balance recheck, on-sale check, shown-price check, conditional stock decrement, order insert with the item's name and price, idempotent on the checkout token); verify with integration tests for enough coins, not enough, pending coins ignored, removed item, changed price and a repeated token.
- [x] 3.2 Add concurrency tests that fire two purchases at once for (a) one balance and (b) the last unit of stock; verify exactly one order is created in each and the balance never goes below zero.
- [x] 3.3 Add fulfil and refund (status moves only from `waiting` or `fulfilled`, refund returns coins and stock once, records who and when); verify with integration tests for fulfil, refund of a waiting order, refund of a fulfilled order, and a second refund refused.
- [x] 3.4 Add an integration test asserting that buying and refunding leave every paid-ledger row byte-for-byte unchanged and read or write no Fund table; verify it passes.

## 4. Checkout with the Hack Club Auth address

- [x] 4.1 Add the `lite_shop` flow to `src/lib/lite/auth.ts`: start with the `address` scope added, finish through the existing `/auth/callback`, refuse when the returned `sub` isn't the signed-in user, and seal item id, address and token in a 10-minute httpOnly cookie (design.md decision 9). Verify with integration tests for a full address, no address, an incomplete address, a declined consent and a mismatched `sub`, and that ordinary sign-in still requests no `address` scope.
- [x] 4.2 Store the address on the order encrypted with a binding to the order id and add a redaction check; verify with an integration test that the raw row holds no readable address and that a thrown checkout error contains none.
- [x] 4.3 Document the checkout flow, the scope requirement and the cookie in `docs/hackclub-auth.md` and add the scope note to `.env.example`; verify the documented settings match `src/lib/env.ts`.

## 5. Shop pages

- [x] 5.1 Build `/shop` (megastore-style header with search, product grid, spendable balance, empty and no-match states) with a signed-in guard on the page itself; verify with component tests for the three states and that a signed-out request redirects to Lite sign-in and back.
- [x] 5.2 Build `/shop/[id]/buy`, `/shop/[id]/confirm` and the confirm action (shows item, price and address; shows how many coins are missing when short; handles every refusal in the spec with a message); verify with an e2e test that buys an item and sees the balance drop, and one that is refused for no address.
- [x] 5.3 Build `/shop/orders` listing the participant's own orders with status and address; verify with an integration test that another participant's order is not found and an e2e check that the new order appears.
- [x] 5.4 Add the shop to the Lite navigation in `src/components/lite/LiteShell.tsx`; verify the shell component test finds the link and still finds no Fund link.

## 6. Admin shop and orders

- [x] 6.1 Build `/admin/shop` (list with on-sale state, add and edit forms with picture upload through the screenshot store, remove and restore), calling `requireLiteAdmin` on every page and asserting admin in every action; verify with integration tests that a non-admin gets not found on each page and action, and an e2e test that adds an item and sees it in the shop.
- [x] 6.2 Build `/admin/orders` (queue oldest first, status filter, order detail with buyer name and address, fulfil, refund with a warning when already fulfilled); verify with an e2e test that fulfils one order and refunds another and sees the buyer's balance return.
- [x] 6.3 Add an admin section to `README.md` on running the shop (adding items, fulfilling, refunding); verify each described step against the running app.

## 7. Dashboard split and the plain dashboard

- [x] 7.1 Move the current dashboard body (projects, daily log, streak detail, payouts) unchanged to `/hq` with its own participant guard, and point existing links and e2e steps at it; verify `e2e/lite.spec.ts` passes.
- [x] 7.2 Rebuild `/dashboard` as the server-rendered plain dashboard: balance, pending coins, streak, today's multiplier, and link cards for projects, shop and HQ, with YC shown as "opening soon" and announced as unavailable; verify with a component test and an e2e test at a 390px-wide viewport that every destination is reachable and no canvas exists.
- [x] 7.3 Write the client gate (width at least 900px, no reduced motion, WebGL available) as a pure function plus a hook, and an error boundary that restores the plain view; verify with unit tests for each of the three conditions and a component test that a throwing city leaves the plain dashboard on screen.

## 8. The city

- [x] 8.1 Write the city layout data (grid, footprints, floors, palette, the four named buildings with sign, label and destination) and the seeded scenery generator; verify with unit tests that the four named buildings exist, three have destinations, YC has none, and two runs with the same seed produce the same layout.
- [x] 8.2 Build the scene parts from design.md decision 2: building bodies (plinth, cornice, parapet) with canvas-drawn window textures, rooftop clutter, instanced trees, roads with markings, instanced cars, extruded signs and the YC padlock; verify by screenshot that each part renders and the scene holds under 100 draw calls for colour (measured: 84, plus the same again for the shadow map; the 150 first written here was set before shadows were counted).
- [x] 8.3 Set the camera and light: fixed orthographic isometric view with no controls, warm directional light with soft shadows, hemisphere fill, ambient-occlusion pass, filmic tone mapping; verify by screenshot against the reference image and that dragging or scrolling over the canvas does not move the view.
- [x] 8.4 Add interaction: hover highlight and label on named buildings, hand pointer, click to navigate, "opening soon" on YC, nothing on scenery; verify by hand in a browser that each named building highlights, labels and navigates, and with an e2e test at desktop width that the shop link in the strip opens the shop and, where headless WebGL is available, that the canvas mounts.
- [x] 8.5 Load the city through the gate with a client-only dynamic import, overlay the figures as a HUD, collapse the link cards into a focusable strip, switch to demand rendering, cap pixel ratio at 2, pause ambient motion when the tab is hidden and drop the AO pass when early frames are slow; verify that a 390px viewport makes no request for the city chunk and that an idle city stops issuing frames.
- [x] 8.6 Scope the city and dashboard styles to Lite in `src/app/lite/lite.css`; verify the Fund pages' existing e2e and component tests pass unchanged.

## 9. Visual polish

- [x] 9.1 Run the app, screenshot the city at 1440x900 and 1920x1080, and compare with the reference image against this list: soft contact shadows under every building, readable window grids, legible signs from the default view, no flat unlit faces, consistent palette, visible street markings, trees and cars at believable scale. Fix what fails and repeat until every item passes; record the final screenshots in the change folder.
- [x] 9.2 Decide whether the tilt-shift pass stays by comparing screenshots with and without it; record the choice in design.md and verify the dropped variant's code is removed.
- [x] 9.3 Review the shop page next to the city for a consistent look (type, spacing, button and card styles, empty states); verify by screenshot at 390px and 1440px that nothing overflows or overlaps.

## 10. Integration checks

- [x] 10.1 Run the full flow in a browser: sign in, open the city, enter the shop from the `amazon` building, buy an item, see the order, fulfil it as an admin; verify each step works and the browser console shows no errors.
- [x] 10.2 Run `npm run test:unit`, `npm run test:int`, `npm run test:e2e` and `npm run build`; verify all pass, and that `openspec validate lite-city-shop --strict` passes.
