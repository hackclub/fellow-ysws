// Decides what the streets are doing: ordinary traffic, or one chase at a time, how it escalates and
// how it ends. Pure. See openspec/changes/lite-city-chaos/design.md decisions 3 and 4.
import { PITCH } from "../layout";
import { makeVehicle, pose, type Ending, type Kind, type Role, type Vehicle, type World } from "./agents";
import { CLEAR, gridDistance, opposite, type Dir, type Edge, type RoadNode } from "./roads";

/** Seconds of ordinary traffic before the first chase, and between later ones. */
export const FIRST_CALM: readonly [number, number] = [8, 15];
export const CALM: readonly [number, number] = [45, 90];
/** Seconds into a pursuit at which more police, a van and a roadblock join, and then the helicopter. */
export const HEAT2_AT = 10;
export const HEAT3_AT = 25;
/** Seconds into a pursuit at which the wanted car makes for the edge of the city. */
export const ESCAPE_AT = 29;
/** A pursuit still running after this many seconds is ended. */
export const PURSUIT_MAX = 40;
/** How long the end of a chase is held before everyone drives off. */
export const ENDING_S = 4;
export const CLEANUP_MAX = 12;
/** Whether chases may show tracer fire and explosions. Either can be turned off without touching anything else. */
export const GUNFIRE = true;
export const EXPLOSIONS = true;

export const TRAFFIC_SPEED: readonly [number, number] = [2.3, 3.3];
export const PATROL_SPEED = 2.6;
const WANTED_SPEED = 6.2;
const ESCAPE_SPEED = 8;
const CRUISER_SPEED = 7.6;
const VAN_SPEED = 5.6;
const LEAVE_SPEED = 8;
/** A pursuer this close for this long has boxed the wanted car in. */
const CATCH_DISTANCE = 4;
const CATCH_S = 2;
/** How near a chase has to be for a civilian to pull over, and how near for it to be knocked aside. */
const PULL_OVER = PITCH;
const SHUNT = 1.25;
const GUN_RANGE = 10;
/** The chance that any one shot ends the chase. */
const TYRE_CHANCE = 0.022;
export const HELI_Y = 17;
const HELI_SPEED = 11;
/** How many simulation steps behind the wanted car the helicopter flies. */
const HELI_LAG = 20;
/** Flying toward the bottom of the view, the helicopter is out of sight once x + z passes this. */
const HELI_GONE = 104;
/** Whether a point on the ground is beyond what the camera shows. */
export const outOfSight = (w: World, x: number, z: number) => Math.abs(x - z) > w.sight.across || Math.abs(x + z) > w.sight.deep;

const between = (w: World, [lo, hi]: readonly [number, number]) => lo + w.rand() * (hi - lo);
const pick = <T>(w: World, list: readonly T[]): T => list[Math.floor(w.rand() * list.length)];
const fromOrigin = (n: RoadNode) => Math.hypot(n.x, n.z);
/** Whether a point is among the tall buildings at the far side of the view, where the streets can't be seen. */
const hiddenSide = (p: { x: number; z: number }) => p.x + p.z < -PITCH * 1.5;
const inChase = (v: Vehicle) => v.role === "wanted" || v.role === "pursuer" || v.role === "block";

export function vehicleById(w: World, id: number): Vehicle | undefined {
  for (const v of w.vehicles) if (v.id === id) return v;
  return undefined;
}
const wantedCar = (w: World) => vehicleById(w, w.director.wanted);

// ---------- routes ----------

/** The lanes a vehicle may take out of the node at the end of its lane. Never back the way it came unless there is no other way. */
function exitsFor(w: World, v: Vehicle): Edge[] {
  const e = w.roads.edges[v.edge];
  const node = w.roads.nodes[e.to];
  const all = node.exits.filter((id) => id >= 0).map((id) => w.roads.edges[id]);
  const open = all.filter((x) => x.dir !== opposite(e.dir) && (!x.park || v.role === "wanted"));
  return open.length ? open : all.filter((x) => !x.park);
}

