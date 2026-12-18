"use client";

import { Html } from "@react-three/drei";
import { Canvas, invalidate, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { CanvasTexture, Color, type Group, type Mesh, MeshBasicMaterial, MeshStandardMaterial, type OrthographicCamera, type PointLight, SRGBColorSpace, type Texture, TextureLoader } from "three";
import { TextGeometry } from "three/addons/geometries/TextGeometry.js";
import { FontLoader } from "three/addons/loaders/FontLoader.js";
import helvetiker from "../city/font/helvetiker_bold.typeface.json";
import { Mesher } from "../city/mesher";
import { OBJECTS, ROOM_D, ROOM_W, WALL_H, objectById, type ObjectId, type RoomObject, type RoomView } from "@/lib/lite/garage/room";
import { clipLines, lastLines, wrapText } from "./canvas-text";
import { useDraft, type BoxDraft, type MonitorDraft } from "./draft";

// The garage at HQ: one room, built entirely from code like the city outside, seen from the same
// fixed angle with the front and right walls cut away. It only draws what a RoomView says: how lit
// the room is, what shipped hours have added, and what is on the packing table. Nothing here decides
// anything. Drawn on demand: a frame is made when something changes, and during two short
// animations. See openspec/changes/lite-hq-garage/design.md decisions 2 and 11.
//
// Two things in the room show what is being typed in a panel, as decoration: the box on the packing
// table and the monitor on the workbench. They read the draft store and draw text on canvas
// textures. See openspec/changes/lite-journal-and-guided-tour/design.md decisions 9 and 10.

export type GarageSceneProps = {
  view: RoomView;
  /** The object to outline: the one under the pointer, focused in the controls, or whose panel is open. */
  marked: ObjectId | null;
  /** The object whose panel is open: the camera moves in over it. */
  focus: ObjectId | null;
  /** Reduced motion: nothing flickers and nothing moves. */
  still: boolean;
  /** A ship was just sent: the box goes out through the door, once. */
  leaving: boolean;
  /** The project on the bench: its name is written on the box on the packing table. */
  boxName?: string | null;
  onMark: (id: ObjectId | null) => void;
  onOpen: (id: ObjectId) => void;
};

const FLOOR = 0x9b978f;
const WALL = 0xd8d1c2;
const WALL_BASE = 0xb3ab9a;
const WOOD = 0xb98a56;
const WOOD_DARK = 0x86603a;
const METAL = 0x8f979e;
const DARK = 0x2c3238;
const CARD = 0xc89b63;
const TAPE = 0xeadfc6;
const GOLD = 0xf5b62a;
const ACCENT = 0xe2502a;
const PAPER = 0xf5f4ee;

/** The world width and height the camera keeps in view, and the point it looks at. */
const VIEW_W = 19.5;
const VIEW_H = 15.2;
const TARGET: [number, number, number] = [0, 1.7, 0];

const [X0, Z0] = [-ROOM_W / 2, -ROOM_D / 2];
const BENCH = objectById("bench");
const TABLE = objectById("table");
const DOOR = objectById("door");
const SHELF = objectById("shelf");
const TABLE_TOP = 0.95;
const LEAVE_MS = 1900;

const font = new FontLoader().parse(helvetiker as unknown as Parameters<FontLoader["parse"]>[0]);
const shade = (hex: number, by: number) => new Color(hex).multiplyScalar(by).getHex();
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** How bright each part of the room is at each glow, 0 to 7. Without power the glow is 0 and the bulb is off. */
const AMBIENT = [0.3, 0.36, 0.42, 0.6, 0.7, 0.76, 0.82, 0.9];
const KEY = [0, 0, 0, 1.5, 2.0, 2.2, 2.4, 2.6];
const BULB = [26, 44, 44, 10, 6, 6, 6, 6];
/** With no power there is only what comes in from outside: cold, and just enough to find everything by. */
const MOONLIGHT = 0.62;

// ---------- everything that can't move: one merged mesh, rebuilt only when the room's state changes ----------

function addShell(m: Mesher) {
  // The floor slab, and the two walls that are left standing.
  m.box(0, -0.3, 0, ROOM_W + 0.5, 0.3, ROOM_D + 0.5, shade(FLOOR, 0.62), FLOOR);
  m.box(X0 - 0.125, 0, 0, 0.25, WALL_H, ROOM_D + 0.5, WALL, shade(WALL, 1.08));
  m.box(0.125, 0, Z0 - 0.125, ROOM_W + 0.25, WALL_H, 0.25, WALL, shade(WALL, 1.08));
  // A darker band along the foot of each wall.
  m.box(X0 + 0.03, 0, 0.12, 0.06, 0.5, ROOM_D - 0.24, WALL_BASE);
  m.box(0, 0, Z0 + 0.03, ROOM_W, 0.5, 0.06, WALL_BASE);
  // Painted bay lines on the floor.
  m.top(1.2, 0.005, 3.7, 6.4, 0.1, 0xe8e2c4);
  m.top(-1.95, 0.005, 1.4, 0.1, 4.7, 0xe8e2c4);
}

/** The workbench: a folding table until shipped hours bring a proper one. */
function addBench(m: Mesher, view: RoomView) {
  const [x, , z] = BENCH.at;
  const proper = view.items.includes("workbench");
  if (proper) {
    m.box(x, 0.86, z, 1.5, 0.12, 3.8, WOOD_DARK, WOOD);
    m.box(x, 0, z - 1.2, 1.36, 0.86, 1.2, shade(METAL, 0.78));
    m.box(x, 0, z + 1.2, 1.36, 0.86, 1.2, shade(METAL, 0.78));
    // Drawer fronts.
    for (const dz of [-1.2, 1.2]) for (const y of [0.14, 0.5]) m.box(x + 0.69, y, z + dz, 0.04, 0.26, 0.9, shade(METAL, 1.05));
    m.box(x, 0.3, z, 1.3, 0.05, 1.2, WOOD_DARK);
  } else {
    m.box(x, 0.84, z, 1.4, 0.06, 3.6, 0xbfc3c4, 0xd9dcdc);
    for (const dz of [-1.6, 1.6]) for (const dx of [-0.55, 0.55]) m.box(x + dx, 0, z + dz, 0.07, 0.84, 0.07, shade(METAL, 0.8));
  }
  const top = proper ? 0.98 : 0.9;
  // The monitor's stand and frame; its screen is drawn apart, because it lights up.
  m.box(x - 0.25, top, z + 0.2, 0.3, 0.05, 0.5, DARK);
  m.box(x - 0.25, top + 0.05, z + 0.2, 0.08, 0.3, 0.1, DARK);
  m.box(x - 0.27, top + 0.32, z + 0.2, 0.08, 0.86, 1.4, DARK);
  if (view.items.includes("monitor")) {
    m.box(x - 0.25, top, z - 1.25, 0.3, 0.05, 0.4, DARK);
    m.box(x - 0.25, top + 0.05, z - 1.25, 0.08, 0.3, 0.1, DARK);
    m.box(x - 0.27, top + 0.32, z - 1.25, 0.08, 0.76, 1.1, DARK);
  }
  // A keyboard, and a radio at the near end.
  m.box(x + 0.3, top, z + 0.2, 0.34, 0.04, 0.95, 0x3b424a, 0x4a525b);
  m.box(x - 0.2, top, z + 1.55, 0.36, 0.34, 0.6, 0x7a4a3a, 0x8a5847);
  m.box(x - 0.2, top + 0.34, z + 1.78, 0.03, 0.5, 0.03, METAL);
  if (view.level >= 6) m.box(x + 0.35, top, z + 1.1, 0.16, 0.2, 0.16, PAPER, 0x4a3324);
  if (view.level < 1) {
    // Neglected: the bench is buried.
    m.box(x + 0.25, top, z - 0.75, 0.6, 0.34, 0.6, shade(CARD, 0.85));
    m.box(x + 0.3, top + 0.34, z - 0.7, 0.4, 0.2, 0.4, shade(CARD, 0.7));
    m.box(x + 0.4, top, z + 0.95, 0.45, 0.12, 0.5, 0x6e7378);
    m.box(x - 0.1, top, z - 1.55, 0.5, 0.26, 0.3, 0x5a6066);
  }
  if (view.items.includes("pegboard")) {
    m.box(X0 + 0.05, 1.75, z, 0.1, 1.5, 3.4, 0xa7834f);
    // Tools hung on it.
    const tools: [number, number, number, number, number][] = [
      [-1.3, 2.75, 0.12, 0.9, ACCENT],
      [-0.95, 2.6, 0.12, 0.6, METAL],
      [-0.4, 2.85, 0.5, 0.14, 0x3d6a8f],
      [0.3, 2.3, 0.14, 0.75, GOLD],
      [0.8, 2.75, 0.6, 0.12, METAL],
      [1.3, 2.4, 0.16, 0.9, 0x4f7a52],
    ];
    for (const [dz, y, w, h, c] of tools) m.box(X0 + 0.13, y - h / 2, z + dz, 0.06, h, w, c);
  }
}

function addTable(m: Mesher) {
  const [x, , z] = TABLE.at;
  m.box(x, TABLE_TOP - 0.1, z, 2.7, 0.1, 1.5, WOOD_DARK, WOOD);
  for (const dx of [-1.2, 1.2]) for (const dz of [-0.6, 0.6]) m.box(x + dx, 0, z + dz, 0.12, TABLE_TOP - 0.1, 0.12, shade(WOOD_DARK, 0.85));
  m.box(x, 0.28, z, 2.4, 0.05, 1.2, shade(WOOD_DARK, 0.9));
  // A roll of tape and a stack of flat boxes on the lower shelf.
  m.box(x + 1.05, TABLE_TOP, z - 0.45, 0.26, 0.1, 0.26, TAPE, shade(TAPE, 0.8));
  m.box(x - 0.5, 0.33, z, 1, 0.16, 0.8, shade(CARD, 0.92));
}

function addBoard(m: Mesher) {
  const [x, y] = objectById("board").at;
  const z = Z0 + 0.04;
  m.box(x, y, z, 3.4, 1.9, 0.08, 0xa3aab1);
  m.box(x, y + 0.08, z + 0.045, 3.24, 1.74, 0.02, PAPER);
  m.box(x, y - 0.06, z + 0.1, 3.4, 0.06, 0.14, 0xa3aab1);
  // What is written on it: a few lines, a box and an arrow.
  const ink: [number, number, number, number, number][] = [
    [-1.1, 1.45, 0.9, 0.06, 0x2c3238],
    [-1.0, 1.25, 1.1, 0.05, 0x2c3238],
    [-1.2, 1.05, 0.7, 0.05, 0x2c3238],
    [0.75, 1.0, 1.0, 0.5, ACCENT],
    [0.75, 1.03, 0.9, 0.44, PAPER],
    [-0.9, 0.5, 1.3, 0.05, 0x3d6a8f],
    [0.9, 0.5, 0.7, 0.05, 0x4f7a52],
  ];
  for (const [dx, dy, w, h, c] of ink) m.box(x + dx, y + dy, z + 0.06, w, h, 0.012, c);
  m.box(x + 1.3, y - 0.02, z + 0.12, 0.3, 0.05, 0.05, ACCENT);
}

function addCalendar(m: Mesher, view: RoomView) {
  const [x, y] = objectById("calendar").at;
  const z = Z0 + 0.03;
  m.box(x, y, z, 1, 1.3, 0.04, PAPER);
  m.box(x, y + 1.02, z + 0.012, 1, 0.28, 0.03, ACCENT);
  // One square per step of the room's condition, filled as it rises.
  for (let n = 0; n < 7; n++) {
    const [col, row] = [n % 4, Math.floor(n / 4)];
    m.box(x - 0.33 + col * 0.22, y + 0.62 - row * 0.3, z + 0.025, 0.16, 0.2, 0.012, n < view.level ? GOLD : 0xd5d3cb);
  }
}

function addShelf(m: Mesher, view: RoomView) {
  const [x, y] = SHELF.at;
  const z = Z0 + 0.22;
  m.box(x, y, z, 3.3, 0.08, 0.44, WOOD_DARK, WOOD);
  for (const dx of [-1.4, 1.4]) m.box(x + dx, y - 0.3, Z0 + 0.1, 0.08, 0.3, 0.2, shade(METAL, 0.8));
  for (let n = 0; n < view.trophies; n++) {
    const tx = x - 1.43 + n * 0.26;
    m.box(tx, y + 0.08, z, 0.16, 0.06, 0.16, DARK);
    m.box(tx, y + 0.14, z, 0.05, 0.14, 0.05, GOLD);
    m.box(tx, y + 0.28, z, 0.18, 0.2, 0.18, shade(GOLD, 0.82), GOLD);
  }
}

function addBoxes(m: Mesher) {
  const [x, , z] = objectById("boxes").at;
  const stack: [number, number, number, number, number, number, number][] = [
    [-0.55, 0, -0.45, 1.0, 0.75, 0.95, 1],
    [-0.5, 0.75, -0.4, 0.85, 0.6, 0.8, 0.9],
    [0.55, 0, -0.5, 0.95, 0.6, 0.9, 0.95],
    [0.5, 0.6, -0.45, 0.7, 0.45, 0.7, 1.06],
    [0.05, 0, 0.55, 1.1, 0.5, 0.8, 0.86],
  ];
  for (const [dx, y, dz, w, h, d, tone] of stack) {
    m.box(x + dx, y, z + dz, w, h, d, shade(CARD, tone * 0.86), shade(CARD, tone));
    m.top(x + dx, y + h + 0.004, z + dz, w, 0.09, TAPE);
  }
}

function addJar(m: Mesher) {
  const [x, , z] = objectById("jar").at;
  m.box(x, 0.62, z, 0.7, 0.08, 0.7, WOOD_DARK, WOOD);
  for (const dx of [-0.26, 0.26]) for (const dz of [-0.26, 0.26]) m.box(x + dx, 0, z + dz, 0.07, 0.62, 0.07, shade(WOOD_DARK, 0.85));
  // A few coins that missed the jar.
  m.box(x + 0.24, 0.7, z + 0.2, 0.12, 0.02, 0.12, GOLD);
  m.box(x - 0.2, 0.7, z + 0.26, 0.12, 0.02, 0.12, shade(GOLD, 0.9));
}

function addFuse(m: Mesher) {
  const [x, y] = objectById("fuse").at;
  m.box(x, y, Z0 + 0.09, 0.8, 1.1, 0.18, shade(METAL, 0.72), shade(METAL, 0.9));
  m.box(x, y + 0.08, Z0 + 0.19, 0.66, 0.94, 0.03, METAL);
  m.box(x + 0.26, y + 0.5, Z0 + 0.21, 0.05, 0.16, 0.03, DARK);
  // The conduit running up the wall from it.
  m.box(x, y + 1.1, Z0 + 0.05, 0.08, WALL_H - y - 1.1, 0.08, shade(METAL, 0.85));
}

function addDoorFrame(m: Mesher) {
  const [, , z] = DOOR.at;
  const [, h, d] = DOOR.size;
  m.box(X0 + 0.04, 0, z - d / 2 - 0.1, 0.1, h + 0.2, 0.2, shade(METAL, 0.7));
  m.box(X0 + 0.04, 0, z + d / 2 + 0.1, 0.1, h + 0.2, 0.2, shade(METAL, 0.7));
  m.box(X0 + 0.04, h, z, 0.1, 0.24, d + 0.4, shade(METAL, 0.7));
  // What is outside: dark, seen only when the door is up.
  m.box(X0 + 0.012, 0, z, 0.02, h, d, 0x0d0f12);
}

function addCouch(m: Mesher) {
  const [x, z] = [-4.1, 3.55];
  m.top(x + 0.2, 0.012, z + 0.2, 3.9, 2.3, 0x7c3f2e);
  m.top(x + 0.2, 0.016, z + 0.2, 3.5, 1.9, 0x9a5540);
  m.box(x, 0, z, 2.6, 0.42, 0.95, 0x3f5d73, 0x4c6d86);
  m.box(x, 0.42, z - 0.36, 2.6, 0.5, 0.24, 0x3a566b, 0x45647b);
  m.box(x - 1.2, 0.42, z + 0.1, 0.2, 0.22, 0.76, 0x3a566b, 0x45647b);
  m.box(x + 1.2, 0.42, z + 0.1, 0.2, 0.22, 0.76, 0x3a566b, 0x45647b);
  m.box(x - 0.6, 0.42, z + 0.12, 1.1, 0.1, 0.66, 0x55788f);
  m.box(x + 0.6, 0.42, z + 0.12, 1.1, 0.1, 0.66, 0x55788f);
}

/** Below 4 the floor hasn't been swept: scraps, a stain, and at the bottom a few things left lying about. */
function addMess(m: Mesher, view: RoomView) {
  if (view.level >= 4) return;
  const scraps: [number, number, number, number, number][] = [
    [-3.4, -1.6, 0.5, 0.36, 0x8a8478],
    [-0.6, -2.6, 0.3, 0.44, 0xc9c3b3],
    [2.9, -1.2, 0.42, 0.3, 0x7d786d],
    [4.3, 0.7, 0.34, 0.5, 0xc9c3b3],
    [0.1, 3.3, 0.5, 0.3, 0x8a8478],
    [-4.6, 0.4, 0.3, 0.3, 0xc9c3b3],
    [3.4, 3.6, 0.44, 0.34, 0x7d786d],
  ];
  scraps.slice(0, view.level < 2 ? 7 : 4).forEach(([x, z, w, d, c]) => m.top(x, 0.008, z, w, d, c));
  m.top(-2.9, 0.006, -0.1, 1.5, 1.1, 0x6f6c66);
  if (view.level < 1) {
    m.box(-3.6, 0, -3.3, 0.7, 0.5, 0.6, shade(CARD, 0.7), shade(CARD, 0.8));
    m.box(-0.4, 0, -3.9, 0.9, 0.14, 0.4, 0x5a6066);
    m.box(3.6, 0, -1.7, 0.5, 0.3, 0.5, 0x6a4a3a);
  }
}

function addPlant(m: Mesher, view: RoomView) {
  const [x, z] = [6.25, 0.3];
  m.box(x, 0, z, 0.5, 0.45, 0.5, 0xb5603f, 0x4a3324);
  if (view.level >= 6) return;
  // Not looked after: bare brown stems.
  m.box(x - 0.08, 0.45, z, 0.04, 0.5, 0.04, 0x6b5235);
  m.box(x + 0.1, 0.45, z + 0.06, 0.04, 0.34, 0.04, 0x6b5235);
  m.box(x, 0.45, z - 0.1, 0.04, 0.42, 0.04, 0x7a6040);
}

function buildRoom(view: RoomView) {
  const m = new Mesher();
  addShell(m);
  addBench(m, view);
  addTable(m);
  addBoard(m);
  addCalendar(m, view);
  addShelf(m, view);
  addBoxes(m);
  addJar(m);
  addFuse(m);
  addDoorFrame(m);
  addMess(m, view);
  addPlant(m, view);
  if (view.items.includes("couch")) addCouch(m);
  // The window frame at the far end of the back wall, and the cord the bulb hangs from.
  m.box(6.3, 1.9, Z0 + 0.04, 1.0, 1.5, 0.08, 0x8c8577);
  m.box(0, 3.5, 0, 0.03, WALL_H - 3.5 + 0.4, 0.03, DARK);
  return m.geometry();
}

function Room({ view }: { view: RoomView }) {
  const geometry = useMemo(() => buildRoom(view), [view]);
  const material = useMemo(() => new MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);
  return <mesh geometry={geometry} material={material} castShadow receiveShadow />;
}

// ---------- the parts that light up ----------

/** A box that glows when `on`, and is a dull version of itself when not. */
function Lamp({ size, color, on, strength = 1.6, off = 0x2a2e33, ...props }: { size: [number, number, number]; color: number; on: boolean; strength?: number; off?: number } & Omit<React.ComponentProps<"mesh">, "children">) {
  return (
    <mesh {...props}>
      <boxGeometry args={size} />
      <meshStandardMaterial color={on ? color : off} emissive={on ? color : 0x000000} emissiveIntensity={on ? strength : 0} roughness={0.5} />
    </mesh>
  );
}

function Letters({ text, size, on, ...props }: { text: string; size: number; on: boolean } & Omit<React.ComponentProps<"mesh">, "children">) {
  const geometry = useMemo(() => {
    const g = new TextGeometry(text, { font, size, depth: 0.08, curveSegments: 4, bevelEnabled: false });
    g.computeBoundingBox();
    const b = g.boundingBox!;
    g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, 0);
    return g;
  }, [text, size]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} {...props}>
      <meshStandardMaterial color={on ? ACCENT : 0x6b3a2e} emissive={on ? ACCENT : 0x000000} emissiveIntensity={on ? 2.2 : 0} roughness={0.5} />
    </mesh>
  );
}

