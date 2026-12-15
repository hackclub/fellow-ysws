# Design

## Context

See proposal.md for motivation. What shapes the approach:

- Lite is served from `src/app/lite/**` on its own host. The dashboard at `/dashboard` today carries the participant's projects, daily log, streak and coins.
- Coins are whole hundredths. Paid days sit in an append-only ledger; the balance is their sum. Shipping takes a per-participant lock (`lockParticipant`) inside a transaction.
- `src/lib/auth/providers.ts` already parses the Hack Club Auth `address` claim into a `PostalAddress`. The scope is only requested when listed in `HACKCLUB_AUTH_EXTRA_SCOPES`, and only works if the OAuth app is approved for it. Lite does not keep the Hack Club access token, so an address can only be read during an OAuth round trip.
- Lite admin pages exist (`/admin/rate`, `/admin/ships`) and guard with `requireLiteAdmin` on each page.
- Screenshots already have an upload, storage and URL path (`src/lib/screenshots/**`).
- The repo has no 3D dependency. It runs React 19 and Next 16.
- There is no artist. The city is built from code and polished by iteration against the reference image the user supplied (the Silicon Valley title sequence).

## Goals / Non-Goals

**Goals:**

- A city that reads as the reference at a glance: lighting, palette, window grids, signage, streets.
- Phones never download or run the 3D code.
- A purchase can never overspend a balance or oversell stock.
- No abandoned-checkout address is kept at rest.

**Non-Goals:**

- A modelled asset pipeline (Blender, GLB files).
- Camera movement, day and night, weather, or other participants shown in the city.
- Automated fulfilment or tracking numbers.
- Changing how coins are earned or how the paid ledger is stored.

## Decisions

### 1. react-three-fiber and drei, with plain three.js as the fallback

R3F gives per-mesh hover and click events, which is most of the interaction here, and fits the React tree. The first task confirms R3F and drei install and render under React 19 and Next 16. If they don't, the scene is written against plain `three` with one raycaster; nothing else in this design changes.

*As built:* three 0.187, @react-three/fiber 9, drei 10 and @react-three/postprocessing 3 build and render under React 19.3 and Next 16.4; no fallback was needed. The three.js npm package no longer ships its example fonts, so the one typeface used for the signs is vendored with its licence in `src/components/lite/city/font/`.

*Alternative considered:* a pre-rendered image with hotspots. Cheaper and identical-looking, but the user asked for a live three.js scene and hover lighting is the main thing that makes it feel alive.

### 2. The city is data plus a small set of parts

One layout file lists every building: grid position, footprint, floors, palette entry, and for named buildings an id, sign text, hover label and destination. Scenery is generated from a seeded random so it is identical on every load. Parts are few and reused:

| Part | Technique |
|---|---|
| Building body | box with a plinth, cornice and parapet rim (thin bright edges read better than a bevel at this size); one storey of facade drawn to a canvas in four styles, tinted per building by vertex colour |
| Rooftop clutter | air handlers and stair bulkheads, scattered by seed |
| Trees | one faceted shape, instanced |
| Roads, lane lines, crosswalks | flat strips on a ground plane |
| Cars | parked cars merged into the scenery; moving cars are one instanced mesh |
| Signs | extruded 3D text on roofs and facades |
| Lock on YC | a padlock mesh over a desaturated building |

Look: orthographic camera at a fixed isometric angle; one warm directional light with soft shadows; a hemisphere fill; ambient occlusion as a post pass; filmic tone mapping; a small fixed palette (beige, glass blue, asphalt, two greens, one accent per named building). A tilt-shift pass is optional and added only if it survives the visual review.

*As built:* all scenery is merged into five meshes (one per facade style plus one for everything untextured) so the city costs the same to draw however many buildings it has. A frame is about 84 draw calls for colour and the same again for the shadow map; the click targets are not drawn at all. Tone mapping is three.js's neutral curve rather than ACES, which washed out the sign colours. **Tilt-shift was tried and dropped:** at this camera angle it blurred the `facebook` sign and the outer buildings, and legible signs matter more than the miniature effect. Its code is removed.

*Alternative considered:* loading a GLB. Rejected because nobody is making one.

### 3. The server renders the plain dashboard; the city is added on the client

`/dashboard` always server-renders the plain dashboard: the figures and link cards for projects, shop, HQ, and YC as "opening soon". This is the mobile view, the fallback, and what keyboards, screen readers and Playwright use.

A small client gate then checks three things: viewport at least 900px, no `prefers-reduced-motion`, and a WebGL context can be created. Only when all three pass does it `import()` the city chunk (`ssr: false`). When the city mounts, the link cards collapse into a compact, still-focusable strip and the figures become a HUD over the canvas. An error boundary around the city restores the plain view on any failure.

This is what keeps three.js off phones: the chunk is never requested there.

*Alternative considered:* CSS media queries hiding the canvas on mobile. Rejected because the code would still download and run.

### 4. Draw on demand

The canvas uses demand rendering: it redraws on hover changes and while an ambient animation is running, not at 60fps forever. Ambient motion is limited to a few cars and one balloon. It runs only for a few seconds after the pointer last moved over the city and never while the tab is hidden, so a city nobody is touching draws no frames at all. Pixel ratio is capped at 2, and the AO pass is dropped when the first frames are slow.

### 5. The current dashboard body moves to `/hq`

