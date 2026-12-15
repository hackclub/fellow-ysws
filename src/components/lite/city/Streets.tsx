"use client";

import { Canvas, useFrame, useThree, type RootState } from "@react-three/fiber";
import { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, type Ref, type RefObject } from "react";
import {
  AdditiveBlending,
  BufferGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  NeutralToneMapping,
  Float32BufferAttribute,
  type Camera,
  type Group,
  type InstancedMesh,
  type Mesh,
  Object3D,
  type OrthographicCamera,
  Quaternion,
  Vector3,
} from "three";
import { activity, FRAME_MS, measure, moves, newLadder, type ActivityInput, type Quality } from "@/lib/lite/city/chaos/activity";
import { KINDS, nearestCivilian, type ChaosEvent, type Kind, type World } from "@/lib/lite/city/chaos/agents";
import { settle, wanted } from "@/lib/lite/city/chaos/director";
import { createWorld, step, STEP } from "@/lib/lite/city/chaos/world";
import { PITCH, seeded, type City } from "@/lib/lite/city/layout";
import { Mesher } from "./mesher";

// The life in the city's streets: traffic, police and chases, drawn from the simulation in
// src/lib/lite/city/chaos.
//
// It is drawn on a canvas of its own, laid over the city's. The city is expensive to draw (shadows,
// ambient occlusion, a post-processing pass) and almost never changes, so it goes on drawing only
// when something about it does. What moves is cheap: a handful of instanced pools, with the
// buildings drawn into the depth buffer alone so that they hide what passes behind them. That
// layer can then be drawn at the display's own rate without the city being drawn again.
// See openspec/changes/lite-city-chaos/design.md decisions 5 to 9.

/** What the page can ask of the streets. */
export type StreetsControl = {
  /** A click that hit no building: makes the civilian car under it wanted. */
  pick: (clientX: number, clientY: number) => void;
  /** The city's camera has moved: draw the streets again from where it is now. */
  redraw: () => void;
};

/** The city's own canvas and camera, which the streets are laid over and follow. */
export type Base = { canvas: HTMLCanvasElement; camera: OrthographicCamera };

const CIVILIANS = 32;
const CRUISERS = 8;
const VANS = 4;
const BARS = (CRUISERS + VANS) * 2;
const PARTICLES = 256;
const MARKS = 192;
/** How near a click has to land to a car to count as on it. */
const PICK_REACH = 1.3;
/** A vehicle that moved further than this in one step was put somewhere new, not driven there. */
const JUMP = 3;
/** Frames in the first seconds are slow on any machine (shaders compiling) and say nothing about it. */
const WARM_UP_S = 3;
/** The searchlight only reaches a car this near (over the ground) to the helicopter. */
const BEAM_REACH = 12;
/** Nothing in the air rises above this, so smoke never drifts in front of a building's sign. */
const CEILING = 5;
const GRAVITY = 14;
const RED = 0xff3030;
const BLUE = 0x2f6bff;
const WRECK = 0x1b1c1e;

const SMOKE = 0;
const FIRE = 1;
const DEBRIS = 2;
const SPARK = 3;
const FLASH = 4;
const TRACER = 5;

function carGeometry() {
  const m = new Mesher();
  m.box(0, 0.02, 0, 1.9 * 0.92, 0.16, 0.92 * 0.92, 0x23272b);
  m.box(0, 0.16, 0, 1.9, 0.36, 0.92, 0xffffff);
  m.box(0, 0.52, 0, 1.0, 0.3, 0.84, 0x2c3a47, 0xebebeb);
  return m.geometry();
}

/** A police car: black at both ends, white doors. */
function cruiserGeometry() {
  const m = new Mesher();
  m.box(0, 0.02, 0, 1.9 * 0.92, 0.16, 0.92 * 0.92, 0x23272b);
  m.box(-0.63, 0.16, 0, 0.64, 0.36, 0.92, 0x1d2126);
  m.box(0, 0.16, 0, 0.62, 0.36, 0.93, 0xf4f4f0);
  m.box(0.63, 0.16, 0, 0.64, 0.36, 0.92, 0x1d2126);
  m.box(0, 0.52, 0, 1.0, 0.3, 0.84, 0x2c3a47, 0xf4f4f0);
  return m.geometry();
}

/** A police van: a tall dark box with a white stripe. */
function vanGeometry() {
  const m = new Mesher();
  m.box(0, 0.02, 0, 2.2, 0.18, 0.92, 0x23272b);
  m.box(-0.22, 0.2, 0, 1.85, 0.95, 1.0, 0x24304f, 0x1c2640);
  m.box(-0.22, 0.56, 0, 1.87, 0.16, 1.02, 0xf4f4f0);
  m.box(0.93, 0.2, 0, 0.46, 0.58, 0.96, 0x24304f);
  m.box(0.9, 0.78, 0, 0.36, 0.3, 0.9, 0x2c3a47, 0x24304f);
  return m.geometry();
}