/**
 * Turns something on and off at uneven intervals, drawing a frame each time. Used for the bare bulb
 * at the bottom and for the one bad tube at 3. Does nothing when `active` is false.
 */
function useFlicker(active: boolean): RefObject<boolean> {
  const on = useRef(true);
  useEffect(() => {
    on.current = true;
    if (!active) return;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      on.current = !on.current;
      invalidate();
      // Mostly on, with short blinks off.
      timer = setTimeout(tick, on.current ? 500 + Math.random() * 2600 : 50 + Math.random() * 130);
    };
    timer = setTimeout(tick, 900);
    return () => clearTimeout(timer);
  }, [active]);
  return on;
}

function Lights({ view, still }: { view: RoomView; still: boolean }) {
  const g = view.glow;
  const bulbFlickers = view.power && g === 0 && !still;
  const tubeFlickers = g === 3 && !still;
  const bulbOn = useFlicker(bulbFlickers);
  const tubeOn = useFlicker(tubeFlickers);
  const bulb = useRef<PointLight>(null);
  const bulbGlass = useRef<Mesh>(null);
  const tube = useRef<Mesh>(null);
  const bulbPower = view.power ? BULB[g] : 0;
  const tubes = g >= 3;

  useFrame(() => {
    if (bulb.current) bulb.current.intensity = bulbFlickers && !bulbOn.current ? bulbPower * 0.15 : bulbPower;
    if (bulbGlass.current) (bulbGlass.current.material as MeshStandardMaterial).emissiveIntensity = view.power ? (bulbFlickers && !bulbOn.current ? 0.3 : 2.4) : 0;
    // At 3 one of the two tubes is on its way out. Held still, it is simply dim.
    if (tube.current) (tube.current.material as MeshStandardMaterial).emissiveIntensity = !tubes ? 0 : g === 3 ? (still ? 0.35 : tubeOn.current ? 1.8 : 0.1) : 1.8;
  });

  const warm = g === 7;
  return (
    <>
      {/* Never fully black: enough to find every object by, cold when nothing is on. */}
      <hemisphereLight args={[g >= 3 ? 0xf4f1ea : 0x9fb0c9, 0x3a3832, view.power ? AMBIENT[g] : MOONLIGHT]} />
      <directionalLight position={[11, 15, 3.5]} intensity={KEY[g]} color={warm ? 0xffe9c9 : 0xf3f5ff} castShadow={KEY[g] > 0} shadow-mapSize={[2048, 2048]} shadow-bias={-0.0005} shadow-normalBias={0.04}>
        <orthographicCamera attach="shadow-camera" args={[-13, 13, 13, -13, 1, 60]} />
      </directionalLight>
      {/* The bare bulb in the middle of the room: all there is at the bottom, a small extra once the tubes are on. */}
      <pointLight ref={bulb} position={[0, 3.3, 0]} color={0xffd9a0} intensity={bulbPower} distance={22} decay={1.6} />
      <mesh ref={bulbGlass} position={[0, 3.4, 0]}>
        <sphereGeometry args={[0.13, 10, 8]} />
        <meshStandardMaterial color={view.power ? 0xffe2ad : 0x4a4d50} emissive={0xffd08a} emissiveIntensity={view.power ? 2.4 : 0} roughness={0.4} />
      </mesh>
      {/* Two strip lights, high on the walls so they never hang across the view. */}
      <Lamp position={[-0.4, WALL_H - 0.32, Z0 + 0.1]} size={[8.4, 0.12, 0.16]} color={0xf6f8ff} on={tubes} off={0x8d9399} strength={1.8} />
      <mesh ref={tube} position={[X0 + 0.1, WALL_H - 0.32, -0.2]}>
        <boxGeometry args={[0.16, 0.12, 6.4]} />
        <meshStandardMaterial color={tubes ? 0xf6f8ff : 0x8d9399} emissive={0xf6f8ff} emissiveIntensity={0} roughness={0.5} />
      </mesh>
      {/* The monitors throw a little light on the bench once they wake up. */}
      {g >= 2 && <pointLight position={[BENCH.at[0] + 0.6, 1.7, BENCH.at[2] + 0.2]} color={0x9cc7ff} intensity={g >= 3 ? 2 : 7} distance={6} decay={1.8} />}
      {/* At the top, low sun through the window. */}
      {warm && <pointLight position={[5.6, 2.6, Z0 + 1.6]} color={0xffb866} intensity={16} distance={11} decay={1.7} />}
    </>
  );
}

