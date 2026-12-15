# Tasks

## 1. Road graph and traffic simulation

- [x] 1.1 Add `src/lib/lite/city/chaos/roads.ts`: build the lane graph from a `City` (nodes out to six roads from the origin on each axis, two one-way edges per segment offset 0.82, outer nodes flagged, park-path edges flagged wanted-only). Verify with unit tests that every inner node has four exits, every edge has a reverse lane, and edge positions match the road centre lines in `layout.ts`.
- [x] 1.2 Add `agents.ts`: a vehicle as kind, edge, distance, speed and state, with a function giving world position and heading from (edge, distance) including curved turns between lanes. Verify with unit tests that positions are continuous across a turn and always lie on a road.
- [x] 1.3 Add `world.ts` with `createWorld(city, rand)` and `step(world, dt)`: civilian traffic spawned from the layout's `moving` cars, gap keeping, yielding at nodes, re-entry at outer nodes, and police cruisers on patrol. Verify with a unit test that runs 10 simulated minutes on several seeds and asserts the vehicle count is constant, no vehicle is ever off the graph, and no two vehicles overlap.

## 2. Director and chases

- [x] 2.1 Add `director.ts` with the calm, pursuit, ending and cleanup states and the timing constants from design decision 3. Verify with unit tests that the first pursuit starts 8 to 15 s in, later calms last 45 to 90 s, and only one pursuit exists at a time.
- [x] 2.2 Implement wanted-car and pursuer route choice, civilians pulling over, and shunting. Verify with unit tests that pursuers close grid distance on a wanted car driving straight, and that civilians within one block stop.
- [x] 2.3 Implement escalation: heat 2 (more cruisers, a van, a roadblock) and heat 3 (helicopter target point). Verify with unit tests that heat rises at 10 s and 25 s, and that the roster over 500 seeded chases only ever contains civilian car, cruiser, van and helicopter.
- [x] 2.4 Implement the four endings and cleanup, the `shot`, `explosion`, `skid` and `spark` events, and the `gunfire` and `explosions` switches. Verify with unit tests that each ending is reached by some seed, no pursuit exceeds 40 s over 500 seeds, cleanup restores the starting vehicle count, and with both switches off no `shot` or `explosion` event is ever emitted.
- [x] 2.5 Add `wanted(world, vehicleId)` for the easter egg: starts a pursuit on that civilian when the director is calm, otherwise does nothing. Verify with unit tests for calm, pursuit, a police vehicle and an unknown id.

## 3. Drawing traffic and police

- [x] 3.1 Add a `Streets` component beside `CityScene.tsx` that owns the world, steps it at 30 a second, draws it smoothly between steps and writes instance matrices for the civilian, cruiser and van pools; remove the car handling from `Ambient` and keep the balloon. Verify in the running app that cars follow lanes and turn at intersections, and that the first live frame still lines up with `/lite/city-poster.webp`.
- [x] 3.2 Add the cruiser and van shapes to the mesher-built geometry and the light-bar pool with its red and blue swap. Verify in the running app that police vehicles read as police at the dashboard's zoom and their bars flash only during a pursuit.
- [x] 3.3 Draw the streets on their own canvas over the city, with the city's solids as depth-only boxes and a shadow map drawn once (design decision 6), so a moving frame never redraws the city. Verify on a real GPU that the streets hold the display's rate with the city at full quality, that `data-calls` for a moving frame is under 20, and by eye that vehicles are hidden behind buildings and do not appear to float.

## 4. Effects and the helicopter

- [ ] 4.1 Add the particle pool (256 cubes, ring buffer, no per-frame allocation) and draw `spark`, `shot` and `explosion` events as sparks, tracers and muzzle flashes, and flash, debris and smoke. Verify in the running app against the review criteria in 7.1, and with the browser's allocation profiler that a 30 s chase allocates no per-frame garbage in `Streets`.
- [x] 4.2 Add the ground-mark pool (192 quads) for skid and scorch marks, fading by narrowing to nothing. Verify in the running app that marks appear under a spinning or park-cutting car and are gone within the cleanup time.
- [x] 4.3 Add the helicopter: body, tail, spinning rotor, flat shadow disc, additive searchlight cone and ground disc, easing toward the director's target point. Verify in the running app that it enters from off-screen at heat 3, tracks the wanted car, leaves during cleanup, and never passes in front of a named building's sign.
- [x] 4.4 Confirm the added draw calls. Verify that `data-calls` during a heat 3 pursuit is no more than 12 above its value in calm traffic.

## 5. When the city runs, rests and holds still

- [x] 5.1 Add `activity.ts` implementing the table in design decision 7, and unit tests covering every row plus the transitions between them.
- [x] 5.2 Replace `AWAKE_MS` and `awakeUntil` in `CityScene.tsx` with the activity state, fed by page-level pointer and key input, `document.hidden`, the tour `highlight` and `entering`; cap drawing at 30 a second; expose `data-chaos` on the canvas. Verify with a Playwright test that `data-frames` advances with no pointer movement and by no more than 66 in any one-second window.
- [x] 5.3 Replace the first-45-frames slow check with the rolling quality ladder (full, plain, still). Verify with a unit test of the ladder function, and with a Playwright test on a browser too slow to keep up (headless software drawing) that the city drops occlusion and then stands still while buildings stay clickable.
- [x] 5.4 Update the end-to-end tests: rewrite whichever test asserts the city goes idle after six seconds to the new rest rule; add tests that a hidden tab stops `data-frames`, that the tour holds `data-chaos` at `held`, that `data-chaos` reaches `pursuit` by itself (within sixty seconds, since a headless browser runs the streets slower than real time), and that clicking the amazon building during a pursuit opens the shop. Verify `npx playwright test e2e/lite-shop.spec.ts e2e/lite-onboarding.spec.ts` passes.
- [x] 5.5 Record the rest rule, the frame cap and the quality ladder where the city is documented (the README's Fellows Lite section) and verify the text matches the constants in code.

## 6. Easter egg

- [x] 6.1 Handle `onPointerMissed` on the canvas: project the pointer to the ground plane, find the nearest moving civilian within 1.3 units, and call `wanted`. Verify with a unit test of the lookup, and a Playwright test that reads a civilian's screen position from a test hook, clicks it and sees `data-chaos` become `running:pursuit`.
- [x] 6.2 Verify in the running app that the pointer stays an arrow over cars, that clicking a police car, a parked car or a car during a pursuit does nothing, and that clicking a named building is unaffected.

## 7. Integration checks

- [ ] 7.1 Visual review in the running app, fixing what fails and repeating: buildings, signs, the balance and hover labels are never covered or altered; effects are small and read clearly at the dashboard's zoom; nothing looks like a tank or military vehicle; no people are drawn; the view never moves except when entering a building; after cleanup the city matches a fresh load.
- [ ] 7.2 Measure frame time for a heat 3 pursuit on a laptop with integrated graphics and record the numbers under "As built" in design.md. Verify the average is under 33 ms at quality level full or no occlusion.
- [x] 7.3 Confirm phones and reduced motion are untouched: verify the existing phone test still shows no city script requested, and that emulating reduced motion shows the plain dashboard.
- [ ] 7.4 Run `npm run lint`, the unit tests and the full Playwright suite, and verify all pass.
- [ ] 7.5 Watch the city for five minutes with the user and settle the pacing constants from design.md's open question; verify the final values are recorded in design.md.