The projects list, daily log, streak detail and payouts that make up today's dashboard move, unchanged, to `/hq`. The HQ building and the "your work" link go there. `/dashboard` keeps only the summary figures. Existing e2e tests that drive the daily log are pointed at `/hq`.

*Alternative considered:* keeping everything on `/dashboard` below the city. Rejected because the city is meant to be the page, as in the forge reference, not a banner above a long list.

### 6. Signs and the shop look are original

Sign text is `facebook`, `amazon` and `YC` as the user asked, set in the scene's own lettering and colours. The shop page borrows the megastore genre (dark header with a search bar, product grid, yellow buy button) without any real logo, wordmark artwork or copied asset. This keeps the joke without the page being mistakable for the real store.

### 7. Two tables; spending is separate from earning

- `lite_shop_items`: id, name, description, picture key, price (hundredths), stock (nullable, null is unlimited), on-sale flag, created by, timestamps.
- `lite_shop_orders`: id, user id, item id, item name and price as bought, encrypted address, status (`waiting`, `fulfilled`, `refunded`), a unique checkout token, created at, decided at, decided by.

The paid ledger is not touched. One function computes the balance as ledger sum minus the sum of non-refunded orders, and every place that shows a balance calls it.

*Alternative considered:* negative rows in the paid ledger. Rejected: the ledger is keyed to paid days and ships and is promised to be append-only and earn-only.

### 8. Purchases run under the participant lock

A purchase is one transaction: take `lockParticipant`, recompute the balance, check the item is on sale and its price equals the price the buyer was shown, decrement stock with a conditional update (`stock > 0`), insert the order. The order's unique checkout token makes a repeated submit a no-op. Refund is the mirror: one transaction that flips status only from `waiting` or `fulfilled`, and returns the unit to stock.

### 9. Checkout re-reads the address through the existing callback

```
/shop/<item>/buy
   -> start OAuth with scopes + "address", flow kind "lite_shop", item id in the flow
   -> Hack Club Auth (usually silent: the buyer is already signed in there)
   -> /auth/callback  (same redirect address as sign-in; the saved flow says which kind)
   -> check the returned sub is the signed-in user
   -> seal {item id, address, token} in an httpOnly cookie, 10 minute life
   -> /shop/<item>/confirm  shows item, price, address
   -> confirm action: run decision 8, copy the address onto the order, clear the cookie
```

- Checkout adds the `address` scope when the configured scopes don't already include it. (As found during implementation: production already sets `HACKCLUB_AUTH_EXTRA_SCOPES="birthdate address"` for the Airtable sync, so sign-in already asks for it and the app already needs HQ-official approval. Checkout adds no new approval.)
- Reusing `/auth/callback` means no new redirect address has to be registered.
- The address lives in a sealed cookie until the order exists, so an abandoned checkout leaves nothing in the database.
- On the order it is encrypted with a binding to the order id, the same pattern as ship content.
- An address counts as usable when line 1, city, postal code and country are present.

*Alternative considered:* using the address already saved on the user at sign-in (Fund's sign-in stores it for the Airtable sync when the scope is configured). Rejected: it goes stale between sign-in and purchase, and it isn't there at all when the scope isn't configured. Checkout reads a fresh one and the order keeps its own copy.

### 10. Item pictures reuse the screenshot store

Admin item pictures go through the existing upload checks and storage. No new storage code.

### 11. Admin pages follow the rate page

`/admin/shop` (list, add, edit, remove and restore) and `/admin/orders` (queue with status filter, order detail, fulfil, refund). Every page calls `requireLiteAdmin` itself and every action asserts admin again; nothing relies on a layout guard.

### 12. Testing the city

The canvas is not asserted pixel by pixel. Tests cover: the layout data (each named building has a sign, label and destination; YC has none), the gate function (width, reduced motion, WebGL), and the plain dashboard and links end to end at phone and desktop widths. Polish is a manual loop written into the tasks: run the app, screenshot the city, compare with the reference, fix, repeat.

## Risks / Trade-offs

- [R3F or drei don't work with React 19 / Next 16] → Checked in the first task; fall back to plain three.js per decision 1.
- [The Hack Club Auth app isn't approved for the `address` scope] → Checked in the second task. Without it there is no checkout; stop and raise it with the user rather than adding an address form.
- [Hack Club Auth asks the buyer to sign in again mid-checkout] → Acceptable; the flow returns them to the confirmation page.
- [Code-built art falls short of the reference] → The lighting and repetition carry most of the look and are achievable; hand-placed detail (crowds, props) is deliberately limited. The visual review task has explicit criteria.
- [Post-processing is heavy on weak laptops] → Demand rendering, capped pixel ratio, AO dropped when slow, plain dashboard on any failure.
- [Real company names on a public page] → Original lettering and no copied assets (decision 6). The user has accepted the names; a closer imitation would need a fresh decision.
- [Refunding an order that was already posted] → Allowed on purpose so an admin can make a buyer whole; the admin page warns that the item has shipped.
- [Moving the dashboard body to `/hq` breaks links and tests] → `/dashboard` stays the landing page; tests are updated in the same task group.

## Migration Plan

1. Ship the migration adding the two tables. It is additive.
2. Add `address` to the Lite deployment's allowed scopes once the app is approved.
3. Deploy. With no items on sale the shop shows empty shelves, so the city can go live before the first item is added.
4. Rollback: revert the deploy. The tables can stay; nothing else reads them.

## Open Questions

- Which items go on sale first, and at what prices. This is admin data, not code.
- Whether the tilt-shift blur stays. Decided at the visual review.