function Glowing({ view }: { view: RoomView }) {
  const g = view.glow;
  const [bx, , bz] = BENCH.at;
  const top = view.items.includes("workbench") ? 0.98 : 0.9;
  const [fx, fy] = objectById("fuse").at;
  return (
    <>
      <Lamp position={[bx - 0.22, top + 0.75, bz + 0.2]} size={[0.02, 0.74, 1.28]} color={0x7fb6ff} on={g >= 2} off={0x15181c} strength={1.2} />
      {view.items.includes("monitor") && <Lamp position={[bx - 0.22, top + 0.7, bz - 1.25]} size={[0.02, 0.64, 0.98]} color={0x9be0b4} on={g >= 2} off={0x15181c} strength={1.1} />}
      {/* The radio's dial. */}
      <Lamp position={[bx - 0.01, top + 0.2, bz + 1.55]} size={[0.02, 0.1, 0.34]} color={GOLD} on={g >= 5} off={0x3a2a22} />
      <Letters text="SHIP IT" size={0.42} on={g >= 5} position={[0.6, 3.3, Z0 + 0.03]} />
      {/* The window: night until the room is at its best. */}
      <Lamp position={[6.3, 1.98, Z0 + 0.085]} size={[0.84, 1.34, 0.02]} color={0xffc98a} on={g === 7} off={0x25364a} strength={1.5} />
      {/* The fuse box says whether there is power, and can be seen in the dark. */}
      <mesh position={[fx - 0.2, fy + 0.86, Z0 + 0.22]}>
        <boxGeometry args={[0.12, 0.12, 0.03]} />
        <meshBasicMaterial color={view.power ? 0x4fd17a : 0xff4a3a} toneMapped={false} />
      </mesh>
    </>
  );
}

