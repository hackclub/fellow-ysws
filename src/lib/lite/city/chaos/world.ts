// The world the Fellows Lite city's street life runs in: built from the layout, advanced a step at a
// time. Pure. See openspec/changes/lite-city-chaos/design.md decisions 1 and 2.
import { CAR_COLORS, PITCH, type City } from "../layout";
import { makeVehicle, pose, turning, type Options, type Sign, type Vehicle, type World } from "./agents";
import { chooseExit, direct, enter, EXPLOSIONS, GUNFIRE, newDirector, outOfSight, PATROL_SPEED, TRAFFIC_SPEED } from "./director";
import { buildRoads, CLEAR, locate, type Dir } from "./roads";

/** The simulation advances in steps of this many seconds. */
export const STEP = 1 / 30;
/** Fewest civilian cars on the streets, and how many police cars patrol when nothing is happening. */
const MIN_CIVILIANS = 16;
const PATROLS = 2;
/** How close a car follows the one in front, bumper to bumper plus a little. */
const GAP = 2.6;
const ACCEL = 5;
const BRAKE = 11;
const KERB = 0.45;
/** Room kept clear around a named building's sign, and how far above the roof a sign can reach. */
const SIGN_MARGIN = 2.5;
const SIGN_ABOVE = 7;
const SIGN_BELOW = 2.5;

export function createWorld(city: City, rand: () => number, options: Partial<Options> = {}): World {
  const roads = buildRoads(city);
  const signs: Sign[] = [...city.named, city.hero].map((s) => ({ x: s.x, z: s.z, w: s.w + SIGN_MARGIN * 2, d: s.d + SIGN_MARGIN * 2, y0: s.h - SIGN_BELOW, y1: s.h + SIGN_ABOVE }));
  const w: World = {
    roads,
    signs,
    rand,
    options: { gunfire: GUNFIRE, explosions: EXPLOSIONS, chases: true, ...options },
    vehicles: [],
    nextId: 1,
    time: 0,
    tick: 0,
    holder: roads.nodes.map(() => -1),
    sight: { across: 58, deep: 58 },
    events: [],
    director: newDirector({ rand }),
    heli: { active: false, mode: "in", x: 0, y: 0, z: 0, yaw: 0, tx: 0, tz: 0, px: 0, pz: 0, pyaw: 0, ptx: 0, ptz: 0, trail: [] },
  };
  const speed = () => TRAFFIC_SPEED[0] + rand() * (TRAFFIC_SPEED[1] - TRAFFIC_SPEED[0]);
  const room = (edge: number, s: number) => !w.vehicles.some((v) => v.edge === edge && Math.abs(v.s - s) < GAP + 0.4);
  const place = (v: Vehicle) => {
    pose(roads, v);
    w.vehicles.push(v);
    w.nextId += 1;
  };

  // The cars the layout set moving start where the layout (and the still picture of the city) has them.
  for (const car of city.cars) {
    if (!car.moving) continue;
    const dir = (car.alongX ? (car.dir === 1 ? 0 : 2) : car.dir === 1 ? 1 : 3) as Dir;
    const found = locate(roads, car.x, car.z, dir);
    if (!found) continue;
    const length = roads.edges[found.edge].length;
    const s = Math.min(length - CLEAR - 0.1, Math.max(CLEAR + 0.1, found.s));
    if (room(found.edge, s)) place(makeVehicle(w.nextId, "civilian", "traffic", found.edge, s, dir, speed(), car.color));
  }
  // The rest come in from the edge of the city, out of sight.
  for (let tries = 0; w.vehicles.length < MIN_CIVILIANS && tries < 200; tries++) {
    const v = makeVehicle(w.nextId, "civilian", "traffic", 0, 0, 0, speed(), CAR_COLORS[Math.floor(rand() * CAR_COLORS.length)]);
    if (enter(w, v)) place(v);
  }
  // Police on patrol start a couple of blocks out, heading in.
  const fromOrigin = (n: number) => Math.hypot(roads.nodes[n].x, roads.nodes[n].z);
  const beats = roads.edges.filter((e) => !e.park && fromOrigin(e.from) > PITCH * 2.2 && fromOrigin(e.from) < PITCH * 3.4 && fromOrigin(e.to) < fromOrigin(e.from));
  for (let n = 0, tries = 0; n < PATROLS && tries < 200; tries++) {
    const e = beats[Math.floor(rand() * beats.length)];
    const s = e.length / 2;
    if (!room(e.id, s)) continue;
    place(makeVehicle(w.nextId, "cruiser", "patrol", e.id, s, e.dir, PATROL_SPEED, 0xffffff));
    n += 1;
  }
  return w;
}

/** Whether a vehicle may drive into the intersection at the end of its lane: nobody else has it, and there is room to drive out the far side. */
function mayCross(w: World, v: Vehicle, node: number): boolean {
  if (w.holder[node] !== -1 && w.holder[node] !== v.id) return false;
  if (v.next < 0) return true;
  for (const o of w.vehicles) if (o !== v && !o.gone && o.edge === v.next && o.s < CLEAR + GAP + 0.5) return false;
  return true;
}