function boxGeometry(w: number, h: number, d: number) {
  const m = new Mesher();
  m.box(0, -h / 2, 0, w, h, d, 0xffffff);
  // The Mesher leaves boxes open underneath; a particle tumbling in the air needs its bottom too.
  m.quad([-w / 2, -h / 2, -d / 2], [w / 2, -h / 2, -d / 2], [w / 2, -h / 2, d / 2], [-w / 2, -h / 2, d / 2], [0, -1, 0], 0xffffff);
  return m.geometry();
}

/** Two tyre tracks, a unit long, lying on the ground along x. */
function tracksGeometry() {
  const g = new BufferGeometry();
  const positions: number[] = [];
  for (const z of [-0.3, 0.3]) {
    const [a, b] = [z - 0.07, z + 0.07];
    positions.push(-0.5, 0, b, 0.5, 0, b, 0.5, 0, a, -0.5, 0, b, 0.5, 0, a, -0.5, 0, a);
  }
  g.setAttribute("position", new Float32BufferAttribute(positions, 3));
  g.computeVertexNormals();
  return g;
}

function helicopterGeometry() {
  const m = new Mesher();
  // A police helicopter: white cabin on a navy belly, glass nose, tail boom with a white fin, two skids.
  m.box(0.1, -0.42, 0, 1.8, 0.3, 0.9, 0x1f2a44);
  m.box(0.1, -0.12, 0, 1.8, 0.55, 0.9, 0xf4f4f0, 0xe6e6e2);
  m.box(0.82, -0.2, 0, 0.5, 0.45, 0.74, 0x7fb2d6);
  m.box(-1.55, 0.02, 0, 1.6, 0.2, 0.2, 0x1f2a44);
  m.box(-2.3, 0.02, 0, 0.2, 0.75, 0.08, 0xf4f4f0);
  m.box(0, 0.43, 0, 0.18, 0.18, 0.18, 0x23272b);
  for (const z of [-0.45, 0.45]) m.box(0.1, -0.68, z, 1.6, 0.07, 0.09, 0x23272b);
  return m.geometry();
}

/** The meshes the streets are drawn into. */
type Parts = { cars: InstancedMesh; cruisers: InstancedMesh; vans: InstancedMesh; bars: InstancedMesh; bits: InstancedMesh; marks: InstancedMesh; heli: Group; rotor: Mesh; shadow: Mesh; beam: Mesh; pool: Mesh; balloon: Group };

const jitter = (by: number) => (Math.random() - 0.5) * by;
const CAPS: Record<Kind, number> = { civilian: CIVILIANS, cruiser: CRUISERS, van: VANS };

/**
 * Runs the simulation and writes it into the meshes, frame by frame. Kept out of React: it is all
 * mutation of buffers that are allocated once here and reused, so a running city makes no garbage
 * of its own.
 */
class Rig {
  readonly world: World;
  private dummy = new Object3D();
  private color = new Color();
  private from = new Vector3();
  private dir = new Vector3();
  private down = new Vector3(0, -1, 0);
  private turn = new Quaternion();
  private air = {
    x: new Float32Array(PARTICLES),
    y: new Float32Array(PARTICLES),
    z: new Float32Array(PARTICLES),
    vx: new Float32Array(PARTICLES),
    vy: new Float32Array(PARTICLES),
    vz: new Float32Array(PARTICLES),
    life: new Float32Array(PARTICLES),
    span: new Float32Array(PARTICLES),
    size: new Float32Array(PARTICLES),
    yaw: new Float32Array(PARTICLES),
    color: new Uint32Array(PARTICLES),
    kind: new Uint8Array(PARTICLES),
    next: 0,
  };
  private ground = {
    x: new Float32Array(MARKS),
    y: new Float32Array(MARKS),
    z: new Float32Array(MARKS),
    yaw: new Float32Array(MARKS),
    length: new Float32Array(MARKS),
    life: new Float32Array(MARKS),
    span: new Float32Array(MARKS),
    next: 0,
  };
  private ladder = newLadder();
  private counts = { civilian: 0, cruiser: 0, van: 0 };
  private pools: Record<Kind, InstancedMesh>;
  private state: ActivityInput = { hidden: false, idleMs: 0, touring: false, entering: false, chasing: false, still: false };
  private last = 0;
  private owed = 0;
  /** How far between the last two steps the streets were last drawn. */
  private between = 1;
  private frames = 0;
  private seconds = 0;
  private resting = false;
  private lastInput = performance.now();
  private act = "";
  private phase = "";
  /** Set by end-to-end tests, whose software-drawn frames would otherwise stand the city still. */
  pinned = false;