/** A plant that is looked after, and the steam off a fresh coffee: both only near the top. */
function Alive({ view }: { view: RoomView }) {
  if (view.level < 6) return null;
  const top = view.items.includes("workbench") ? 0.98 : 0.9;
  const lumps: [number, number, number, number, number][] = [
    [0, 0.95, 0, 0.42, 0x4f9a4a],
    [-0.2, 0.75, 0.12, 0.3, 0x67ad52],
    [0.18, 0.7, -0.14, 0.3, 0x3f8748],
    [0.05, 1.3, 0.05, 0.26, 0x67ad52],
  ];
  return (
    <>
      <group position={[6.25, 0, 0.3]}>
        {lumps.map(([x, y, z, r, c], n) => (
          <mesh key={n} position={[x, y, z]} castShadow>
            <icosahedronGeometry args={[r, 0]} />
            <meshStandardMaterial color={c} flatShading roughness={0.95} />
          </mesh>
        ))}
      </group>
      {[0.3, 0.46].map((y, n) => (
        <mesh key={n} position={[BENCH.at[0] + 0.35 + n * 0.04, top + y, BENCH.at[2] + 1.1]}>
          <sphereGeometry args={[0.06 - n * 0.015, 6, 5]} />
          <meshBasicMaterial color={0xffffff} transparent opacity={0.4 - n * 0.14} />
        </mesh>
      ))}
    </>
  );
}

