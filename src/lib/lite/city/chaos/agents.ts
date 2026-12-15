// The vehicles in the Fellows Lite city's streets, and the world they drive in, as plain data.
// See openspec/changes/lite-city-chaos/design.md decisions 1 and 2.
import { HEAD, TURN, type Dir, type Roads } from "./roads";

/** Everything that can ever drive here. The helicopter is the only other thing in a chase. */
export type Kind = "civilian" | "cruiser" | "van";
export const KINDS: readonly Kind[] = ["civilian", "cruiser", "van"];
export type Role = "traffic" | "patrol" | "wanted" | "pursuer" | "block" | "leaving";
export type State = "driving" | "pulled" | "spinning" | "wrecked" | "stopped";

export type Vehicle = {
  id: number;
  kind: Kind;
  role: Role;
  state: State;
  color: number;
  /** The lane it is on and how far along. */
  edge: number;
  s: number;
  /** The direction of the lane it came from, for the second half of a turn. */
  prev: Dir | -1;
  /** The lane it will take at the end of this one, once chosen. */
  next: number;
  speed: number;
  cruise: number;
  /** How far it has pulled over toward the kerb. */
  shift: number;
  /** Extra turn on top of its heading, from spinning out or parking across a road. */
  spin: number;
  spinRate: number;
  /** Seconds left of spinning. */
  timer: number;
  /** A wreck sinking away: 0 is whole, 1 is gone. */
  sink: number;
  lights: boolean;
  /** Joined for a chase and drives off afterwards. */
  extra: boolean;
  gone: boolean;
  /** Seconds until it may fire again. */
  cool: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Where it was one step ago, so it can be drawn part-way between two steps. */
  px: number;
  py: number;
  pz: number;
  pyaw: number;
};

export type ChaosEvent =
  | { type: "shot"; x: number; z: number; tx: number; tz: number }
  | { type: "explosion"; x: number; z: number; color: number }
  | { type: "skid"; x: number; y: number; z: number; yaw: number }
  | { type: "spark"; x: number; z: number };

export type Phase = "calm" | "pursuit" | "ending" | "cleanup";
export type Ending = "roadblock" | "tyre" | "boxed" | "escaped";

export type Director = {
  phase: Phase;
  /** Seconds in this phase. */
  t: number;
  calmFor: number;
  heat: 0 | 1 | 2 | 3;
  wanted: number;
  ending: Ending | null;
  /** The node the roadblock is at, and whether it is in place. */
  block: number;
  blocked: boolean;
  /** Seconds a pursuer has been right behind the wanted car. */
  close: number;
  escaping: boolean;
  /** Whether the wanted car has already blown up at the end of a spin. */
  burst: boolean;
  /** Chases finished so far. */
  chases: number;
  /** False while the city is winding down: no new chase starts on its own. */
  allowNew: boolean;
};

export type Helicopter = {
  active: boolean;
  mode: "in" | "follow" | "out";
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Where its searchlight points. */
  tx: number;
  tz: number;
  /** Where it and its searchlight were one step ago. */
  px: number;
  pz: number;
  pyaw: number;
  ptx: number;
  ptz: number;
  /** Where the wanted car has just been: x, z pairs, oldest first. */
  trail: number[];
};

/** A box a helicopter must not hide: a named building's sign, seen from the fixed camera. */
export type Sign = { x: number; z: number; w: number; d: number; y0: number; y1: number };

export type Options = { gunfire: boolean; explosions: boolean; chases: boolean };

export type World = {
  roads: Roads;
  signs: Sign[];
  rand: () => number;
  options: Options;
  vehicles: Vehicle[];
  nextId: number;
  time: number;
  tick: number;
  /** Which vehicle has each intersection to itself, or -1. */
  holder: number[];
  /**
   * How far the camera sees over the ground from the middle of the city: `across` the view is
   * |x - z| and up and down it is |x + z|. The drawing layer keeps this in step with the window.
   */
  sight: { across: number; deep: number };
  /** What happened this step, for the drawing layer to show. It empties the list once it has. */
  events: ChaosEvent[];
  director: Director;
  heli: Helicopter;
};

export function makeVehicle(id: number, kind: Kind, role: Role, edge: number, s: number, dir: Dir, cruise: number, color: number): Vehicle {
  return { id, kind, role, state: "driving", color, edge, s, prev: dir, next: -1, speed: cruise, cruise, shift: 0, spin: 0, spinRate: 0, timer: 0, sink: 0, lights: false, extra: false, gone: false, cool: 0, x: 0, y: 0, z: 0, yaw: 0, px: 0, py: 0, pz: 0, pyaw: 0 };
}