  constructor(
    city: City,
    private parts: Parts,
    private base: Base,
    /** Asks for one more frame of the streets' own canvas, and of nothing else. */
    private wake: () => void,
  ) {
    // Seeded from the clock, so no two visits see the same chases.
    this.world = createWorld(city, seeded((Date.now() ^ (performance.now() * 1000)) >>> 0));
    this.pools = { civilian: parts.cars, cruiser: parts.cruisers, van: parts.vans };
    // Nothing is in the pools until the first frame fills them.
    for (const mesh of [parts.cars, parts.cruisers, parts.vans, parts.bars, parts.bits, parts.marks]) mesh.count = 0;
  }

  /** The participant moved the pointer or pressed a key. */
  input() {
    this.lastInput = performance.now();
    if (this.resting) this.wake();
  }

  /** How much ground the camera shows, so police can leave the picture before they are taken away. */
  sight(width: number, height: number, zoom: number) {
    this.world.sight.across = (width / zoom / 2) * Math.SQRT2 + 4;
    this.world.sight.deep = (height / zoom / 2) * 2.45 + 14;
  }

  /** Makes the moving civilian car under a click wanted, if there is one. */
  pick(camera: Camera, rect: DOMRect, clientX: number, clientY: number) {
    // Where the click's line of sight meets the height of a car's roof.
    this.from.set(((clientX - rect.left) / rect.width) * 2 - 1, 1 - ((clientY - rect.top) / rect.height) * 2, -1).unproject(camera);
    camera.getWorldDirection(this.dir);
    const t = (0.4 - this.from.y) / this.dir.y;
    const car = nearestCivilian(this.world, this.from.x + this.dir.x * t, this.from.z + this.dir.z * t, PICK_REACH);
    if (car && wanted(this.world, car.id)) this.wake();
  }

  /** Where each moving civilian car is on screen. For end-to-end tests. */
  cars(camera: Camera, rect: DOMRect) {
    return this.world.vehicles
      .filter((v) => v.role === "traffic" && v.state === "driving")
      .map((v) => {
        const p = new Vector3(v.x, 0.4, v.z).project(camera);
        return { id: v.id, x: rect.left + ((p.x + 1) / 2) * rect.width, y: rect.top + ((1 - p.y) / 2) * rect.height };
      });
  }

  /** What the chase is doing and where on screen: the wanted car, the police, the helicopter. For end-to-end tests. */
  scene(camera: Camera, rect: DOMRect) {
    const w = this.world;
    const at = (x: number, y: number, z: number) => {
      const p = new Vector3(x, y, z).project(camera);
      return { x: rect.left + ((p.x + 1) / 2) * rect.width, y: rect.top + ((1 - p.y) / 2) * rect.height };
    };
    return {
      phase: w.director.phase,
      heat: w.director.heat,
      ending: w.director.ending,
      helicopter: w.heli.active ? at(w.heli.x, w.heli.y, w.heli.z) : null,
      chase: w.vehicles.filter((v) => v.role !== "traffic" && v.role !== "patrol" && !v.gone).map((v) => ({ kind: v.kind, role: v.role, state: v.state, ...at(v.x, 0.4, v.z) })),
    };
  }

  private spawn(kind: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, span: number, size: number, color: number, yaw = 0) {
    const air = this.air;
    const n = air.next;
    air.next = (n + 1) % PARTICLES;
    air.kind[n] = kind;
    air.x[n] = x;
    air.y[n] = y;
    air.z[n] = z;
    air.vx[n] = vx;
    air.vy[n] = vy;
    air.vz[n] = vz;
    air.life[n] = span;
    air.span[n] = span;
    air.size[n] = size;
    air.color[n] = color;
    air.yaw[n] = yaw;
  }

  private mark(x: number, y: number, z: number, yaw: number, length: number, span: number) {
    const ground = this.ground;
    const n = ground.next;
    ground.next = (n + 1) % MARKS;
    ground.x[n] = x;
    ground.y[n] = y;
    ground.z[n] = z;
    ground.yaw[n] = yaw;
    ground.length[n] = length;
    ground.life[n] = span;
    ground.span[n] = span;
  }