function Jar() {
  const [x, , z] = objectById("jar").at;
  return (
    <group position={[x, 0.7, z]}>
      <mesh position={[0, 0.2, 0]}>
        <cylinderGeometry args={[0.2, 0.2, 0.4, 14]} />
        <meshStandardMaterial color={GOLD} roughness={0.35} metalness={0.5} />
      </mesh>
      <mesh position={[0, 0.34, 0]}>
        <cylinderGeometry args={[0.26, 0.26, 0.68, 14, 1, true]} />
        <meshStandardMaterial color={0xcfe6ee} transparent opacity={0.34} roughness={0.1} side={2} />
      </mesh>
      <mesh position={[0, 0.7, 0]}>
        <cylinderGeometry args={[0.2, 0.26, 0.06, 14]} />
        <meshStandardMaterial color={0xcfe6ee} transparent opacity={0.4} roughness={0.1} />
      </mesh>
    </group>
  );
}

// ---------- text in the room: canvas textures ----------

type Paint = (ctx: CanvasRenderingContext2D, width: number, height: number) => void;

/** Runs `paint` on the texture's canvas and marks it to be sent to the GPU again. */
function repaint(texture: CanvasTexture, paint: Paint) {
  const canvas = texture.image as HTMLCanvasElement;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  paint(ctx, canvas.width, canvas.height);
  texture.needsUpdate = true;
}

/** Sets or removes a `data-` attribute on an element. */
function expose(el: HTMLElement, name: string, value: string | null) {
  if (value === null) delete el.dataset[name];
  else el.dataset[name] = value;
}

/** The site's own typeface, read from the page once the room is drawn. */
const siteFont = () => (typeof document === "undefined" ? "sans-serif" : getComputedStyle(document.body).fontFamily || "sans-serif");
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

/**
 * A texture drawn with the 2D canvas. `paint` is run again whenever `key` changes, at most once a
 * frame however fast the keys arrive, and the room is asked for a new frame afterwards.
 */
function useCanvasTexture(width: number, height: number, key: string, paint: Paint): CanvasTexture {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const t = new CanvasTexture(canvas);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, [width, height]);
  const latest = useRef(paint);
  const queued = useRef(0);
  const drawn = useRef(false);
  useLayoutEffect(() => {
    latest.current = paint;
  });
  useLayoutEffect(() => {
    const draw = () => {
      queued.current = 0;
      repaint(texture, latest.current);
      invalidate();
    };
    // The first drawing is made at once, so nothing is ever shown blank; later ones wait for the next frame.
    if (!drawn.current) {
      drawn.current = true;
      draw();
    } else if (!queued.current) queued.current = requestAnimationFrame(draw);
  }, [key, texture]);
  useEffect(
    () => () => {
      cancelAnimationFrame(queued.current);
      texture.dispose();
    },
    [texture],
  );
  return texture;
}

/** A flat rectangle carrying a canvas drawing. Faces +z; turn it with `rotation-y` for the box's side or the monitor. */
function Drawn({ size, pixels, drawKey, paint, tint = 0xffffff, ...props }: { size: [number, number]; pixels: [number, number]; drawKey: string; paint: Paint; /** Multiplies the drawing: grey in a room without power. */ tint?: number } & Omit<React.ComponentProps<"mesh">, "children">) {
  const texture = useCanvasTexture(pixels[0], pixels[1], drawKey, paint);
  return (
    <mesh {...props}>
      <planeGeometry args={size} />
      {/* Not lit by the room: the sides of the box are in shadow, and writing on them has to be readable. */}
      <meshBasicMaterial map={texture} color={tint} transparent toneMapped={false} />
    </mesh>
  );
}

/** Tells a test what the room is showing, on the canvas element: the text is drawn as pixels, so there is nothing else to read it from. */
function useExposed(name: string, value: string | null) {
  const el = useThree((s) => s.gl.domElement);
  useEffect(() => {
    expose(el, name, value);
    return () => expose(el, name, null);
  }, [el, name, value]);
}

const SCREEN: [number, number] = [640, 370];
const SCREEN_LINES = 6;
/** Large enough to read from across the room: the screen is small in the view. */
const SCREEN_TYPE = 34;
const SCREEN_LEAD = 46;
const SCREEN_PROMPT = "start writing…";

/** What the monitor shows of the journal: the text as typed, wrapped to the screen, its last lines in view. */
function screenLines(text: string, measure: (s: string) => number): string[] {
  return lastLines(wrapText(text, SCREEN[0] - 56, measure), SCREEN_LINES);
}

/**
 * The workbench monitor while the journal is being written: the words as they are typed, not
 * formatted, with the end of the text in view. Only with power; without it the screen stays dark.
 */
function Monitor({ view, draft }: { view: RoomView; draft: MonitorDraft | null }) {
  const [bx, , bz] = BENCH.at;
  const top = view.items.includes("workbench") ? 0.98 : 0.9;
  const on = draft !== null && view.power;
  const text = draft?.text ?? "";
  // The same line breaking the screen uses, for the test hook: a monospace character is 0.6 of its size wide.
  useExposed("monitor", on ? (text.trim() ? screenLines(text, (s) => s.length * SCREEN_TYPE * 0.6).join("\n") : SCREEN_PROMPT) : null);
  if (!on) return null;
  return (
    <Drawn
      position={[bx - 0.206, top + 0.75, bz + 0.2]}
      rotation-y={Math.PI / 2}
      size={[1.28, 0.74]}
      pixels={SCREEN}
      drawKey={`${draft.kind}|${text}`}
      paint={(ctx, w, h) => {
        ctx.fillStyle = "#0b1420";
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = "#16273b";
        ctx.fillRect(0, 0, w, 46);
        ctx.textBaseline = "middle";
        ctx.font = `600 20px ${MONO}`;
        ctx.fillStyle = "#f5b62a";
        ctx.fillText(draft.kind ? `journal · ${draft.kind}` : "journal", 28, 24);
        ctx.font = `${SCREEN_TYPE}px ${MONO}`;
        const measure = (s: string) => ctx.measureText(s).width;
        if (!text.trim()) {
          ctx.fillStyle = "#5d7896";
          ctx.fillText(SCREEN_PROMPT, 28, 88);
          return;
        }
        const lines = screenLines(text, measure);
        ctx.fillStyle = "#d4e8ff";
        lines.forEach((line, n) => ctx.fillText(line, 28, 88 + n * SCREEN_LEAD));
        // The caret, where the next letter goes.
        const end = lines[lines.length - 1] ?? "";
        ctx.fillStyle = "#f5b62a";
        ctx.fillRect(28 + measure(end) + 4, 88 + (lines.length - 1) * SCREEN_LEAD - 17, 16, 34);
      }}
    />
  );
}

