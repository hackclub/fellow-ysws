# Design

## Context

See proposal.md for motivation. What shapes the approach, as found in the code today:

- **The roads are a perfect lattice.** `src/lib/lite/city/layout.ts` puts blocks at `i * PITCH` (`PITCH` = 13.5) and roads between them at `i * PITCH + PITCH / 2`. Lanes sit 0.82 either side of a road's centre line. The camera shows roughly 61 by 46 world units around the origin, about three blocks in each direction.
- **Cars barely move.** `layout.ts` marks about a third of the cars in the central 5 by 5 blocks as `moving`. `Ambient` in `CityScene.tsx` slides each along one straight line and wraps it round. Parked cars are merged into the scenery mesh.
- **The canvas draws on demand.** `frameloop="demand"`; `Ambient` asks for another frame only while `performance.now() < awakeUntil`, which is six seconds after the last pointer move over the canvas. An idle city draws nothing. The canvas exposes `data-frames` and `data-calls` for tests.
- **A frame is expensive.** About 84 draw calls for colour and about 84 more to re-render a 4096 by 4096 shadow map, then an N8AO pass at medium quality with 4x multisampling. The slow-frame check that drops N8AO only looks at the first 45 frames.
- **Reduced motion and phones never mount the city** (`gate.ts`), so they need nothing from this change.
- **The tour and the enter-building move already exist**: `highlight` is the building the tour points at; `entering` is true from a building click until the page changes.
- `lite-city-shop` and `lite-onboarding`, which define `lite-city-dashboard`, are not archived yet.

## Goals / Non-Goals

**Goals:**

- Street life that is fully simulated in plain data, so its rules can be unit-tested without a browser.
- A running city that costs less per frame than today's, so drawing it thirty times a second is affordable.
- One place that decides whether the city is running, winding down or at rest.

**Non-Goals:**

- Real physics. Collisions are scripted outcomes, not rigid bodies.
- Driving a car yourself, scores, or anything that makes the dashboard a game.
- Sound.
- Pedestrians or any drawn people.
- Damage to buildings, trees or parked cars.
- Changing the city's layout, camera, buildings, or the still poster shown while it loads.
- Tying the chaos to real data (ships, streaks, other participants).

## Decisions

### 1. The street life is a pure simulation beside the layout

New modules under `src/lib/lite/city/chaos/`, with no three.js imports, like `layout.ts`:

| Module | Holds |
|---|---|
| `roads.ts` | The road graph built from a `City`: intersections as nodes, lane-directed edges, which edges leave the visible area |
| `agents.ts` | Vehicles: kind (civilian, cruiser, van), edge, distance along it, speed, state (driving, pulled over, spinning, wrecked) |
| `director.ts` | The scene state machine (decision 3) and chase rules (decision 4) |
| `world.ts` | `createWorld(city, rand)` and `step(world, dt)`: advances everything and appends to a list of events (`shot`, `explosion`, `skid`, `spark`) that the drawing layer consumes and clears |
| `activity.ts` | Whether the city is running, winding down or at rest (decision 7) |

`step` is driven at a fixed 30 steps a second. Randomness comes from an injected generator: `seeded()` from `layout.ts` in tests, seeded from the clock at runtime so visits differ.

*Alternative considered:* a physics engine (Rapier, cannon). Rejected: a large download, non-deterministic tests, and far more than box cars on a grid need.

*Alternative considered:* keeping the logic inside `CityScene.tsx` `useFrame` callbacks. Rejected: the chase rules are the bulk of this change and would be untestable there.

### 2. Vehicles move on a lane graph

Nodes are the intersections within four blocks of the origin (one block beyond what the camera shows, so vehicles arrive and leave off-screen). Each road segment between neighbouring nodes is two one-way edges, offset 0.82 to either side. A vehicle is an edge plus a distance along it. At a node it picks its next edge and follows a quarter-circle arc for turns, so a position and heading can always be computed from (edge, distance) alone.

Ordinary traffic starts from the layout's `moving` cars in the places `layout.ts` gave them, so the first live frame still matches the poster. From then on a car that leaves the outer ring is re-entered at a random outer node, keeping the count constant. Civilians keep a gap to the vehicle ahead and stop at a node another vehicle is crossing; that is all the traffic rule there is.

Wanted cars may also cut through a park block along its two crossing paths (`layout.ts` draws them 0.7 wide through the block centre), which are added to the graph as edges only wanted cars may take. They leave skid marks there.