  private show(e: ChaosEvent) {
    if (e.type === "skid") return this.mark(e.x, e.y + 0.022, e.z, e.yaw, 0.95, 5);
    if (e.type === "spark") {
      for (let n = 0; n < 7; n++) this.spawn(SPARK, e.x, 0.5, e.z, jitter(7), 2 + Math.random() * 3, jitter(7), 0.35, 0.11, 0xffd45a);
      return;
    }
    if (e.type === "shot") {
      const dx = e.tx - e.x;
      const dz = e.tz - e.z;
      const dist = Math.sqrt(dx * dx + dz * dz) || 1;
      const speed = 55;
      this.spawn(FLASH, e.x + (dx / dist) * 1.1, 0.62, e.z + (dz / dist) * 1.1, 0, 0, 0, 0.07, 0.34, 0xfff0a8);
      this.spawn(TRACER, e.x + (dx / dist) * 1.4, 0.62, e.z + (dz / dist) * 1.4, (dx / dist) * speed, 0, (dz / dist) * speed, Math.max(0.04, (dist - 1.4) / speed), 0.9, 0xffe9a0, Math.atan2(-dz, dx));
      this.spawn(SPARK, e.tx, 0.4, e.tz, jitter(4), 1.5 + Math.random() * 2, jitter(4), 0.25, 0.09, 0xffd45a);
      return;
    }
    // An explosion: a flash, a burst of fire, bits of car thrown out, smoke, and a scorch on the road.
    this.spawn(FLASH, e.x, 0.9, e.z, 0, 0, 0, 0.13, 2.7, 0xfff3c4);
    for (let n = 0; n < 14; n++)
      this.spawn(FIRE, e.x + jitter(0.8), 0.4 + Math.random() * 0.5, e.z + jitter(0.8), jitter(4.5), 1.5 + Math.random() * 4, jitter(4.5), 0.45 + Math.random() * 0.4, 0.5 + Math.random() * 0.45, n % 3 ? 0xff8a1f : 0xffd23a);
    for (let n = 0; n < 12; n++) this.spawn(DEBRIS, e.x, 0.6, e.z, jitter(9), 3.5 + Math.random() * 5, jitter(9), 1.5 + Math.random() * 0.8, 0.14 + Math.random() * 0.16, n % 3 ? 0x2a2c2f : e.color, Math.random() * 6);
    for (let n = 0; n < 9; n++)
      this.spawn(SMOKE, e.x + jitter(1), 0.8 + Math.random(), e.z + jitter(1), jitter(0.7), 1.1 + Math.random() * 0.9, jitter(0.7), 1.6 + Math.random() * 1.2, 0.55 + Math.random() * 0.5, n % 2 ? 0x3a3c40 : 0x55585d);
    for (let n = 0; n < 5; n++) this.mark(e.x, 0.024, e.z, (n * Math.PI) / 5, 2.1, 10);
  }

  /** Places every vehicle, and the police light bars, in the instanced pools. */
  private drawVehicles(k: number) {
    const { dummy, color, parts, world: w, counts, pools } = this;
    counts.civilian = counts.cruiser = counts.van = 0;
    let lit = 0;
    const flash = Math.floor(w.time * 7) % 2;
    for (const v of w.vehicles) {
      if (v.gone || counts[v.kind] >= CAPS[v.kind]) continue;
      const n = counts[v.kind]++;
      const mesh = pools[v.kind];
      const whole = 1 - v.sink;
      // Part-way between where it was a step ago and where it is, unless it was put somewhere new.
      const t = Math.abs(v.x - v.px) + Math.abs(v.z - v.pz) > JUMP ? 1 : k;
      const x = v.px + (v.x - v.px) * t;
      const y = v.py + (v.y - v.py) * t;
      const z = v.pz + (v.z - v.pz) * t;
      const yaw = v.pyaw + shortest(v.yaw - v.pyaw) * t;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(whole, whole, whole);
      dummy.updateMatrix();
      mesh.setMatrixAt(n, dummy.matrix);
      mesh.setColorAt(n, color.set(v.state === "wrecked" ? WRECK : v.color));
      if (v.kind === "civilian") continue;
      // Two lamps side by side on the roof; lit ones swap red and blue.
      const top = v.kind === "van" ? 1.21 : 0.88;
      const ahead = v.kind === "van" ? 0.35 : 0;
      for (let side = -1; side <= 1; side += 2) {
        dummy.position.set(x + Math.cos(yaw) * ahead + Math.sin(yaw) * 0.21 * side, y + top * whole, z - Math.sin(yaw) * ahead + Math.cos(yaw) * 0.21 * side);
        dummy.updateMatrix();
        parts.bars.setMatrixAt(lit, dummy.matrix);
        const red = side === -1;
        const on = v.lights && (flash === 0) === red;
        parts.bars.setColorAt(lit, color.set(red ? RED : BLUE).multiplyScalar(on ? 1 : v.lights ? 0.22 : 0.4));
        lit += 1;
      }
    }
    for (const kind of KINDS) {
      pools[kind].count = counts[kind];
      pools[kind].instanceMatrix.needsUpdate = true;
      if (pools[kind].instanceColor) pools[kind].instanceColor!.needsUpdate = true;
    }
    parts.bars.count = lit;
    parts.bars.instanceMatrix.needsUpdate = true;
    if (parts.bars.instanceColor) parts.bars.instanceColor.needsUpdate = true;
  }