function weighted(w: World, exits: Edge[], weight: (e: Edge) => number): Edge {
  const weights = exits.map(weight);
  let roll = w.rand() * weights.reduce((a, b) => a + b, 0);
  for (let n = 0; n < exits.length; n++) if ((roll -= weights[n]) <= 0) return exits[n];
  return exits[exits.length - 1];
}

/** The exit that gets nearest to (or, with `sign` -1, furthest from) a target, ties broken at random. */
function best(w: World, exits: Edge[], score: (e: Edge) => number): Edge {
  let min = Infinity;
  let found: Edge[] = [];
  for (const e of exits) {
    const s = score(e);
    if (s < min - 1e-9) [min, found] = [s, [e]];
    else if (Math.abs(s - min) < 1e-9) found.push(e);
  }
  return pick(w, found);
}

/** Which lane a vehicle takes at the end of the one it is on. */
export function chooseExit(w: World, v: Vehicle): number {
  const { nodes, edges } = w.roads;
  const exits = exitsFor(w, v);
  const to = (e: Edge) => nodes[e.to];
  if (v.role === "traffic") return weighted(w, exits, (e) => Math.exp(-fromOrigin(to(e)) / (PITCH * 1.6))).id;
  if (v.role === "patrol") return weighted(w, exits, (e) => (to(e).outer ? 0.02 : 1) * Math.exp(-fromOrigin(to(e)) / (PITCH * 0.9))).id;
  if (v.role === "leaving") return best(w, exits, (e) => -fromOrigin(to(e))).id;
  if (v.role === "block") return best(w, exits, (e) => gridDistance(to(e), nodes[w.director.block])).id;
  const wanted = wantedCar(w);
  if (v.role === "pursuer") {
    if (!wanted) return pick(w, exits).id;
    const target = nodes[edges[wanted.next >= 0 ? wanted.next : wanted.edge].to];
    return best(w, exits, (e) => gridDistance(to(e), target)).id;
  }
  // Wanted: at random, away from whoever is nearest, and not out of the city until it is time to get away.
  if (w.director.escaping) return best(w, exits, (e) => -fromOrigin(to(e))).id;
  const here = nodes[edges[v.edge].to];
  let nearest: Vehicle | null = null;
  for (const p of w.vehicles) if (p.role === "pursuer" && (!nearest || Math.hypot(p.x - v.x, p.z - v.z) < Math.hypot(nearest.x - v.x, nearest.z - v.z))) nearest = p;
  return weighted(w, exits, (e) => {
    const n = to(e);
    let weight = e.park ? 1.6 : 1;
    if (n.outer || fromOrigin(n) > PITCH * 3.4) weight *= 0.05;
    // The far side of the city is all towers, which hide the streets between them: keep the chase where it can be seen.
    if (hiddenSide(n)) weight *= 0.25;
    if (nearest && Math.hypot(n.x - nearest.x, n.z - nearest.z) > Math.hypot(here.x - nearest.x, here.z - nearest.z)) weight *= 3;
    return weight;
  }).id;
}

/** Lanes that lead into the city from its edge. */
const entries = (w: World) => w.roads.edges.filter((e) => !e.park && w.roads.nodes[e.from].outer && !w.roads.nodes[e.to].outer);

const edgeFree = (w: World, edge: number, upTo: number) => !w.vehicles.some((v) => !v.gone && v.edge === edge && v.s < upTo);