/** Where `turn` leaves its answer. One object, reused, so placing a vehicle allocates nothing. */
const at = { x: 0, z: 0, hx: 0, hz: 0 };

/** Finds the point and heading a fraction `t` of the way round a turn from one lane into another, through the node at (cx, cz). */
function turn(cx: number, cz: number, into: Dir, laneIn: number, out: Dir, laneOut: number, t: number): void {
  const ix = HEAD[into][0];
  const iz = HEAD[into][1];
  const ox = HEAD[out][0];
  const oz = HEAD[out][1];
  // Where the incoming lane meets the node, where the outgoing lane leaves it, and where the two lanes cross.
  const ax = cx - ix * TURN - iz * laneIn;
  const az = cz - iz * TURN + ix * laneIn;
  const bx = cx + ox * TURN - oz * laneOut;
  const bz = cz + oz * TURN + ox * laneOut;
  const uTurn = ix === -ox && iz === -oz;
  const mx = uTurn ? cx : cx - iz * laneIn - oz * laneOut;
  const mz = uTurn ? cz : cz + ix * laneIn + ox * laneOut;
  const k = 1 - t;
  at.x = k * k * ax + 2 * k * t * mx + t * t * bx;
  at.z = k * k * az + 2 * k * t * mz + t * t * bz;
  const hx = 2 * k * (mx - ax) + 2 * t * (bx - mx);
  const hz = 2 * k * (mz - az) + 2 * t * (bz - mz);
  const len = Math.sqrt(hx * hx + hz * hz) || 1;
  at.hx = hx / len;
  at.hz = hz / len;
}

/** Whether the vehicle is part-way round a turn. */
export function turning(roads: Roads, v: Vehicle): boolean {
  const e = roads.edges[v.edge];
  if (v.s < TURN && v.prev !== -1 && v.prev !== e.dir) return true;
  return v.s > e.length - TURN && v.next >= 0 && roads.edges[v.next].dir !== e.dir;
}

/** Works out where the vehicle is and which way it faces from its lane and its distance along it. */
export function pose(roads: Roads, v: Vehicle): void {
  const e = roads.edges[v.edge];
  const from = roads.nodes[e.from];
  const dx = HEAD[e.dir][0];
  const dz = HEAD[e.dir][1];
  at.x = from.x + dx * v.s - dz * e.lane;
  at.z = from.z + dz * v.s + dx * e.lane;
  at.hx = dx;
  at.hz = dz;
  if (v.s < TURN && v.prev !== -1 && v.prev !== e.dir) {
    // Second half of the turn into this lane.
    turn(from.x, from.z, v.prev, laneOf(roads, e.from, v.prev), e.dir, e.lane, (v.s + TURN) / (TURN * 2));
  } else if (v.s > e.length - TURN && v.next >= 0 && roads.edges[v.next].dir !== e.dir) {
    const to = roads.nodes[e.to];
    const n = roads.edges[v.next];
    turn(to.x, to.z, e.dir, e.lane, n.dir, n.lane, (v.s - (e.length - TURN)) / (TURN * 2));
  }
  // Pulled over: toward the kerb, which is on the right.
  v.x = at.x - at.hz * v.shift;
  v.z = at.z + at.hx * v.shift;
  v.y = (e.park && v.s > TURN && v.s < e.length - TURN ? 0.2 : 0) - v.sink * 0.9;
  v.yaw = Math.atan2(-at.hz, at.hx) + v.spin;
}

/** The lane offset of the lane that arrives at `node` heading `dir`. */
function laneOf(roads: Roads, node: number, dir: Dir): number {
  // The lane arriving in direction `dir` is the reverse of the one leaving the other way.
  const back = roads.nodes[node].exits[(dir + 2) % 4];
  return back >= 0 ? roads.edges[back].lane : 0;
}

/** The moving civilian car nearest to (x, z) and within `reach` of it, or null. */
export function nearestCivilian(world: World, x: number, z: number, reach: number): Vehicle | null {
  let best: Vehicle | null = null;
  let bestD = reach;
  for (const v of world.vehicles) {
    if (v.kind !== "civilian" || v.role !== "traffic" || v.state !== "driving") continue;
    const d = Math.hypot(v.x - x, v.z - z);
    if (d > bestD) continue;
    best = v;
    bestD = d;
  }
  return best;
}
