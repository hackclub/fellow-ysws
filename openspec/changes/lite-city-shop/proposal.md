# Proposal

## Why

The Fellows Lite dashboard is a plain page of numbers and lists, so the program doesn't feel alive or real. Coins can also be earned but not spent, which leaves participants with nothing to work towards.

## What Changes

- **A city for a dashboard.** On desktop, the Lite dashboard becomes a low-poly isometric city in the style of the Silicon Valley title sequence, drawn with three.js. Buildings are the navigation: hovering one highlights and labels it, clicking it opens its page. The look is straightforward, not cartoony: a locked camera, labelled buildings, very little motion.
- **Four named buildings.**
  - `facebook` opens other people's public projects.
  - `amazon` opens the shop.
  - The participant's own HQ opens their projects, streak and coins (what the dashboard shows today).
  - `YC` is visible but locked, marked "opening soon". Pitches are a later change.
- **A simpler dashboard on mobile.** Phones and narrow screens get a plain dashboard with the same destinations and the same numbers, and no 3D rendering. The same plain view serves devices without WebGL and people who ask for reduced motion.
- **A shop where coins are spent.** Participants browse items and buy them with paid coins. Pending coins cannot be spent. The shop page is styled after an online megastore (search bar, product grid, buy button) with original lettering, not copied logos or assets.
- **Shipping address from Hack Club Auth.** Every order needs an address. It is read from Hack Club Auth at checkout, shown to the buyer for confirmation, and copied onto the order. Lite has no address form of its own.
- **Admin-managed shelves.** A Lite admin can add items, edit them, and remove them from sale. Removing an item never erases past orders.
- **An order queue.** A Lite admin sees every order with its address, marks it fulfilled, or refunds it, which returns the coins.
- **Fund stays as it is.** No Fund page, table or behaviour changes.

Out of scope, for later changes: pitches and the YC building's page, a second currency or second shop, user-count bands, automatic fulfilment, order emails or Slack messages, and a free camera or walking around the city.

## Capabilities

### New Capabilities

- `lite-city-dashboard`: the city view of the Lite dashboard, its buildings and where they lead, the locked building, and the plain dashboard for mobile, no-WebGL and reduced-motion visitors.
- `lite-shop`: shop items and their admin management, buying with paid coins, the spendable balance, the Hack Club Auth address at checkout, orders, fulfilment and refunds.

### Modified Capabilities

None. The Lite capabilities this builds on (`lite-earnings`, `lite-projects`) live in the unarchived `fellows-lite` change, not in `openspec/specs/`, so they cannot be modified by delta here. The one behaviour that touches them, the balance becoming earned minus spent, is stated in `lite-shop`. `prototype-shipping` is not changed.

## Impact

- **New code:** the city scene and plain dashboard under `src/components/lite/`, shop pages under `src/app/lite/shop/**`, admin pages under `src/app/lite/admin/shop/**` and `src/app/lite/admin/orders/**`, shop logic under `src/lib/lite/`, two new tables and one migration, new unit, integration and e2e tests.
- **Edited code:** `src/app/lite/dashboard/page.tsx` (hosts the city or the plain view), the Lite nav in `src/components/lite/LiteShell.tsx` (adds the shop), the Lite balance calculation (subtracts spending), and Lite sign-in in `src/lib/lite/auth.ts` (a checkout flow that re-reads the address).
- **New dependencies:** `three`, and `@react-three/fiber` with `@react-three/drei` if they work with this repo's React and Next versions. This is checked first in the build.
- **Outside the repo:** the Hack Club Auth app must be approved for the `address` scope, and `HACKCLUB_AUTH_EXTRA_SCOPES` must include it on the Lite deployment.
- **Personal data:** orders hold a postal address belonging to a minor. It is encrypted at rest like ship content and shown only to the buyer and Lite admins.

## Open Questions

The specs take the stated default; change it before the build if it is wrong.

| Question | Default taken |
|---|---|
| How close should the shop and signs look to the real brands? | Original lettering and a megastore-style layout; no copied logos or assets. |
| Do items have limited stock? | Optional. An item with no stock count is unlimited. |
| Can a buyer cancel their own order? | No. Only an admin refunds. |
| Is there a limit of one per person on an item? | No limit in this change. |
| What does the YC building do when clicked? | Shows "opening soon" and goes nowhere. |
