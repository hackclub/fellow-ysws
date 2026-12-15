# Proposal

## Why

The Fellows Lite city is handsome but nearly still: a few cars slide along straight lines and stop six seconds after the pointer leaves. The city should feel alive and a little unhinged, with police on patrol and car chases breaking out in its streets, as a small toy to watch behind the dashboard. It must stay a backdrop: the dashboard's job of showing the balance and leading to the four buildings does not change.

## What Changes

- Cars in the city drive the road grid properly: they follow lanes, turn at intersections and include police cars on patrol with flashing light bars.
- Chases break out on their own, one at a time, with calm stretches between them. A car becomes wanted, police pursue it, and the chase ends in a crash, an explosion, an arrest or an escape. Which car, where and how it ends are random, so scenes repeat in kind but not in detail.
- A chase that runs long escalates: more police, police vans, a roadblock, then a helicopter with a searchlight. There are no tanks or other military vehicles.
- Chases have small, silent effects: tracer fire and muzzle flashes between cars, explosions with debris and smoke, skid marks and scorch marks that fade. No people are drawn and the view never moves or shakes.
- An easter egg: clicking any moving civilian car makes it wanted and starts a chase. Nothing hints that cars can be clicked.
- The chaos stays in the streets. It never alters a building, never covers the balance or a building's label, and pauses for the onboarding tour and while the view moves into a building.
- The city's "awake for six seconds after the pointer moves" rule is replaced. The city now runs while the participant is around, at a capped frame rate, and comes to rest when the tab is hidden or after a spell with no input.
- The scene's moving parts are drawn cheaply enough that a continuously moving city costs less per frame than the current one does, and a machine that cannot keep up loses effects first and the chaos second, never the dashboard.
- Phones and participants who ask for reduced motion still get the plain dashboard and none of this.

## Capabilities

### New Capabilities
- `lite-city-chaos`: the life in the Fellows Lite city's streets: traffic and police patrols, chases and how they escalate and end, their effects, the click-a-car easter egg, and the limits that keep it unobtrusive and cheap to draw.

### Modified Capabilities

None. `lite-city-dashboard` (introduced by the unarchived `lite-city-shop` change) keeps every requirement as written: the fixed viewpoint, the four buildings, the plain fallback, and "the city SHALL NOT redraw continuously while nothing in it is changing" all still hold. The rules for when the city moves and when it rests are stated in the new capability.

## Impact

- **Code**: `src/components/lite/city/CityScene.tsx` (the `Ambient` part is replaced; canvas pointer handling, shadow set-up and the slow-frame check change). New pure simulation modules beside `src/lib/lite/city/layout.ts`, and new drawing parts beside `CityScene.tsx`. `layout.ts` and `places.ts` are read, not changed.
- **Tests**: new unit tests for the simulation; `e2e/lite-shop.spec.ts` and any test that relies on the city going idle after six seconds are updated to the new rest rule.
- **Dependencies**: none added. No physics engine, no model files, no audio.
- **Data, APIs, auth**: none. Nothing is stored and no server code changes.
- **Not affected**: Fellows Fund pages, the plain dashboard, the tour's content, the shop, HQ.