/** Puts a vehicle on a free lane coming in from the edge of the city. False when none is free right now. */
export function enter(w: World, v: Vehicle, near?: { x: number; z: number }): boolean {
  let free = entries(w).filter((e) => edgeFree(w, e.id, CLEAR + 5));
  if (!free.length) return false;
  if (near) {
    const d = (e: Edge) => Math.hypot(w.roads.nodes[e.from].x - near.x, w.roads.nodes[e.from].z - near.z);
    free = free.sort((a, b) => d(a) - d(b)).slice(0, 6);
  }
  const e = pick(w, free);
  for (let n = 0; n < w.holder.length; n++) if (w.holder[n] === v.id) w.holder[n] = -1;
  Object.assign(v, { edge: e.id, s: CLEAR + 0.1, prev: e.dir, next: -1, shift: 0, spin: 0, spinRate: 0, sink: 0, state: "driving", speed: v.cruise });
  pose(w.roads, v);
  return true;
}

function join(w: World, kind: Kind, role: Role, near: { x: number; z: number }): Vehicle | null {
  const v = makeVehicle(w.nextId, kind, role, 0, 0, 0 as Dir, kind === "van" ? VAN_SPEED : CRUISER_SPEED, 0xffffff);
  v.extra = true;
  v.lights = true;
  if (!enter(w, v, near)) return null;
  w.nextId += 1;
  w.vehicles.push(v);
  return v;
}

// ---------- the chase ----------

function startPursuit(w: World, car: Vehicle) {
  const d = w.director;
  Object.assign(d, { phase: "pursuit", t: 0, heat: 1, wanted: car.id, ending: null, block: -1, blocked: false, close: 0, escaping: false, burst: false });
  for (let n = 0; n < w.holder.length; n++) if (w.holder[n] === car.id) w.holder[n] = -1;
  Object.assign(car, { role: "wanted", state: "driving", cruise: WANTED_SPEED, shift: 0 });
  for (const v of w.vehicles) {
    if (v.role !== "patrol") continue;
    for (let n = 0; n < w.holder.length; n++) if (w.holder[n] === v.id) w.holder[n] = -1;
    Object.assign(v, { role: "pursuer", cruise: CRUISER_SPEED, lights: true, next: -1 });
  }
}

/**
 * Makes a civilian car the wanted car and starts a chase, if the streets are calm. This is what a
 * click on a car does. Returns whether a chase started.
 */
export function wanted(w: World, id: number): boolean {
  if (!w.options.chases || w.director.phase !== "calm") return false;
  const car = vehicleById(w, id);
  if (!car || car.kind !== "civilian" || car.role !== "traffic" || car.state !== "driving") return false;
  startPursuit(w, car);
  return true;
}

function end(w: World, how: Ending) {
  const d = w.director;
  const car = wantedCar(w);
  Object.assign(d, { phase: "ending", t: 0, ending: how });
  if (!car) return;
  if (how === "roadblock") wreck(w, car);
  else if (how === "tyre") Object.assign(car, { state: "spinning", timer: 1.1, spinRate: (w.rand() < 0.5 ? -1 : 1) * 13 });
  else if (how === "boxed") car.cruise = 0;
  else car.gone = true;
  if (how === "roadblock") {
    for (const v of w.vehicles) if (v.role === "block" && v.state === "stopped") Object.assign(v, { state: "spinning", timer: 0.7, spinRate: (w.rand() - 0.5) * 12 });
  }
}

function wreck(w: World, car: Vehicle) {
  if (w.options.explosions) {
    w.events.push({ type: "explosion", x: car.x, z: car.z, color: car.color });
    car.state = "wrecked";
  } else {
    w.events.push({ type: "spark", x: car.x, z: car.z });
    car.state = "stopped";
  }
  car.speed = 0;
}