// Marker on cardboard, light enough to read on the side of the box that faces away from the lamp.
const INK = "#f6ead0";
/** How bright paper and writing are: full with power, dim in the dark. */
const paperTint = (power: boolean) => (power ? 0xe8e4da : 0x4c4a46);

/** Loads a picture for the box: the screenshot just chosen (a local object URL) or the stored one. Nothing is shown if it can't be read. */
function usePicture(url: string | null): Texture | null {
  const [loaded, setLoaded] = useState<{ url: string; texture: Texture } | null>(null);
  useEffect(() => {
    if (!url) return;
    let gone = false;
    let made: Texture | null = null;
    new TextureLoader().load(
      url,
      (t) => {
        made = t;
        if (gone) return t.dispose();
        t.colorSpace = SRGBColorSpace;
        setLoaded({ url, texture: t });
        invalidate();
      },
      undefined,
      () => {},
    );
    return () => {
      gone = true;
      made?.dispose();
    };
  }, [url]);
  return url && loaded?.url === url ? loaded.texture : null;
}

/** The project's name written on the front of the box, with a smaller line under it. */
function BoxName({ name, under = "", power }: { name: string; under?: string; power: boolean }) {
  if (!name.trim() && !under.trim()) return null;
  return (
    <Drawn
      tint={power ? 0xffffff : 0x555555}
      position={[0, 0.43, 0.403]}
      size={[0.92, 0.3]}
      pixels={[736, 240]}
      drawKey={`${name}|${under}`}
      paint={(ctx, w) => {
        const face = siteFont();
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = INK;
        // As large as fits on one line, down to a size where it is cut short instead.
        let size = 96;
        do ctx.font = `700 ${size}px ${face}`;
        while (ctx.measureText(name.trim()).width > w - 48 && (size -= 6) > 44);
        const measure = (s: string) => ctx.measureText(s).width;
        ctx.fillText(clipLines(wrapText(name.trim(), w - 48, measure), 1, w - 48, measure)[0], w / 2, under.trim() ? 92 : 120);
        if (under.trim()) {
          ctx.font = `500 40px ${MONO}`;
          const m = (s: string) => ctx.measureText(s).width;
          ctx.globalAlpha = 0.75;
          ctx.fillText(clipLines(wrapText(under.trim(), w - 48, m), 1, w - 48, m)[0], w / 2, 190);
          ctx.globalAlpha = 1;
        }
      }}
    />
  );
}

/** What the box shows, for the test hook. */
function boxSummary(box: BoxDraft): string {
  if (box.mode === "start") return JSON.stringify({ mode: "start", open: true, name: box.name.trim(), hackatimeProject: box.hackatimeProject });
  return JSON.stringify({ mode: "pack", open: !box.sealed, name: box.name.trim(), slip: !box.sealed && (box.codeUrl || box.playableUrl) ? [box.codeUrl, box.playableUrl] : null, photo: !!box.photoUrl, label: box.description.trim() });
}

/**
 * The box on the packing table while a project is being started or a ship packed: it is the form,
 * shown as a thing. Starting writes the name on it; packing drops a slip in, fixes the photo to the
 * front, writes the label on its side, and at the last stage closes and tapes it.
 */
function LiveBox({ box, power }: { box: BoxDraft; power: boolean }) {
  const pack = box.mode === "pack" ? box : null;
  const picture = usePicture(pack?.photoUrl ?? null);
  useExposed("box", boxSummary(box));
  const sealed = pack?.sealed ?? false;
  const slip = pack && !sealed && (pack.codeUrl || pack.playableUrl) ? pack : null;
  return (
    <>
      <Carton open={!sealed} note={false} />
      <BoxName name={box.name} under={box.mode === "start" ? box.hackatimeProject : ""} power={power} />
      {slip && (
        <Drawn
          tint={paperTint(power)}
          position={[0.08, 0.74, -0.08]}
          rotation-x={-0.22}
          size={[0.62, 0.36]}
          pixels={[620, 360]}
          drawKey={`${slip.codeUrl}|${slip.playableUrl}`}
          paint={(ctx, w, h) => {
            ctx.fillStyle = "#fbfaf4";
            ctx.fillRect(0, 0, w, h);
            ctx.textBaseline = "middle";
            const rows: [string, string][] = [["code", slip.codeUrl], ["try it", slip.playableUrl]];
            rows.forEach(([label, value], n) => {
              ctx.font = `700 30px ${siteFont()}`;
              ctx.fillStyle = "#8a8578";
              ctx.fillText(label.toUpperCase(), 32, 56 + n * 160);
              ctx.font = `34px ${MONO}`;
              ctx.fillStyle = "#1d2229";
              const measure = (s: string) => ctx.measureText(s).width;
              const shown = value.replace(/^https?:\/\//, "");
              clipLines(wrapText(shown || "—", w - 64, measure), 2, w - 64, measure).forEach((line, i) => ctx.fillText(line, 32, 104 + n * 160 + i * 42));
            });
          }}
        />
      )}
      {pack && (
        <>
          {/* The label, on the side of the box that faces the room. */}
          <Drawn
            tint={paperTint(power)}
            position={[0.503, 0.3, 0]}
            rotation-y={Math.PI / 2}
            size={[0.66, 0.44]}
            pixels={[660, 440]}
            drawKey={pack.description}
            paint={(ctx, w, h) => {
              ctx.fillStyle = "#fbfaf4";
              ctx.fillRect(0, 0, w, h);
              ctx.strokeStyle = "#c9c4b6";
              ctx.lineWidth = 6;
              ctx.strokeRect(12, 12, w - 24, h - 24);
              ctx.textBaseline = "middle";
              ctx.font = `700 26px ${siteFont()}`;
              ctx.fillStyle = "#e2502a";
              ctx.fillText("WHAT'S INSIDE", 36, 52);
              ctx.font = `44px ${siteFont()}`;
              ctx.fillStyle = "#1d2229";
              const measure = (s: string) => ctx.measureText(s).width;
              clipLines(wrapText(pack.description.trim(), w - 72, measure), 6, w - 72, measure).forEach((line, n) => ctx.fillText(line, 36, 112 + n * 54));
            }}
          />
          {/* The photo, fixed to the front under the name. */}
          {picture && (
            <group position={[-0.2, 0.15, 0.403]}>
              <mesh>
                <planeGeometry args={[0.46, 0.3]} />
                <meshBasicMaterial color={paperTint(power)} toneMapped={false} />
              </mesh>
              <mesh position={[0, 0, 0.002]}>
                <planeGeometry args={[0.42, 0.26]} />
                <meshBasicMaterial map={picture} color={power ? 0xffffff : 0x555555} toneMapped={false} />
              </mesh>
            </group>
          )}
        </>
      )}
    </>
  );
}

// ---------- the packing table's box, and the door it leaves through ----------

function Carton({ open, note }: { open: boolean; note: boolean }) {
  const geometry = useMemo(() => {
    const m = new Mesher();
    m.box(0, 0, 0, 1.0, 0.6, 0.8, shade(CARD, 0.86), open ? shade(CARD, 0.5) : CARD);
    if (open) {
      // Flaps standing open.
      m.box(-0.56, 0.5, 0, 0.04, 0.34, 0.8, shade(CARD, 0.95));
      m.box(0.56, 0.5, 0, 0.04, 0.34, 0.8, shade(CARD, 0.95));
      m.box(0, 0.5, -0.46, 1.0, 0.28, 0.04, shade(CARD, 0.9));
    } else {
      m.top(0, 0.604, 0, 1.0, 0.1, TAPE);
    }
    // A note taped to the front: the reviewer sent it back.
    if (note) m.box(0.1, 0.18, 0.41, 0.4, 0.3, 0.02, 0xfff2a8);
    return m.geometry();
  }, [open, note]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} castShadow receiveShadow>
      <meshStandardMaterial vertexColors roughness={0.9} />
    </mesh>
  );
}

