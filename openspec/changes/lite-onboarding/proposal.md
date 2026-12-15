# Proposal

## Why

A new Fellows Lite participant lands in the city with no explanation: nothing says that HQ is where a project starts, that Hackatime must be connected first, or that coins can only be spent once a ship is approved. The city also still behaves like a picture with links on it: clicking a building swaps the page abruptly, and returning flashes the plain page before the city redraws.

## What Changes

- **A tour of the four places.** On a participant's first visit to the dashboard, a four-step tour explains HQ, facebook, amazon and YC in turn, then offers to start a project. It can be skipped at any step and replayed later. Phones and reduced-motion users get the same steps as plain cards.
- **A getting-started checklist.** Five steps (connect Hackatime, create a project, log a 30-minute day, ship, spend coins) shown on the dashboard, each ticked from what the participant has actually done and each linking to where it is done. It goes away when finished or dismissed.
- **Balance only, bottom-left.** The dashboard shows one figure, the spendable balance, in the bottom-left corner of the city. Pending coins, streak and today's multiplier are shown in HQ only (they already are).
- **A coin.** The balance is shown beside a turning coin with a `$` on its face. The same coin marks coins in the shop header and is the loading mark.
- **Going inside a building.** Clicking a named building moves the view in toward it, the screen fills with that building's colour, and the destination opens. A loading mark shows if the page isn't ready by then. Returning to the dashboard shows the loading mark until the city has drawn, then the view pulls back out of the building that was left.
- **No flash of the plain page** for people who had the city last time: the dashboard opens in the city's layout straight away.

Not in this change: explaining individual shop items, any change to how coins are earned or spent, and anything on Fellows Fund.

## Capabilities

### New Capabilities
- `lite-onboarding`: the first-visit tour of the dashboard's places and the getting-started checklist, including skipping, replaying and dismissing them.

### Modified Capabilities
- `lite-city-dashboard`: the figures shown over the city change to the balance alone, with a coin; entering a building, the loading mark and the return to the city are added.

`lite-city-dashboard` was introduced by the `lite-city-shop` change, which is implemented but not yet archived, so it is not yet under `openspec/specs/`. Archive `lite-city-shop` before this change so the delta here applies to it.

## Impact

- **Database:** two nullable timestamps on `lite_participants` (tour seen, checklist dismissed); one migration, additive.
- **Code:** `src/app/lite/dashboard/page.tsx`, `src/components/lite/city/*` (camera move, loading frame, tour spotlight), `src/components/lite/LiteShell.tsx` (the colour cover that survives a page change), `src/components/lite/ShopBar.tsx` (coin), `src/lib/lite/city/places.ts` (tour copy), new `src/lib/lite/onboarding.ts`, `src/app/lite/lite.css`.
- **Cookies:** one new non-sensitive cookie on the Lite host remembering that this browser showed the city.
- **Tests:** existing e2e assertions on the dashboard's streak, multiplier and pending figures move to `/hq`.
- **Dependencies:** none added. The coin is CSS, not three.js.
- **Fellows Fund:** untouched.