function pursue(w: World, dt: number) {
  const d = w.director;
  const { nodes, edges } = w.roads;
  const car = wantedCar(w);
  if (!car) return end(w, "escaped");
  const e = edges[car.edge];

  if (d.heat < 2 && d.t >= HEAT2_AT) {
    d.heat = 2;
    join(w, "cruiser", "pursuer", car);
    join(w, "cruiser", "pursuer", car);
    join(w, "van", "pursuer", car);
    // A roadblock at an intersection a little way off, somewhere the camera can see.
    const here = nodes[e.to];
    const spots = nodes.filter((n) => !n.mid && !n.outer && fromOrigin(n) < PITCH * 2.6 && !hiddenSide(n) && gridDistance(n, here) >= 4 && gridDistance(n, here) <= 10);
    if (spots.length) {
      d.block = pick(w, spots).id;
      join(w, "van", "block", nodes[d.block]);
      join(w, "cruiser", "block", nodes[d.block]);
    }
  }
  if (d.heat < 3 && d.t >= HEAT3_AT) {
    d.heat = 3;
    // It comes in over the low end of the city, from beyond the bottom of the view.
    const from = hidesSign(w, car.x + 48, HELI_Y, car.z + 48) ? [60, 60] : [car.x + 48, car.z + 48];
    Object.assign(w.heli, { active: true, mode: "in", x: from[0], y: HELI_Y, z: from[1], trail: [] });
  }
  if (!d.escaping && d.t >= ESCAPE_AT) {
    d.escaping = true;
    car.cruise = ESCAPE_SPEED;
    car.next = -1;
  }

  // Blockers park across their intersection when they reach it.
  for (const v of w.vehicles) {
    if (v.role !== "block" || v.state !== "driving") continue;
    const ve = edges[v.edge];
    if (ve.to !== d.block) continue;
    const stopAt = d.blocked ? ve.length - CLEAR - 0.6 : ve.length - 0.4;
    if (v.s >= stopAt) {
      Object.assign(v, { state: "stopped", speed: 0, spin: d.blocked ? 0.5 : Math.PI / 2 });
      d.blocked = true;
    }
  }

  if (w.options.gunfire && d.heat >= 2) {
    for (const v of w.vehicles) {
      if (v.role !== "pursuer" || v.state !== "driving") continue;
      v.cool -= dt;
      const dx = car.x - v.x;
      const dz = car.z - v.z;
      if (v.cool > 0 || dx * dx + dz * dz > GUN_RANGE * GUN_RANGE || (Math.abs(dx) > 1.6 && Math.abs(dz) > 1.6)) continue;
      v.cool = 0.35 + w.rand() * 0.5;
      w.events.push({ type: "shot", x: v.x, z: v.z, tx: car.x + (w.rand() - 0.5) * 1.2, tz: car.z + (w.rand() - 0.5) * 1.2 });
      if (w.rand() < TYRE_CHANCE) return end(w, "tyre");
    }
  }

  let near = false;
  for (const v of w.vehicles) if (v.role === "pursuer" && (v.x - car.x) * (v.x - car.x) + (v.z - car.z) * (v.z - car.z) < CATCH_DISTANCE * CATCH_DISTANCE) near = true;
  d.close = near ? d.close + dt : Math.max(0, d.close - dt);

  if (d.blocked && e.to === d.block && car.s >= e.length - CLEAR - 0.6) return end(w, "roadblock");
  if (d.close >= CATCH_S) return end(w, "boxed");
  if (nodes[e.to].outer && car.s >= e.length - CLEAR - 0.5) return end(w, "escaped");
  if (d.t >= PURSUIT_MAX) return end(w, "tyre");
}

function ending(w: World) {
  const d = w.director;
  const car = wantedCar(w);
  if (car && d.ending === "tyre" && car.state === "stopped" && !d.burst) {
    d.burst = true;
    wreck(w, car);
  }
  // Police draw up around whatever is left.
  if (car && !car.gone) for (const v of w.vehicles) if (v.role === "pursuer" && (v.x - car.x) * (v.x - car.x) + (v.z - car.z) * (v.z - car.z) < 25) v.cruise = 0;
  if (d.t < ENDING_S) return;
  standDown(w);
}