/** How far up the door is: 0 shut, 1 fully raised. */
const DOOR_STUCK = 0.42;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const span = (t: number, from: number, to: number) => Math.min(1, Math.max(0, (t - from) / (to - from)));

/**
 * The garage door, the box on the packing table, and the one thing that moves on purpose: after a
 * ship is sent the door goes up, the box goes out through it, and the door comes down again.
 */
function Shipping({ view, leaving, still, draft, name }: { view: RoomView; leaving: boolean; still: boolean; /** What a form at the packing table is putting on the box right now. */ draft: BoxDraft | null; /** The project on the bench. */ name: string | null }) {
  const door = useRef<Group>(null);
  const box = useRef<Group>(null);
  const [, , dz] = DOOR.at;
  const [, dh, dd] = DOOR.size;
  const [tx, , tz] = TABLE.at;
  const rest = view.level === 0 ? DOOR_STUCK : 0;
  const play = leaving && !still;
  const started = useRef<number | null>(null);
  const [done, setDone] = useState(false);
  const ribs = useMemo(() => {
    const m = new Mesher();
    for (let n = 0; n < 6; n++) m.box(0, (n * dh) / 6, 0, 0.1, dh / 6 - 0.04, dd, n % 2 ? 0xc9ccce : 0xd6d9db);
    m.box(0.06, 0.5, 0, 0.04, 0.08, 0.6, DARK);
    return m.geometry();
  }, [dh, dd]);
  useEffect(() => () => ribs.dispose(), [ribs]);

  const place = (t: number | null) => {
    const up = t === null ? rest : mix(rest, 1, ease(span(t, 0, 0.3))) - (1 - rest) * ease(span(t, 0.82, 1));
    if (door.current) {
      // The door rolls up into the wall: it rises and shortens.
      door.current.position.y = up * dh;
      door.current.scale.y = Math.max(0.02, 1 - up);
    }
    if (box.current) {
      box.current.visible = t !== null && t < 0.8;
      if (t !== null) {
        const hop = ease(span(t, 0.1, 0.35));
        const out = ease(span(t, 0.3, 0.8));
        box.current.position.set(mix(mix(tx, -2.6, hop), X0 - 1.6, out), mix(TABLE_TOP, 0, hop), mix(mix(tz, dz, hop), dz, out));
      }
    }
  };
  useLayoutEffect(() => {
    place(play && !done ? 0 : null);
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `place` only reads refs and the values listed here
  }, [rest, play, done]);
  useFrame((state) => {
    if (!play || done) return;
    started.current ??= performance.now() + 400;
    const t = Math.min(1, Math.max(0, (performance.now() - started.current) / LEAVE_MS));
    place(t);
    if (t < 1) state.invalidate();
    else setDone(true);
  });

  return (
    <>
      <group ref={door} position={[X0 + 0.09, 0, dz]}>
        <mesh geometry={ribs} castShadow receiveShadow>
          <meshStandardMaterial vertexColors roughness={0.7} metalness={0.15} />
        </mesh>
      </group>
      {/* The box that is leaving. */}
      <group ref={box} visible={false}>
        <Carton open={false} note={false} />
      </group>
      {/* The box on the table. While a form is open it is that form; otherwise it stands as the project's ships left it:
          open and waiting once there is a project, with a note on it when the reviewer sent it back, and gone while a ship is away. */}
      {draft ? (
        <group position={[tx - 0.2, TABLE_TOP, tz + 0.05]} rotation-y={0.18}>
          <LiveBox box={draft} power={view.power} />
        </group>
      ) : (
        (view.box === "draft" || view.box === "changes" || (view.box === "none" && name)) && (
          <group position={[tx - 0.2, TABLE_TOP, tz + 0.05]} rotation-y={0.18}>
            <Carton open={view.box !== "changes"} note={view.box === "changes"} />
            {name && <BoxName name={name} power={view.power} />}
          </group>
        )
      )}
    </>
  );
}

// ---------- what can be clicked ----------

function Hit({ object, marked, hovered, labels, onHover, onOpen }: { object: RoomObject; marked: boolean; hovered: boolean; labels: RefObject<HTMLDivElement | null>; onHover: (id: ObjectId | null) => void; onOpen: (id: ObjectId) => void }) {
  const [w, h, d] = object.size;
  // The mark is the twelve edges of a box around the object. (An inside-out hull, as the city uses, would show as a slab here: these things aren't solid blocks.)
  const hull = useMemo(() => {
    const m = new Mesher();
    const [fw, fh, fd, t] = [w + 0.14, h + 0.14, d + 0.14, 0.05];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.box((sx * fw) / 2, -fh / 2, (sz * fd) / 2, t, fh, t, GOLD);
    for (const y of [-fh / 2, fh / 2 - t])
      for (const s of [-1, 1]) {
        m.box(0, y, (s * fd) / 2, fw, t, t, GOLD);
        m.box((s * fw) / 2, y, 0, t, t, fd, GOLD);
      }
    return m.geometry();
  }, [w, h, d]);
  const outline = useMemo(() => new MeshBasicMaterial({ color: GOLD, toneMapped: false }), []);
  useEffect(
    () => () => {
      hull.dispose();
      outline.dispose();
    },
    [hull, outline],
  );
  return (
    <group position={[object.at[0], object.at[1] + h / 2, object.at[2]]}>
      <mesh geometry={hull} material={outline} visible={marked} />
      {/* The hit area. Not drawn (it is still raycast), so it costs no draw call. */}
      <mesh
        visible={false}
        onPointerOver={(e) => {
          e.stopPropagation();
          onHover(object.id);
        }}
        onPointerOut={() => onHover(null)}
        onClick={(e) => {
          e.stopPropagation();
          onOpen(object.id);
        }}
      >
        <boxGeometry args={[w, h, d]} />
      </mesh>
      {hovered && (
        <Html position={[0, h / 2 + 0.55, 0]} center zIndexRange={[20, 0]} portal={labels as RefObject<HTMLElement>} style={{ pointerEvents: "none" }}>
          <span className="garage-tag" data-testid="garage-tag">
            {object.opens}
          </span>
        </Html>
      )}
    </group>
  );
}