/** How far ahead the next vehicle that this one must not run into is. */
function gapAhead(w: World, v: Vehicle, chase: boolean): number {
  const length = w.roads.edges[v.edge].length;
  let gap = Infinity;
  for (const o of w.vehicles) {
    if (o === v || o.gone) continue;
    // A chase weaves through traffic; it only keeps clear of its own.
    if (chase && (o.role === "traffic" || o.role === "patrol")) continue;
    if (o.edge === v.edge && o.s > v.s) gap = Math.min(gap, o.s - v.s);
    else if (v.next >= 0 && o.edge === v.next) gap = Math.min(gap, length - v.s + o.s);
  }
  return gap;
}

function drive(w: World, v: Vehicle, dt: number) {
  const { edges, nodes } = w.roads;
  let e = edges[v.edge];
  if (v.gone) return;
  if (v.state === "wrecked" || v.state === "stopped") {
    v.speed = 0;
    return pose(w.roads, v);
  }
  if (v.state === "spinning") {
    v.timer -= dt;
    v.spin += v.spinRate * dt;
    v.spinRate *= 0.95;
    v.speed *= 0.9;
    v.s = Math.min(e.length - CLEAR - 0.05, v.s + v.speed * dt);
    if (w.tick % 2 === 0) w.events.push({ type: "skid", x: v.x, y: v.y, z: v.z, yaw: v.yaw });
    if (v.timer <= 0) {
      v.state = v.role === "traffic" ? "pulled" : "stopped";
      v.speed = 0;
    }
    return pose(w.roads, v);
  }

  const chase = v.role !== "traffic" && v.role !== "patrol";
  const stop = e.length - CLEAR;
  // Ordinary traffic that reaches the edge of the city comes back in somewhere else on the edge.
  if (!chase && nodes[e.to].outer && v.s >= stop - 0.5) {
    if (enter(w, v)) return;
    v.speed = 0;
    return pose(w.roads, v);
  }
  if (v.role === "leaving" && (outOfSight(w, v.x, v.z) || (nodes[e.to].outer && v.s >= stop - 0.5))) {
    v.gone = true;
    return;
  }
  if (v.next < 0 && v.s >= stop - 0.5) v.next = chooseExit(w, v);

  let target = v.cruise;
  // Pulled over: stop at the kerb, unless that would leave it sitting in an intersection.
  const crossing = w.holder[e.from] === v.id || w.holder[e.to] === v.id;
  const parked = v.state === "pulled" && !crossing;
  if (parked) target = 0;
  v.shift += ((parked ? KERB : 0) - v.shift) * Math.min(1, dt * 4);
  if (v.spin) v.spin *= 0.8;

  if (v.role !== "wanted") {
    const gap = gapAhead(w, v, chase);
    if (gap < GAP) target = 0;
    else if (gap < GAP + 2.5) target = Math.min(target, (v.cruise * (gap - GAP)) / 2.5 + 0.2);
  }
  // One vehicle in an intersection at a time: wait at the line while another has it.
  // Never drive into one without room to drive out of it, or it would sit there blocking the cross street.
  if (!chase && v.s < stop && stop - v.s < 1.2 && !mayCross(w, v, e.to)) target = 0;

  v.speed += Math.max(-BRAKE * dt, Math.min(ACCEL * (chase ? 2 : 1) * dt, target - v.speed));
  let s = v.s + v.speed * dt;
  if (!chase && v.s < stop && s >= stop) {
    if (mayCross(w, v, e.to)) w.holder[e.to] = v.id;
    else {
      s = stop - 0.001;
      v.speed = 0;
    }
  }
  if (s >= e.length) {
    if (v.next < 0) v.next = chooseExit(w, v);
    s -= e.length;
    v.prev = e.dir;
    v.edge = v.next;
    v.next = -1;
    e = edges[v.edge];
  }
  v.s = s;
  if (w.holder[e.from] === v.id && v.s >= CLEAR) w.holder[e.from] = -1;
  pose(w.roads, v);
  // A wanted car leaves rubber on every corner and across every park.
  if (v.role === "wanted" && w.tick % 2 === 0 && (e.park || turning(w.roads, v))) w.events.push({ type: "skid", x: v.x, y: v.y, z: v.z, yaw: v.yaw });
}

/** Advances the world by one step. */
export function step(w: World, dt = STEP): void {
  w.time += dt;
  w.tick += 1;
  for (const v of w.vehicles) {
    v.px = v.x;
    v.py = v.y;
    v.pz = v.z;
    v.pyaw = v.yaw;
  }
  const h = w.heli;
  h.px = h.x;
  h.pz = h.z;
  h.pyaw = h.yaw;
  h.ptx = h.tx;
  h.ptz = h.tz;
  direct(w, dt);
  for (const v of w.vehicles) drive(w, v, dt);
  let left = false;
  for (const v of w.vehicles) if (v.gone && v.extra) left = true;
  if (left) {
    for (const v of w.vehicles) if (v.gone && v.extra) for (let n = 0; n < w.holder.length; n++) if (w.holder[n] === v.id) w.holder[n] = -1;
    w.vehicles = w.vehicles.filter((v) => !(v.gone && v.extra));
  }
}