/** The chase is over: the police turn their lights off and go, and what is left gets cleared away. */
function standDown(w: World) {
  const d = w.director;
  const car = wantedCar(w);
  Object.assign(d, { phase: "cleanup", t: 0 });
  w.heli.mode = "out";
  for (const v of w.vehicles) {
    if (v.role === "pursuer" || v.role === "block") {
      if (v.extra) Object.assign(v, { role: "leaving", state: "driving", cruise: LEAVE_SPEED, lights: false, next: -1, spin: 0 });
      else Object.assign(v, { role: "patrol", state: "driving", cruise: PATROL_SPEED, lights: false, next: -1, spin: 0 });
    }
  }
  // A car that was only boxed in is let go.
  if (car && d.ending === "boxed") Object.assign(car, { role: "traffic", cruise: between(w, TRAFFIC_SPEED), next: -1 });
}

function cleanup(w: World, dt: number) {
  const d = w.director;
  const car = wantedCar(w);
  if (car && car.role === "wanted") {
    // The wreck sinks away, and a new car takes its place in the traffic from the edge of the city.
    car.sink = car.gone ? 1 : Math.min(1, car.sink + dt / 2.5);
    if (car.sink >= 1) {
      Object.assign(car, { role: "traffic", cruise: between(w, TRAFFIC_SPEED), gone: false });
      if (!enter(w, car)) Object.assign(car, { role: "wanted", gone: true });
    }
  }
  let extras = false;
  for (const v of w.vehicles) if (v.extra) extras = true;
  const settled = (!car || car.role === "traffic") && !w.heli.active && !extras;
  if (!settled && d.t < CLEANUP_MAX) return;
  restore(w);
}

/** Back to ordinary traffic: the extra police are gone and the wanted car is one of the crowd again. */
function restore(w: World) {
  const d = w.director;
  const car = wantedCar(w);
  for (const v of w.vehicles) if (v.extra) v.gone = true;
  if (car && car.role === "wanted") Object.assign(car, { role: "traffic", gone: false, sink: 0, state: "driving", spin: 0, shift: 0 });
  w.heli.active = false;
  Object.assign(d, { phase: "calm", t: 0, calmFor: between(w, CALM), heat: 0, wanted: -1, block: -1, blocked: false, chases: d.chases + 1 });
}

/** Civilians get out of a chase's way, and are knocked aside if they don't manage to. */
function bystanders(w: World) {
  const chasing = w.director.phase === "pursuit" || w.director.phase === "ending";
  for (const v of w.vehicles) {
    if (v.role !== "traffic" || v.state === "spinning") continue;
    let nearest = Infinity;
    if (chasing) {
      for (const c of w.vehicles) {
        if (c.gone || !inChase(c)) continue;
        const d = Math.sqrt((c.x - v.x) * (c.x - v.x) + (c.z - v.z) * (c.z - v.z));
        if (d < nearest) nearest = d;
        if (d < SHUNT && c.speed > 2) {
          v.state = "spinning";
          v.timer = 0.9;
          v.spinRate = (w.rand() < 0.5 ? -1 : 1) * 11;
          v.shift = Math.min(0.8, v.shift + 0.35);
          w.events.push({ type: "spark", x: (c.x + v.x) / 2, z: (c.z + v.z) / 2 });
          break;
        }
      }
      if (v.state === "spinning") continue;
    }
    if (v.state === "driving" && nearest < PULL_OVER) v.state = "pulled";
    else if (v.state === "pulled" && nearest > PULL_OVER * 1.3) v.state = "driving";
  }
}

/** Ends whatever is happening at once and leaves ordinary traffic standing: for a machine too slow to go on drawing it. */
export function settle(w: World) {
  const d = w.director;
  if (d.phase === "pursuit" || d.phase === "ending") standDown(w);
  if (d.phase === "cleanup") restore(w);
  for (const v of w.vehicles) {
    v.lights = false;
    if (!v.gone) pose(w.roads, v);
  }
  w.events.length = 0;
}