  /** Moves the particles on by `dt` seconds and writes the live ones to the pool. */
  private drawAir(dt: number) {
    const { dummy, color, air } = this;
    const mesh = this.parts.bits;
    let live = 0;
    for (let n = 0; n < PARTICLES; n++) {
      if (air.life[n] <= 0) continue;
      air.life[n] -= dt;
      if (air.life[n] <= 0) continue;
      const kind = air.kind[n];
      const age = 1 - air.life[n] / air.span[n];
      if (kind === DEBRIS || kind === SPARK) {
        air.vy[n] -= GRAVITY * dt;
        if (air.y[n] <= 0.12 && air.vy[n] < 0) {
          air.vy[n] *= -0.3;
          air.vx[n] *= 0.55;
          air.vz[n] *= 0.55;
        }
      } else if (kind === SMOKE || kind === FIRE) {
        air.vx[n] *= 0.97;
        air.vz[n] *= 0.97;
      }
      air.x[n] += air.vx[n] * dt;
      air.y[n] = Math.min(CEILING, Math.max(0.1, air.y[n] + air.vy[n] * dt));
      air.z[n] += air.vz[n] * dt;
      let scale = air.size[n];
      if (kind === SMOKE) scale *= (0.6 + age * 1.5) * Math.min(1, (1 - age) * 2.6);
      else if (kind === FIRE) scale *= 1 - age;
      else if (kind === DEBRIS) scale *= Math.min(1, (1 - age) * 3.5);
      else if (kind === FLASH) scale *= 0.6 + age * 0.8;
      dummy.position.set(air.x[n], air.y[n], air.z[n]);
      if (kind === TRACER) {
        dummy.rotation.set(0, air.yaw[n], 0);
        dummy.scale.set(air.size[n], 0.05, 0.05);
      } else {
        dummy.rotation.set(kind === DEBRIS ? air.yaw[n] + age * 9 : 0, air.yaw[n] + (kind === DEBRIS ? age * 7 : 0), 0);
        dummy.scale.set(scale, scale, scale);
      }
      dummy.updateMatrix();
      mesh.setMatrixAt(live, dummy.matrix);
      mesh.setColorAt(live, color.set(air.color[n]));
      live += 1;
    }
    mesh.count = live;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  /** Fades the marks on the road by narrowing them, and writes the live ones to the pool. */
  private drawGround(dt: number) {
    const { dummy, ground } = this;
    const mesh = this.parts.marks;
    let live = 0;
    for (let n = 0; n < MARKS; n++) {
      if (ground.life[n] <= 0) continue;
      ground.life[n] -= dt;
      if (ground.life[n] <= 0) continue;
      dummy.position.set(ground.x[n], ground.y[n], ground.z[n]);
      dummy.rotation.set(0, ground.yaw[n], 0);
      dummy.scale.set(ground.length[n], 1, Math.min(1, (ground.life[n] / ground.span[n]) * 3));
      dummy.updateMatrix();
      mesh.setMatrixAt(live++, dummy.matrix);
    }
    mesh.count = live;
    mesh.instanceMatrix.needsUpdate = true;
  }

  private drawHelicopter(dt: number, k: number) {
    const { parts, world: w, from, dir } = this;
    const h = w.heli;
    parts.heli.visible = parts.shadow.visible = h.active;
    // The searchlight comes on once the helicopter is over the chase, not while it is still flying in from the edge.
    const searching = h.active && h.mode === "follow" && (w.director.phase === "pursuit" || w.director.phase === "ending") && Math.hypot(h.tx - h.x, h.tz - h.z) < BEAM_REACH;
    parts.beam.visible = parts.pool.visible = searching;
    if (!h.active) return;
    const t = Math.abs(h.x - h.px) + Math.abs(h.z - h.pz) > JUMP ? 1 : k;
    const x = h.px + (h.x - h.px) * t;
    const z = h.pz + (h.z - h.pz) * t;
    parts.heli.position.set(x, h.y, z);
    parts.heli.rotation.y = h.pyaw + shortest(h.yaw - h.pyaw) * t;
    parts.rotor.rotation.y += dt * 26;
    parts.shadow.position.set(x, 0.05, z);
    if (!searching) return;
    const tx = h.ptx + (h.tx - h.ptx) * t;
    const tz = h.ptz + (h.tz - h.ptz) * t;
    from.set(x, h.y - 0.9, z);
    dir.set(tx - from.x, 0.06 - from.y, tz - from.z);
    const reach = dir.length();
    parts.beam.position.copy(from);
    parts.beam.quaternion.copy(this.turn.setFromUnitVectors(this.down, dir.divideScalar(reach)));
    parts.beam.scale.set(1, reach, 1);
    parts.pool.position.set(tx, 0.06, tz);
  }

  /** Puts this canvas's camera where the city's is. Says whether it had moved. */
  private follow(camera: OrthographicCamera) {
    const from = this.base.camera;
    if (camera.zoom === from.zoom && camera.position.equals(from.position) && camera.quaternion.equals(from.quaternion)) return false;
    camera.position.copy(from.position);
    camera.quaternion.copy(from.quaternion);
    camera.zoom = from.zoom;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    return true;
  }

  /**
   * Called for every frame this canvas is asked for. Steps the world if it is time to, draws the
   * streets, and asks for the next frame if there should be one. Nothing here draws the city.
   */
  frame(state: RootState, touring: boolean, entering: boolean, onQuality: (quality: Quality) => void) {
    const w = this.world;
    const canvas = this.base.canvas;
    const camera = state.camera as OrthographicCamera;
    const moved = this.follow(camera);
    if (moved && !entering) this.sight(state.size.width, state.size.height, camera.zoom || 1);

    const now = performance.now();
    const input = this.state;
    input.hidden = document.hidden;
    input.idleMs = now - this.lastInput;
    input.touring = touring;
    input.entering = entering;
    input.chasing = w.director.phase !== "calm";
    input.still = this.ladder.level === "still";
    let act = activity(input);
    let dt = 0;
    if (moves(act)) {
      const elapsed = this.last ? now - this.last : STEP * 1000;
      // A display faster than sixty a second: let this refresh go by without drawing.
      if (this.last && elapsed < FRAME_MS - 4) return this.wake();
      if (this.last && this.seconds > WARM_UP_S && !this.pinned) {
        const before = this.ladder.level;
        const level = measure(this.ladder, elapsed);
        if (level !== before) {
          canvas.dataset.quality = level;
          onQuality(level);
          if (level === "plain") state.setDpr(1);
          else {
            // Too slow even so: end any chase, clear the effects away and leave ordinary traffic where it stands.
            settle(w);
            this.air.life.fill(0);
            this.ground.life.fill(0);
            this.between = 1;
            act = "rest";
          }
        }
      }
    }
    if (moves(act)) {
      const elapsed = this.last ? now - this.last : STEP * 1000;
      this.last = now;
      dt = Math.min(elapsed, 250) / 1000;
      this.owed += dt;
      this.seconds += dt;
      for (let n = 0; this.owed >= STEP && n < 8; n++) {
        step(w);
        this.owed -= STEP;
        for (const e of w.events) this.show(e);
        w.events.length = 0;
        // A wreck keeps smoking until it is cleared away.
        if (w.tick % 5 !== 0) continue;
        for (const v of w.vehicles) {
          if (v.state !== "wrecked" || v.gone) continue;
          this.spawn(SMOKE, v.x + jitter(0.5), 0.8, v.z + jitter(0.5), jitter(0.5), 1 + Math.random() * 0.8, jitter(0.5), 1.5 + Math.random(), (0.5 + Math.random() * 0.4) * (1 - v.sink), 0x3a3c40);
          if (v.sink === 0 && w.tick % 10 === 0) this.spawn(FIRE, v.x + jitter(0.6), 0.6, v.z + jitter(0.4), 0, 1.6, 0, 0.4, 0.4, 0xff8a1f);
        }
      }
      if (this.owed > STEP) this.owed = 0;
      this.between = this.owed / STEP;
      this.parts.balloon.position.y = 19 + Math.sin(this.seconds * 0.6) * 0.5;
      this.parts.balloon.rotation.y = Math.sin(this.seconds * 0.25) * 0.3;
    } else {
      // Standing still. The next moving frame starts its clock afresh.
      this.last = 0;
    }
    w.director.allowNew = act === "running";
    this.resting = act === "rest";
    if (act !== this.act || w.director.phase !== this.phase) {
      this.act = act;
      this.phase = w.director.phase;
      canvas.dataset.chaos = `${act}:${w.director.phase}`;
    }

    this.drawVehicles(this.between);
    this.drawAir(dt);
    this.drawGround(dt);
    this.drawHelicopter(dt, this.between);
    state.gl.render(state.scene, camera);
    // Counted on the city's canvas so a test can see when the streets are drawing and what a frame of them costs.
    canvas.dataset.frames = String(++this.frames);
    canvas.dataset.calls = String(state.gl.info.render.calls);
    // The buildings never move, so the shadows they throw on the traffic are worked out once and kept.
    if (this.frames === 3) {
      state.gl.shadowMap.autoUpdate = false;
      state.gl.shadowMap.needsUpdate = true;
    }
    // Go on while the streets are moving, and while the city's view is: closing on a building, or pulling back from one.
    if (moves(act) || entering || moved) this.wake();
  }
}

/** The short way round from one heading to another. */
const shortest = (turn: number) => (turn > Math.PI || turn < -Math.PI ? Math.atan2(Math.sin(turn), Math.cos(turn)) : turn);

type Hook = { cars: () => { id: number; x: number; y: number }[]; scene: () => ReturnType<Rig["scene"]>; pin: () => void };
const hooks = () => window as unknown as { __cityChaos?: Hook };

/** Everything solid in the city as plain boxes: what hides a car passing behind it, and what shades one passing beside it. */
function occluderGeometry(city: City) {
  const m = new Mesher();
  for (const b of city.buildings) m.box(b.x, b.y0, b.z, b.w + 0.18, b.h + 0.39, b.d + 0.18, 0);
  for (const b of [...city.named, city.hero]) m.box(b.x, 0, b.z, b.w + 0.22, b.h + 0.46, b.d + 0.22, 0);
  // The larger things the named buildings carry: a hoarding, the vans at the loading bays, the block on the tower.
  for (const b of city.named) {
    if (b.id === "facebook") m.box(b.x, b.h + 0.46, b.z + b.d / 2 - 0.55, b.w - 0.4, 2.3, 0.5, 0);
    if (b.id === "amazon") for (const x of [-2.7, 0, 2.7]) m.box(b.x + x, 0.3, b.z + b.d / 2 + 1.75, 1.25, 1.2, 2.35, 0);
    if (b.id === "yc") m.box(b.x, b.h + 0.46, b.z, 3.2, 3.2, 3.2, 0);
  }
  // Parked cars.
  for (const c of city.cars) if (!c.moving) m.box(c.x, 0, c.z, c.alongX ? 1.9 : 0.92, 0.6, c.alongX ? 0.92 : 1.9, 0);
  // A tree's crown, a little small, so a car is never cut where the leaves aren't.
  for (const t of city.trees) m.box(t.x, 0.14 + 0.55 * t.s, t.z, 0.85 * t.s, 1.05 * t.s, 0.85 * t.s, 0);
  return m.geometry();
}

type Props = {
  city: City;
  base: Base;
  /** The tour is pointing at a building: the streets hold still. */
  touring: boolean;
  /** The view is moving into a building. */
  entering: RefObject<boolean>;
  ref: Ref<StreetsControl>;
  /** Told when the machine can't keep up and the ambient-occlusion pass should go. */
  onQuality: (quality: Quality) => void;
};

/** The streets' canvas, laid exactly over the city's. It takes no clicks: those belong to the city underneath. */
export function Streets(props: Props) {
  const { camera } = props.base;
  return (
    <Canvas
      orthographic
      shadows
      frameloop="demand"
      dpr={[1, 2]}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      camera={{ position: camera.position.toArray(), near: camera.near, far: camera.far, zoom: camera.zoom }}
      style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
      onCreated={({ gl }) => {
        gl.domElement.dataset.testid = "city-streets";
        // The same tone curve the city's last pass applies, so a car is the colour it would be if drawn there.
        gl.toneMapping = NeutralToneMapping;
        gl.setClearColor(0x000000, 0);
      }}
    >
      <Life {...props} />
    </Canvas>
  );
}

function Life({ city, base, touring, entering, ref, onQuality }: Props) {
  const get = useThree((s) => s.get);
  const size = useThree((s) => s.size);
  const rig = useRef<Rig | null>(null);
  const cars = useRef<InstancedMesh>(null);
  const cruisers = useRef<InstancedMesh>(null);
  const vans = useRef<InstancedMesh>(null);
  const bars = useRef<InstancedMesh>(null);
  const bits = useRef<InstancedMesh>(null);
  const marks = useRef<InstancedMesh>(null);
  const heli = useRef<Group>(null);
  const rotor = useRef<Mesh>(null);
  const shadow = useRef<Mesh>(null);
  const beam = useRef<Mesh>(null);
  const pool = useRef<Mesh>(null);
  const balloon = useRef<Group>(null);

  const occluders = useMemo(() => occluderGeometry(city), [city]);
  useEffect(() => () => occluders.dispose(), [occluders]);

  const geometry = useMemo(
    () => ({
      car: carGeometry(),
      cruiser: cruiserGeometry(),
      van: vanGeometry(),
      bar: boxGeometry(0.2, 0.12, 0.3),
      bit: boxGeometry(1, 1, 1),
      tracks: tracksGeometry(),
      heli: helicopterGeometry(),
      rotor: boxGeometry(3.3, 0.04, 0.2),
      disc: new CircleGeometry(1, 20).rotateX(-Math.PI / 2),
      // A cone hanging from its tip, a unit tall, to be stretched from the helicopter to the ground.
      beam: new CylinderGeometry(0.12, 1.5, 1, 14, 1, true).translate(0, -0.5, 0),
    }),
    [],
  );
  useEffect(() => () => Object.values(geometry).forEach((g) => g.dispose()), [geometry]);

  useLayoutEffect(() => {
    const wake = () => get().invalidate();
    const made = new Rig(
      city,
      {
        cars: cars.current!,
        cruisers: cruisers.current!,
        vans: vans.current!,
        bars: bars.current!,
        bits: bits.current!,
        marks: marks.current!,
        heli: heli.current!,
        rotor: rotor.current!,
        shadow: shadow.current!,
        beam: beam.current!,
        pool: pool.current!,
        balloon: balloon.current!,
      },
      base,
      wake,
    );
    rig.current = made;
    const input = () => made.input();
    const shown = () => wake();
    wake();
    window.addEventListener("pointermove", input, { passive: true });
    window.addEventListener("pointerdown", input, { passive: true });
    window.addEventListener("keydown", input);
    document.addEventListener("visibilitychange", shown);
    // For end-to-end tests: where the civilian cars are on screen, and a way to keep a slow test machine from standing the city still.
    hooks().__cityChaos = {
      cars: () => made.cars(get().camera, get().gl.domElement.getBoundingClientRect()),
      scene: () => made.scene(get().camera, get().gl.domElement.getBoundingClientRect()),
      pin: () => {
        made.pinned = true;
      },
    };
    return () => {
      window.removeEventListener("pointermove", input);
      window.removeEventListener("pointerdown", input);
      window.removeEventListener("keydown", input);
      document.removeEventListener("visibilitychange", shown);
      delete hooks().__cityChaos;
      rig.current = null;
    };
  }, [city, base, get]);

  // A canvas that changed size is blank until it is drawn again; the tour moving on, or ending, may be what lets the streets move again.
  useEffect(() => get().invalidate(), [size, touring, get]);

  useImperativeHandle(
    ref,
    () => ({
      pick: (clientX, clientY) => {
        if (touring || entering.current) return;
        rig.current?.pick(get().camera, get().gl.domElement.getBoundingClientRect(), clientX, clientY);
      },
      redraw: () => get().invalidate(),
    }),
    [entering, get, touring],
  );

  // Taking a place in the frame order tells react-three-fiber not to draw this canvas itself: the rig does, when it is time to.
  useFrame((state) => rig.current?.frame(state, touring, entering.current, onQuality), 1);

  return (
    <>
      <hemisphereLight args={[0xeef4ff, 0xd0c4ae, 1.75]} />
      <directionalLight position={[10, 82, 60]} intensity={2.7} color={0xfff1de} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0006} shadow-normalBias={0.06}>
        <orthographicCamera attach="shadow-camera" args={[-85, 85, 85, -85, 1, 280]} />
      </directionalLight>
      {/* Written to the depth buffer and the shadow map only: no colour, so the city shows through from the canvas underneath. */}
      <mesh geometry={occluders} castShadow frustumCulled={false}>
        <meshBasicMaterial colorWrite={false} />
      </mesh>
      <instancedMesh ref={cars} args={[geometry.car, undefined, CIVILIANS]} frustumCulled={false} receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.6} />
      </instancedMesh>
      <instancedMesh ref={cruisers} args={[geometry.cruiser, undefined, CRUISERS]} frustumCulled={false} receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.6} />
      </instancedMesh>
      <instancedMesh ref={vans} args={[geometry.van, undefined, VANS]} frustumCulled={false} receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.7} />
      </instancedMesh>
      <instancedMesh ref={bars} args={[geometry.bar, undefined, BARS]} frustumCulled={false}>
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={bits} args={[geometry.bit, undefined, PARTICLES]} frustumCulled={false}>
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={marks} args={[geometry.tracks, undefined, MARKS]} frustumCulled={false}>
        <meshBasicMaterial color={0x26292d} />
      </instancedMesh>
      <group ref={heli} visible={false} scale={1.5}>
        <mesh geometry={geometry.heli}>
          <meshStandardMaterial vertexColors roughness={0.6} />
        </mesh>
        <mesh ref={rotor} geometry={geometry.rotor} position={[0, 0.62, 0]}>
          <meshBasicMaterial color={0x2a2d31} />
        </mesh>
        {/* The blur of the blades, so it reads as a helicopter even between frames. */}
        <mesh geometry={geometry.disc} position={[0, 0.6, 0]} scale={1.7}>
          <meshBasicMaterial color={0x2a2d31} transparent opacity={0.2} depthWrite={false} />
        </mesh>
      </group>
      <mesh ref={shadow} geometry={geometry.disc} scale={1.7} visible={false}>
        <meshBasicMaterial color={0x000000} transparent opacity={0.22} depthWrite={false} />
      </mesh>
      <mesh ref={beam} geometry={geometry.beam} visible={false}>
        <meshBasicMaterial color={0xfff2c0} transparent opacity={0.1} depthWrite={false} blending={AdditiveBlending} side={DoubleSide} toneMapped={false} />
      </mesh>
      <mesh ref={pool} geometry={geometry.disc} scale={1.55} visible={false}>
        <meshBasicMaterial color={0xfff2c0} transparent opacity={0.2} depthWrite={false} blending={AdditiveBlending} toneMapped={false} />
      </mesh>
      {/* The balloon, which has always been here. It drifts only while the streets are moving. */}
      <group ref={balloon} position={[PITCH * 1.4, 19, -PITCH * 2.1]}>
        <mesh scale={[1, 1.16, 1]}>
          <icosahedronGeometry args={[2.5, 1]} />
          <meshStandardMaterial color={0xe2502a} flatShading roughness={0.7} />
        </mesh>
        <mesh position={[0, -0.2, 0]} scale={[1.012, 0.42, 1.012]}>
          <icosahedronGeometry args={[2.5, 1]} />
          <meshStandardMaterial color={0xfbf4e6} flatShading roughness={0.7} />
        </mesh>
        <mesh position={[0, -3.6, 0]}>
          <boxGeometry args={[0.8, 0.6, 0.8]} />
          <meshStandardMaterial color={0x8a6a45} roughness={0.8} />
        </mesh>
      </group>
    </>
  );
}
