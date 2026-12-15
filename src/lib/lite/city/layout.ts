// The Fellows Lite city, as data. Pure: no three.js here, so it can be unit-tested and so the scene
// (src/components/lite/city) only has to draw what this describes. Everything except the four named
// buildings is scenery made from a seeded random, identical on every load.
// See openspec/changes/lite-city-shop/design.md decision 2.
import { PLACES, type PlaceId } from "./places";

/** A city block is BLOCK wide; roads between blocks are ROAD wide. World units. */
export const BLOCK = 10;
export const ROAD = 3.5;
export const PITCH = BLOCK + ROAD;
/** One storey. Building heights are whole storeys so window rows line up with roofs. */
export const FLOOR = 1.25;

export type FacadeStyle = 0 | 1 | 2 | 3;

/** A scenery building: a box standing at (x, z) on the ground, or on `y0` when it is a setback tier. */
export type Building = { x: number; z: number; w: number; d: number; h: number; y0: number; style: FacadeStyle; tint: number; roof: number; clutter: number };
export type Tree = { x: number; z: number; s: number; shade: 0 | 1 | 2 };
export type Car = { x: number; z: number; alongX: boolean; dir: 1 | -1; color: number; moving: boolean };
/** A flat rectangle painted on the road. */
export type Mark = { x: number; z: number; w: number; d: number };
export type BlockKind = "named" | "hero" | "park" | "low" | "built";
export type Block = { i: number; j: number; x: number; z: number; kind: BlockKind };

/** One of the four buildings that can be clicked. `block` is its grid cell. */
export type NamedSite = { id: PlaceId; block: [number, number]; x: number; z: number; w: number; d: number; h: number };

export type City = {
  blocks: Block[];
  buildings: Building[];
  trees: Tree[];
  cars: Car[];
  marks: Mark[];
  named: NamedSite[];
  /** The low building in the middle that carries the giant rooftop letters. */
  hero: { x: number; z: number; w: number; d: number; h: number };
};

// Seen from the fixed camera (looking down the -x-y-z diagonal), i - j runs left to right across the
// screen and i + j runs from the far side to the near side. The four named buildings sit at the
// points of a diamond around the middle so none hides another.
const NAMED_BLOCKS: Record<PlaceId, { block: [number, number]; w: number; d: number; floors: number }> = {
  yc: { block: [-1, -1], w: 6.5, d: 6.5, floors: 10 },
  facebook: { block: [-1, 1], w: 9, d: 7.5, floors: 5 },
  amazon: { block: [1, -1], w: 9, d: 8, floors: 4 },
  hq: { block: [1, 1], w: 7.5, d: 7.5, floors: 6 },
};

/** How far the generated city reaches, in blocks, along each screen axis. Wider than any viewport shows. */
const ACROSS = 7;
const FAR = -10;
const NEAR = 7;

export const TINTS = [0xf3ead8, 0xe6dfd3, 0xf6f3ec, 0xecdcc0, 0xdfe7ee, 0xf0ddd2, 0xe9e4da] as const;
export const ROOFS = [0xd8d4cb, 0xc8c2b6, 0xbfc3c6, 0xe2ded4, 0xb3ada1] as const;
export const CAR_COLORS = [0xf2f2ee, 0x2f3a45, 0xc9392f, 0x3a6ea5, 0xe9c33b, 0x8f979e, 0xffffff, 0x4d7a52] as const;