/** Whether a helicopter at this point would hide a named building's sign from the fixed camera, which looks along (-1, -1, -1). */
export function hidesSign(w: World, x: number, y: number, z: number): boolean {
  for (const s of w.signs) {
    // The stretch of the line of sight behind the helicopter that lies inside the sign's box.
    const lo = Math.max(0, x - (s.x + s.w / 2), y - s.y1, z - (s.z + s.d / 2));
    const hi = Math.min(y, x - (s.x - s.w / 2), y - s.y0, z - (s.z - s.d / 2));
    if (lo <= hi) return true;
  }
  return false;
}

function fly(w: World, dt: number) {
  const h = w.heli;
  if (!h.active) return;
  const car = wantedCar(w);
  if (car && !car.gone && w.director.phase !== "cleanup") {
    h.trail.push(car.x, car.z);
    if (h.trail.length > HELI_LAG * 2) h.trail.splice(0, 2);
    h.tx = car.x;
    h.tz = car.z;
  }
  let gx = h.trail.length ? h.trail[0] : h.x;
  let gz = h.trail.length ? h.trail[1] : h.z;
  if (h.mode === "out") {
    gx = h.x + 30;
    gz = h.z + 30;
  }
  const dx = gx - h.x;
  const dz = gz - h.z;
  const dist = Math.sqrt(dx * dx + dz * dz);
  if (h.mode === "in" && dist < 2) h.mode = "follow";
  if (dist > 0.01) {
    const move = Math.min(dist, (h.mode === "follow" ? Math.min(HELI_SPEED, dist * 2.5) : HELI_SPEED * 1.4) * dt);
    const mx = (dx / dist) * move;
    const mz = (dz / dist) * move;
    // Never in front of a sign: go straight if that is clear, otherwise slide along an axis or step sideways round it.
    if (!hidesSign(w, h.x + mx, h.y, h.z + mz)) {
      h.x += mx;
      h.z += mz;
    } else if (mx && !hidesSign(w, h.x + mx, h.y, h.z)) h.x += mx;
    else if (mz && !hidesSign(w, h.x, h.y, h.z + mz)) h.z += mz;
    else if (!hidesSign(w, h.x + mz, h.y, h.z - mx)) {
      h.x += mz;
      h.z -= mx;
    } else if (!hidesSign(w, h.x - mz, h.y, h.z + mx)) {
      h.x -= mz;
      h.z += mx;
    }
    let turn = Math.atan2(-dz, dx) - h.yaw;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    if (move > 0.02) h.yaw += turn * Math.min(1, dt * 4);
  }
  if (h.mode === "out" && h.x + h.z > HELI_GONE) h.active = false;
}

/** Advances the scene by `dt` seconds. Called by the world before it moves the vehicles. */
export function direct(w: World, dt: number) {
  const d = w.director;
  d.t += dt;
  if (d.phase === "calm") {
    if (w.options.chases && d.allowNew && d.t >= d.calmFor) {
      const cars = w.vehicles.filter((v) => v.role === "traffic" && v.state === "driving");
      const central = cars.filter((v) => Math.hypot(v.x, v.z) < PITCH * 2.4 && !hiddenSide(v));
      if (cars.length) startPursuit(w, pick(w, central.length ? central : cars));
    }
  } else if (d.phase === "pursuit") pursue(w, dt);
  else if (d.phase === "ending") ending(w);
  else cleanup(w, dt);
  bystanders(w);
  fly(w, dt);
}

export function newDirector(w: Pick<World, "rand">): World["director"] {
  return { phase: "calm", t: 0, calmFor: FIRST_CALM[0] + w.rand() * (FIRST_CALM[1] - FIRST_CALM[0]), heat: 0, wanted: -1, ending: null, block: -1, blocked: false, close: 0, escaping: false, burst: false, chases: 0, allowNew: true };
}