const ZOOM_MS = 650;
/** How much closer than the whole room the view may get. */
const ZOOM_MAX = 3.4;

/** How much closer again the view gets on the box while it is being worked on. */
const BOX_ZOOM = 1.9;
/** The panel covers the right of the room, so the box is held this far left of the middle, as a share of the width. */
const BOX_LEFT = 0.15;

/** Where the camera looks and how close, for the whole room, for one object in it, or (`close`) for the box on the packing table. */
function framing(focus: ObjectId | null, width: number, height: number, close = false): { at: [number, number, number]; zoom: number } {
  const whole = Math.min(width / VIEW_W, height / VIEW_H);
  if (!focus) return { at: TARGET, zoom: whole };
  if (close && focus === "table") {
    const zoom = Math.min(whole * ZOOM_MAX * BOX_ZOOM, Math.min(width, height) / 2.6);
    // Screen-right for this camera is (1, 0, -1): looking that way from the box puts the box left of the middle.
    const aside = (width * BOX_LEFT) / zoom / Math.SQRT2;
    return { at: [TABLE.at[0] - 0.2 + aside, TABLE_TOP + 0.2, TABLE.at[2] + 0.05 - aside], zoom };
  }
  const o = objectById(focus);
  const [w, h, d] = o.size;
  // Close enough that the object fills most of the view, with a little of the room around it.
  const reach = Math.hypot(w, h, d);
  return { at: [o.at[0], o.at[1] + h / 2, o.at[2]], zoom: Math.min(whole * ZOOM_MAX, Math.min(width, height) / (reach * 1.5)) };
}

/**
 * The camera never turns. With nothing open it holds the whole room; when an object's panel is
 * open it moves in over that object, and back out when the panel closes. Held still, it jumps.
 */
function Camera({ focus, still, close }: { focus: ObjectId | null; still: boolean; /** The box is being worked on: move in on it. Not with reduced motion. */ close: boolean }) {
  const get = useThree((s) => s.get);
  const size = useThree((s) => s.size);
  const now = useRef<{ at: [number, number, number]; zoom: number } | null>(null);
  const move = useRef<{ from: { at: [number, number, number]; zoom: number }; to: { at: [number, number, number]; zoom: number }; started: number } | null>(null);
  const place = (v: { at: [number, number, number]; zoom: number }) => {
    const { camera } = get();
    now.current = v;
    camera.position.set(v.at[0] + 60, v.at[1] + 60, v.at[2] + 60);
    (camera as OrthographicCamera).zoom = v.zoom;
    camera.lookAt(...v.at);
    camera.updateProjectionMatrix();
  };
  const looking = `${focus ?? "room"}${close && !still && focus === "table" ? ":box" : ""}`;
  // For a test: what the view is on. The room is pixels, so there is nothing else to read it from.
  useExposed("view", looking);
  const wasLooking = useRef(looking);
  useLayoutEffect(() => {
    const to = framing(focus, size.width, size.height, close && !still);
    // A new thing to look at is travelled to; a resized window, or reduced motion, is not.
    if (now.current && !still && wasLooking.current !== looking) move.current = { from: now.current, to, started: performance.now() };
    else if (move.current) move.current.to = to;
    else place(to);
    wasLooking.current = looking;
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `place` only reads refs and `get`
  }, [looking, still, size]);
  useFrame((state) => {
    const m = move.current;
    if (!m) return;
    const t = ease(Math.min(1, (performance.now() - m.started) / ZOOM_MS));
    place({ at: [mix(m.from.at[0], m.to.at[0], t), mix(m.from.at[1], m.to.at[1], t), mix(m.from.at[2], m.to.at[2], t)], zoom: mix(m.from.zoom, m.to.zoom, t) });
    if (t < 1) state.invalidate();
    else move.current = null;
  });
  return null;
}

/** Counts drawn frames on the canvas element, so a test can see that the room stops drawing when nothing changes. */
function Frames() {
  const drawn = useRef(0);
  useFrame(({ gl }) => {
    gl.domElement.dataset.frames = String(++drawn.current);
  });
  return null;
}

export default function GarageScene({ view, marked, focus, still, leaving, boxName = null, onMark, onOpen }: GarageSceneProps) {
  // What a form is putting in the room. The store only gives the box while the packing table is open, and the monitor while the workbench is.
  const draft = useDraft();
  const labels = useRef<HTMLDivElement | null>(null);
  const [hovered, setHovered] = useState<ObjectId | null>(null);
  const hover = (id: ObjectId | null) => {
    setHovered(id);
    onMark(id);
  };
  // Drawn on demand: anything the room is told from outside needs a new frame.
  useEffect(() => invalidate(), [view, marked, still]);

  return (
    <>
      <Canvas
        orthographic
        shadows
        frameloop="demand"
        dpr={[1, 2]}
        gl={{ antialias: true, powerPreference: "high-performance" }}
        camera={{ position: [TARGET[0] + 60, TARGET[1] + 60, TARGET[2] + 60], near: 1, far: 260, zoom: 40 }}
        style={{ cursor: hovered ? "pointer" : "default" }}
        onCreated={({ gl }) => {
          gl.domElement.dataset.testid = "garage-canvas";
        }}
      >
        {/* No background: the canvas is clear, and the page's own pale ground shows around the room. */}
        <Camera focus={focus} still={still} close={draft.box !== null} />
        <Frames />
        <Lights view={view} still={still} />
        <Room view={view} />
        <Glowing view={view} />
        <Alive view={view} />
        <Jar />
        <Monitor view={view} draft={draft.monitor} />
        <Shipping view={view} leaving={leaving} still={still} draft={draft.box} name={boxName} />
        {OBJECTS.map((o) => (
          <Hit key={o.id} object={o} marked={marked === o.id && focus !== o.id} hovered={hovered === o.id} labels={labels} onHover={hover} onOpen={onOpen} />
        ))}
      </Canvas>
      <div ref={labels} style={{ position: "absolute", inset: 0, pointerEvents: "none" }} />
    </>
  );
}