/** A small, fast seeded random (mulberry32): the same seed always builds the same city. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const key = (i: number, j: number) => `${i},${j}`;

export function buildCity(seed = 20261214): City {
  const rand = seeded(seed);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rand() * list.length)];
  const between = (lo: number, hi: number) => lo + rand() * (hi - lo);
  const whole = (lo: number, hi: number) => Math.floor(between(lo, hi + 1));

  const namedAt = new Map<string, PlaceId>();
  for (const place of PLACES) namedAt.set(key(...NAMED_BLOCKS[place.id].block), place.id);
  // Blocks just in front of a named building stay open or low, so the building is never hidden.
  const parks = new Set<string>();
  const low = new Set<string>();
  for (const { block: [i, j] } of Object.values(NAMED_BLOCKS)) {
    parks.add(key(i + 1, j + 1));
    low.add(key(i + 1, j));
    low.add(key(i, j + 1));
  }

  const named: NamedSite[] = PLACES.map((place) => {
    const spec = NAMED_BLOCKS[place.id];
    return { id: place.id, block: spec.block, x: spec.block[0] * PITCH, z: spec.block[1] * PITCH, w: spec.w, d: spec.d, h: spec.floors * FLOOR };
  });

  const blocks: Block[] = [];
  const buildings: Building[] = [];
  const trees: Tree[] = [];
  const cars: Car[] = [];
  const marks: Mark[] = [];

  const addBuilding = (x: number, z: number, w: number, d: number, floors: number) => {
    const style = ((): FacadeStyle => {
      const r = rand();
      return r < 0.34 ? 0 : r < 0.64 ? 1 : r < 0.9 ? 2 : 3;
    })();
    const tint = style === 3 ? 0xffffff : pick(TINTS);
    const roof = pick(ROOFS);
    const h = floors * FLOOR;
    buildings.push({ x, z, w, d, h, y0: 0, style, tint, roof, clutter: whole(0, 3) });
    // Taller buildings step back near the top, like the towers in the reference.
    if (floors >= 8 && w > 4.5 && d > 4.5 && rand() < 0.7) {
      const upper = whole(2, 4);
      buildings.push({ x, z, w: w - 1.6, d: d - 1.6, h: upper * FLOOR, y0: h, style, tint, roof, clutter: whole(0, 2) });
    }
  };

  const plantPark = (x: number, z: number, count: number, half: number) => {
    for (let n = 0; n < count; n++) trees.push({ x: x + between(-half, half), z: z + between(-half, half), s: between(0.8, 1.35), shade: whole(0, 2) as 0 | 1 | 2 });
  };

  for (let i = -12; i <= 12; i++) {
    for (let j = -12; j <= 12; j++) {
      if (Math.abs(i - j) > ACROSS || i + j < FAR || i + j > NEAR) continue;
      const x = i * PITCH;
      const z = j * PITCH;
      const k = key(i, j);
      const front = i + j;
      const kind: BlockKind = namedAt.has(k) ? "named" : i === 0 && j === 0 ? "hero" : parks.has(k) ? "park" : low.has(k) ? "low" : rand() < 0.07 ? "park" : "built";
      blocks.push({ i, j, x, z, kind });

      if (kind === "park") plantPark(x, z, whole(12, 18), BLOCK / 2 - 1.2);
      if (kind === "named") {
        // A few trees in the corners of a named block, clear of the building.
        for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
          if (rand() < 0.6) trees.push({ x: x + sx * (BLOCK / 2 - 0.7), z: z + sz * (BLOCK / 2 - 0.7), s: between(0.7, 1), shade: whole(0, 2) as 0 | 1 | 2 });
        }
      }
      if (kind === "built" || kind === "low") {
        // The city is lowest at the front and tallest at the back, so the skyline rises away from the camera.
        const [lo, hi] = kind === "low" ? [1, 2] : front >= 4 ? [1, 3] : front >= 2 ? [2, 5] : front >= -2 ? [3, 9] : [5, 13];
        const inner = BLOCK - 1.6;
        const half = (inner - 0.5) / 2;
        const off = half / 2 + 0.25;
        const r = rand();
        if (r < 0.26) {
          addBuilding(x, z, inner, inner, whole(lo, hi));
        } else if (r < 0.48) {
          addBuilding(x - off, z, half, inner, whole(lo, hi));
          addBuilding(x + off, z, half, inner, whole(lo, hi));
        } else if (r < 0.7) {
          addBuilding(x, z - off, inner, half, whole(lo, hi));
          addBuilding(x, z + off, inner, half, whole(lo, hi));
        } else {
          // Four lots; one is sometimes left as a pocket plaza with trees.
          const plaza = rand() < 0.45 ? whole(0, 3) : -1;
          [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz], n) => {
            if (n === plaza) plantPark(x + sx * off, z + sz * off, whole(3, 5), half / 2 - 0.5);
            else addBuilding(x + sx * off, z + sz * off, half, half, whole(lo, hi));
          });
        }
        // Street trees along the near kerbs.
        for (let t = -3; t <= 3; t += 2) {
          if (rand() < 0.5) trees.push({ x: x + t * 1.25, z: z + BLOCK / 2 - 0.42, s: between(0.55, 0.8), shade: whole(0, 2) as 0 | 1 | 2 });
          if (rand() < 0.5) trees.push({ x: x + BLOCK / 2 - 0.42, z: z + t * 1.25, s: between(0.55, 0.8), shade: whole(0, 2) as 0 | 1 | 2 });
        }
      }

      // The roads on this block's near sides: a dashed centre line, parked and passing cars, and a
      // zebra crossing where each road meets the corner.
      const roadX = x + PITCH / 2;
      const roadZ = z + PITCH / 2;
      for (let n = -2; n <= 2; n++) {
        marks.push({ x: x + n * 2, z: roadZ, w: 1.1, d: 0.14 });
        marks.push({ x: roadX, z: z + n * 2, w: 0.14, d: 1.1 });
      }
      for (let n = -2; n <= 2; n++) {
        marks.push({ x: x + BLOCK / 2 - 0.75, z: roadZ + n * 0.55, w: 1.1, d: 0.26 });
        marks.push({ x: roadX + n * 0.55, z: z + BLOCK / 2 - 0.75, w: 0.26, d: 1.1 });
      }
      const central = Math.abs(i) <= 2 && Math.abs(j) <= 2;
      for (const dir of [1, -1] as const) {
        if (rand() < 0.42) cars.push({ x: x + between(-3.5, 3.5), z: roadZ + dir * 0.82, alongX: true, dir, color: pick(CAR_COLORS), moving: central && rand() < 0.35 });
        if (rand() < 0.42) cars.push({ x: roadX - dir * 0.82, z: z + between(-3.5, 3.5), alongX: false, dir, color: pick(CAR_COLORS), moving: central && rand() < 0.35 });
      }
    }
  }

  return { blocks, buildings, trees, cars, marks, named, hero: { x: 0, z: 0, w: 9.2, d: 9.2, h: 3 * FLOOR } };
}