*As built:* the graph reaches six roads out from the middle on each axis, not four blocks: a wide window shows more of the city than the minimum view, and vehicles have to arrive and leave out of sight in those too. The drawing layer tells the world how much ground the camera shows (`world.sight`) so police that are leaving can be taken away as soon as they are out of the picture. Turns are a smooth curve between the two lanes rather than an exact quarter circle. The traffic rule is one vehicle in an intersection at a time, and none drives in without room to drive out, which is what stops a ring of waiting cars locking up around a block. Ten simulated minutes on three seeds show no overlap, no car off a road and none stuck.

*Alternative considered:* free steering with obstacle avoidance. Rejected: needs collision against every building for no visible gain at this scale.

### 3. A director runs one scene at a time

```
            +--------------------------------------------------+
            v                                                  |
        [ calm ] --> [ pursuit ] ---------> [ ending ] --> [ cleanup ]
       traffic and    heat 1: 2 cruisers     crash, blast,   wrecks, smoke
       patrols        heat 2: +2, van,       arrest or       and marks fade
            ^                 roadblock      escape
            |         heat 3: helicopter
     click a civilian car (calm only)
```

Timings are named constants in `director.ts`, chosen so a chase is an occasional event and not a constant one:

| Constant | Value |
|---|---|
| First calm after the city appears | 8 to 15 s |
| Later calms | 45 to 90 s |
| Heat 2 begins | 10 s into a pursuit |
| Heat 3 begins | 25 s into a pursuit |
| The wanted car makes for the edge of the city | 29 s into a pursuit |
| Pursuit forced to end | 40 s (the spec's limit is 45 s) |
| Cleanup | up to 12 s |

*As built:* over 600 simulated chases the median chase lasts about 21 seconds and roughly one in three lasts long enough to bring the helicopter. They end about half the time with a blown tyre, a fifth boxed in, a fifth getting away, and the rest at the roadblock. Heat 3 was moved from 22 to 25 seconds to keep the helicopter a minority.

### 4. Chase rules are simple and scripted

- **Wanted car**: drives at about twice traffic speed. At each node it picks a random exit, never a U-turn, weighted away from the nearest pursuer and away from edges that leave the graph (until it is time to escape).
- **Pursuers**: enter from outer nodes. At each node they take the exit that most reduces grid distance to the wanted car's next node. Cruisers match the wanted car's speed plus a little; vans are slower.
- **Roadblock** (heat 2): two vehicles stop across a node two or three nodes ahead of the wanted car.
- **Helicopter** (heat 3): flies in from beyond the bottom of the view, where the buildings are low, at a height above every rooftop near the middle, and follows the path the wanted car took a moment ago, so it stays over roads. It is not on the graph and does not fire. Before every move it checks whether it would sit between the fixed camera and a named building's sign; if so it slides along an axis or steps sideways instead. Over 500 simulated chases it never hides a sign.
- **Civilians**: pull to the kerb and stop when a chase vehicle is within one block. One that is in the way is shunted aside with a scripted spin.
- **Gunfire** (heat 2 and up): a pursuer on the same straight within range emits `shot` events at intervals. Shots are cosmetic except that each has a small chance of ending the chase by blowing a tyre.
- **Endings**, chosen by what happens first: hits a roadblock (explosion); tyre blown (spin, then explosion); a pursuer stays within catch distance for two seconds (boxed in, stops, lights keep flashing); pursuit time runs out (the wanted car is steered to the nearest outer node and gets away).
- **Cleanup**: wrecks sink away, pursuers drive off the graph, traffic un-parks.

The vehicle roster is a closed list: civilian car, police cruiser, police van, helicopter. `gunfire` and `explosions` are two boolean constants, so the tone can be turned down later without re-plumbing.

### 5. Everything that moves is drawn from a few instanced pools

| Pool | What | Capacity | Material |
|---|---|---|---|
| Civilian cars | the existing `addCar` shape, coloured per instance (as now) | 16 | standard |
| Cruisers | car shape with black and white baked into vertex colours | 6 | standard |
| Vans | taller box shape, dark livery | 2 | standard |
| Light bars | two small boxes per police vehicle, colour swapped red and blue on a timer | 16 | basic |
| Particles | unit cubes: smoke, fire, debris, sparks, muzzle flashes, tracers (stretched) | 256 | basic |
| Ground marks | flat quads: skid marks, scorch marks | 128 | basic |
| Helicopter | one group: body, tail, rotor, a flat dark disc as its shadow, a searchlight cone and ground disc | 1 | standard, plus one additive |

Rules that keep this cheap:

- No lights are added. Light bars, fire and the searchlight are unlit or additive materials.
- Pools are fixed-size ring buffers. The oldest particle or mark is overwritten; nothing is allocated per frame.
- Fading is done by scaling particles down and by blending a mark's colour toward the asphalt colour, so only the searchlight needs transparency and nothing needs sorting.
- Unused instances are scaled to zero.
- Target: no more than 12 added draw calls. `data-calls` already reports the total.

*As built:* capacities are 32 civilian cars, 8 cruisers, 4 vans, 24 light-bar lamps, 256 particles and 192 ground marks. Marks fade by narrowing to nothing rather than by changing colour (an unlit mark never matches lit asphalt), and a scorch is five long marks crossed like a star, so marks need one pool and one shape. The helicopter is five meshes. A chase at its height adds 11 draw calls to the 6 the pools always cost; the end-to-end test holds a chase to 12 more than calm traffic. Smoke and debris are capped at a height below every named building's sign.

The `Ambient` component is replaced by a `Streets` component (in a new file beside `CityScene.tsx`) that owns the world, steps it and writes instance matrices. The balloon stays as it is.

### 6. The streets are drawn on their own canvas (replaces "the shadow map is drawn once")

**What was first built, and why it was replaced.** The first version drew the streets inside the city's own scene, froze the shadow map to halve the draw calls, and capped drawing at thirty frames a second with a timer. On a real display that stuttered badly: every frame of traffic still redrew the whole city through the ambient-occlusion and tone-mapping passes at full resolution; thirty frames a second with the simulation's steps shown as they were (no smoothing) looks jerky beside a 60 or 120 Hz display; and the slow first frames (shaders compiling) tripped the quality ladder and switched ambient occlusion off within seconds on a fast machine. Measured on an Apple M5 at 1440 by 900, two device pixels per point: frames 33 ms apart with hitches of 80 to 150 ms, 86 to 152 draw calls a frame, quality dropped to `plain`. None of that had been visible in a headless browser, which draws in software at three frames a second.

**What is built now.** Two canvases, one over the other:

- **The city** (`CityScene.tsx`) is as it was before this change: `frameloop="demand"`, drawn only when a hover, the tour or a camera move asks for it. Its shadows, ambient occlusion and tone mapping are paid for only then.
- **The streets** (`Streets.tsx`) are a second, transparent canvas laid exactly over it, taking no pointer events. It holds the instanced pools, the helicopter and the balloon, the same two lights, and one mesh of plain boxes for everything solid in the city (buildings, named buildings and what they carry, tree crowns, parked cars) drawn with colour writes off: into the depth buffer, so a car passing behind a building is hidden by it, and into a 2048 shadow map drawn once, so a car in a building's shadow is shaded. Its renderer uses the same Neutral tone curve as the city's last pass, so colours match.

The streets' camera copies the city's camera before every frame, and the city tells the streets to redraw whenever its camera moves (going into a building, coming back, a resize). Hover labels are put in a layer above both canvases so traffic never draws over one. Clicks all land on the city's canvas; the easter egg's lookup uses the same camera.

A frame of the streets is 7 to 10 draw calls. On the same machine it now runs at a steady 60 frames a second (every frame 16.7 ms apart over 8 seconds of chase) with the city at full quality.

**Smooth motion.** The simulation still steps at a fixed 30 a second. Every vehicle and the helicopter remember where they were one step ago (`px`, `pz`, `pyaw`), and a frame draws them part-way between the two steps, so motion is smooth at any display rate. A vehicle that moved more than 3 units in a step was put somewhere new (entered at the edge of the city) and is not slid there.

**Pacing.** The streets draw on the display's own refresh, at most sixty times a second (`FRAME_MS`): on a 120 Hz display every other refresh is let go by. There is no timer.

Moving things still cast no shadows: cars carry a dark underbody box and the helicopter a flat dark disc.

*Also as built:*

- **Chases keep to the visible side.** The far corner of the view is tall towers that hide the streets between them, so cars there are not picked as the wanted car, the wanted car is steered away from it, and no roadblock is set up there.
- **The helicopter** is white over a navy belly at one and a half times a car's size, with a faint disc for the blur of its blades; its searchlight only comes on once it is over the chase.
- **Allocation.** The pools are typed arrays written in place and the frame code makes no arrays or closures. Warmed up under Node, the simulation allocates under 1 KB a step in calm traffic and about 3 KB a step in a chase (routes chosen at intersections, events). A browser allocation profile of a warmed-up chase is still owed (task 4.1).
- **Measured on one machine only** (Apple M5). Frame time on a laptop with integrated graphics is still owed (task 7.2). A real GPU can be used from Playwright by launching Chromium with `--use-angle=metal --enable-gpu`; the ordinary headless run draws in software, which is what the slow-machine test relies on.

*Alternatives considered:* drawing the city once to a texture and compositing the streets over it inside one canvas (the same saving, but it means taking over the post-processing pipeline); keeping one scene and lowering its resolution while moving (still pays for the whole city every frame, and looks worse).

### 7. One activity state decides whether the city runs

`activity.ts` is a pure function of: tab hidden, time since last input, tour highlight set, entering a building, director state, quality level.

| State | When | Effect |
|---|---|---|
| running | input within the last 60 s | step and draw |
| winding down | no input for 60 s, chase under way | step and draw; director starts nothing new |
| at rest | no input for 60 s and director is calm; or tab hidden; or quality is "still" | no steps, no frames |
| held | tour highlight set, or entering a building | no steps; frames only as the tour or camera move needs them |

"Input" is a pointer move or key press anywhere on the page, not only over the canvas, since the participant may be reading the balance. This replaces `AWAKE_MS` and `awakeUntil`.

Both canvases are on `frameloop="demand"`. While the state is running or winding down, the streets' canvas asks for its own next frame after each one it draws (decision 6); the city's canvas is not asked for anything. Hover, the tour and the camera move keep invalidating the city as they do today.

The canvas gets `data-chaos` with the activity state and director state (for example `running:pursuit`), which is how end-to-end tests observe it.

### 8. A quality ladder replaces the first-second check

A rolling average of frame time over the last 60 drawn frames:

1. **full**: N8AO on.
2. **plain** (no occlusion): average above 45 ms. Uses the existing `setOcclusion(false)`.
3. **still**: average still above 45 ms over the next 60 frames without occlusion. The world stops stepping, effects are cleared and the city stands still, exactly as an at-rest city does.

The ladder only goes down within a visit.

*As built:* the ladder measures the streets' frames, over windows of 90, and ignores the first three seconds, when shaders are compiling and any machine is slow. The threshold is 45 ms (a frame at the cap is 17 ms). `plain` drops the city's occlusion pass and draws the streets at one pixel per point; `still` ends any chase at once (`settle()` in `director.ts`) and leaves ordinary traffic standing. The canvas carries `data-quality` once a level has been dropped.

### 9. The easter egg uses one ground-plane lookup, not per-car hit testing

Cars get no pointer handlers, so hovering costs nothing and the cursor never changes. The canvas's `onPointerMissed` (a click that hit no named building) projects the pointer onto the ground plane and asks the world for the nearest moving civilian within 1.3 units. If there is one and the director is calm, it becomes the wanted car.

*As built:* `window.__cityChaos` exists while the city is mounted, for end-to-end tests only: `cars()` and `scene()` report where vehicles are on screen, and `pin()` stops the quality ladder, without which a headless browser's software-drawn frames would stand the city still before a test could watch a chase.

A car hidden behind a scenery building can be clicked through it. Accepted: it is a hidden toy, and avoiding it would need hit testing against all scenery.

### 10. Testing

- **Unit (vitest)**: road graph shape; vehicles stay on edges and never leave the graph except at outer nodes; director timings and that one chase runs at a time; every ending is reachable and cleanup returns the world to its starting vehicle count; a pursuit never exceeds its limit over many seeds; the roster never contains anything outside the closed list; the activity table; the quality ladder.
- **End to end (Playwright)**: `data-frames` advances without pointer movement; `data-chaos` reaches `pursuit` within thirty seconds; clicking a building during a pursuit still opens its page; the tour holds the streets still; a hidden tab and a rested city stop advancing `data-frames`; `data-calls` stays under a stated budget.
- **Manual**: a visual review against the criteria in tasks.md, and a frame-time measurement on a laptop with integrated graphics.

## Risks / Trade-offs

- [A continuously moving city drains laptops with weak graphics] → The city itself is not redrawn (decision 6), the streets are a few draw calls, 60 a second cap, rest after 60 s without input, and the quality ladder that ends in a still city.
- [The chaos distracts from the dashboard] → One chase at a time with 45 to 90 s of calm between, silent, no camera movement, held during the tour. Pacing is constants in one file.
- [Gunfire and explosions sit badly with some audiences of a teen program] → The user chose them deliberately. Two constants turn them off, and no people are drawn.
- [The existing end-to-end test that expects an idle city after six seconds fails] → It is rewritten against the new rest rule in the same task group that changes the rule.
- [Vehicles that cast no shadow look like they float] → Underbody boxes and N8AO ground them; checked in the visual review, with dynamic shadows for the car pools only as the fallback.
- [Scripted crashes look stiff next to the physics in the reference] → Spin-outs, debris cubes and smoke carry it at this size; reviewed by eye.
- [`lite-city-dashboard` is defined only in unarchived changes] → This change adds its own capability and modifies none, so it can be archived in any order.

## Open Questions

- Final pacing numbers (calm length, chase length, how often the helicopter appears). The values in decision 3 are defaults the user has not yet confirmed; they are constants and can be tuned after seeing it run.
