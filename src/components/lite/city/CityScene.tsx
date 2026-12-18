"use client";

import { Html } from "@react-three/drei";
import { Canvas, invalidate, useFrame, useThree } from "@react-three/fiber";
import { EffectComposer, N8AO, ToneMapping } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  BackSide,
  BoxGeometry,
  Color,
  CylinderGeometry,
  IcosahedronGeometry,
  type InstancedMesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  type Group,
  type OrthographicCamera,
  Vector3,
} from "three";
import { TextGeometry } from "three/addons/geometries/TextGeometry.js";
import { FontLoader } from "three/addons/loaders/FontLoader.js";
// Vendored from three.js examples/fonts (the npm package no longer ships them). Licence alongside.
import helvetiker from "./font/helvetiker_bold.typeface.json";
import { BLOCK, buildCity, FLOOR, seeded, type City, type FacadeStyle, type NamedSite } from "@/lib/lite/city/layout";
import { OPENING_SOON, placeById, type PlaceId } from "@/lib/lite/city/places";
import { COVER_FADE_MS, ENTERED_KEY, useEnterPlace } from "../TransitionCover";
import type { Spot } from "./frame";
import { Mesher } from "./mesher";
import { Streets, type Base, type StreetsControl } from "./Streets";
import { facadeTexture, TILE_U } from "./textures";

// The Fellows Lite city: a fixed isometric view of a low-poly town whose four named buildings are
// the dashboard's navigation. Built entirely from code (no model files). Loaded only when the gate
// in ./gate.ts passes. See openspec/changes/lite-city-shop/design.md decisions 2 to 4.

const ASPHALT = 0x545a61;
const PAVING = 0xd3d0c8;
const PLAZA = 0xe1ddd3;
const GRASS = 0x7db35c;
const MARK = 0xf3f2ea;
const GREENS = [0x4f9a4a, 0x67ad52, 0x3f8748];
/** Lit accent colours, one per named building. Original signage, not anyone's logo. */
const ACCENT: Record<PlaceId, number> = { facebook: 0x2f6fed, amazon: 0xf2a81d, hq: 0xe2502a, yc: 0xe8813a };

/** Going in: how long the view takes to close on a building, and how far it zooms. */
export const ENTER_MS = 600;
const ENTER_ZOOM = 3.4;
/** Coming back: how long the view takes to pull back out. */
const RETURN_MS = 500;
const SHAKE_MS = 320;
/** The world width and height the camera always keeps in view, whatever the canvas shape. */
const VIEW_W = 61;
const VIEW_H = 46;
const TARGET: [number, number, number] = [0, 4.5, 0];

const font = new FontLoader().parse(helvetiker as unknown as Parameters<FontLoader["parse"]>[0]);

const shade = (hex: number, by: number) => new Color(hex).multiplyScalar(by).getHex();

// ---------- scenery: everything that can't be clicked, merged into a few meshes ----------

function buildScenery(city: City) {
  const walls = [new Mesher(), new Mesher(), new Mesher(), new Mesher()];
  const solids = new Mesher();
  const rand = seeded(99);

  for (const block of city.blocks) {
    const top = block.kind === "named" || block.kind === "hero" ? PLAZA : PAVING;
    solids.box(block.x, 0, block.z, BLOCK, 0.14, BLOCK, shade(PAVING, 0.86), top);
    if (block.kind === "park") {
      solids.box(block.x, 0.14, block.z, BLOCK - 1.1, 0.06, BLOCK - 1.1, shade(GRASS, 0.8), GRASS);
      // Two paths crossing the park.
      solids.top(block.x, 0.205, block.z, BLOCK - 1.1, 0.7, PLAZA);
      solids.top(block.x, 0.205, block.z, 0.7, BLOCK - 1.1, PLAZA);
    }
  }
  for (const m of city.marks) solids.top(m.x, 0.012, m.z, m.w, m.d, MARK);

  for (const b of city.buildings) {
    const top = b.y0 + b.h;
    walls[b.style].walls(b.x, b.y0, b.z, b.w, b.h, b.d, b.tint, TILE_U, FLOOR);
    if (b.y0 === 0) solids.box(b.x, 0.14, b.z, b.w + 0.14, 0.34, b.d + 0.14, shade(b.tint, 0.62));
    // Cornice, roof and a parapet rim: the thin bright edges are what make a plain box read as a building.
    solids.box(b.x, top, b.z, b.w + 0.18, 0.13, b.d + 0.18, shade(b.tint, 1.04), b.roof);
    const rim = shade(b.tint, 0.94);
    solids.box(b.x, top + 0.13, b.z - b.d / 2 + 0.07, b.w + 0.1, 0.26, 0.16, rim);
    solids.box(b.x, top + 0.13, b.z + b.d / 2 - 0.07, b.w + 0.1, 0.26, 0.16, rim);
    solids.box(b.x - b.w / 2 + 0.07, top + 0.13, b.z, 0.16, 0.26, b.d - 0.2, rim);
    solids.box(b.x + b.w / 2 - 0.07, top + 0.13, b.z, 0.16, 0.26, b.d - 0.2, rim);
    // Rooftop plant: air handlers, a stair bulkhead.
    for (let n = 0; n < b.clutter; n++) {
      const [cw, cd] = [0.7 + rand() * 0.7, 0.6 + rand() * 0.6];
      const cx = b.x + (rand() - 0.5) * Math.max(0, b.w - cw - 1);
      const cz = b.z + (rand() - 0.5) * Math.max(0, b.d - cd - 1);
      if (n === 0 && b.w > 3) solids.box(cx, top + 0.13, cz, 1.4, 0.9, 1.1, shade(b.tint, 0.9), b.roof);
      else solids.box(cx, top + 0.13, cz, cw, 0.42, cd, 0xdadcdd, 0xc3c6c8);
    }
  }

  for (const car of city.cars) if (!car.moving) addCar(solids, car.x, car.z, car.alongX, car.color);

  return { walls: walls.map((w) => w.geometry()), solids: solids.geometry() };
}

function addCar(m: Mesher, x: number, z: number, alongX: boolean, color: number) {
  const [l, w] = alongX ? [1.9, 0.92] : [0.92, 1.9];
  const [cl, cw] = alongX ? [1.0, 0.84] : [0.84, 1.0];
  m.box(x, 0.02, z, l * 0.92, 0.16, w * 0.92, 0x23272b);
  m.box(x, 0.16, z, l, 0.36, w, color);
  m.box(x, 0.52, z, cl, 0.3, cw, 0x2c3a47, shade(color, 0.92));
}

function Scenery({ city }: { city: City }) {
  const geometry = useMemo(() => buildScenery(city), [city]);
  const wallMaterials = useMemo(
    () => ([0, 1, 2, 3] as FacadeStyle[]).map((s) => new MeshStandardMaterial({ map: facadeTexture(s), vertexColors: true, roughness: 0.82, metalness: 0.02 })),
    [],
  );
  const solid = useMemo(() => new MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }), []);
  useEffect(
    () => () => {
      geometry.walls.forEach((g) => g.dispose());
      geometry.solids.dispose();
    },
    [geometry],
  );
  return (
    <>
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[520, 520]} />
        <meshStandardMaterial color={ASPHALT} roughness={0.96} />
      </mesh>
      {geometry.walls.map((g, s) => (
        <mesh key={s} geometry={g} material={wallMaterials[s]} castShadow receiveShadow />
      ))}
      <mesh geometry={geometry.solids} material={solid} castShadow receiveShadow />
    </>
  );
}

function Trees({ city }: { city: City }) {
  const trunks = useRef<InstancedMesh>(null);
  const crowns = useRef<InstancedMesh>(null);
  const count = city.trees.length;
  const trunk = useMemo(() => new CylinderGeometry(0.09, 0.13, 0.7, 5), []);
  const crown = useMemo(() => new IcosahedronGeometry(0.62, 0), []);
  useLayoutEffect(() => {
    const dummy = new Object3D();
    const color = new Color();
    const rand = seeded(5);
    city.trees.forEach((t, n) => {
      dummy.rotation.set(0, 0, 0);
      dummy.position.set(t.x, 0.14 + 0.35 * t.s, t.z);
      dummy.scale.setScalar(t.s);
      dummy.updateMatrix();
      trunks.current!.setMatrixAt(n, dummy.matrix);
      // Two lumps per tree: a big one and a smaller one off to the side, each turned at random.
      for (let k = 0; k < 2; k++) {
        const s = t.s * (k ? 0.68 : 1);
        dummy.position.set(t.x + (k ? (rand() - 0.5) * 0.7 * t.s : 0), 0.14 + (k ? 1.42 : 1.05) * t.s, t.z + (k ? (rand() - 0.5) * 0.7 * t.s : 0));
        dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
        dummy.scale.set(s, s * 1.12, s);
        dummy.updateMatrix();
        crowns.current!.setMatrixAt(n * 2 + k, dummy.matrix);
        crowns.current!.setColorAt(n * 2 + k, color.set(GREENS[(t.shade + k) % 3]));
      }
    });
    trunks.current!.instanceMatrix.needsUpdate = true;
    crowns.current!.instanceMatrix.needsUpdate = true;
    crowns.current!.instanceColor!.needsUpdate = true;
  }, [city]);
  return (
    <>
      <instancedMesh ref={trunks} args={[trunk, undefined, count]} castShadow>
        <meshStandardMaterial color={0x7a5a3c} roughness={1} />
      </instancedMesh>
      <instancedMesh ref={crowns} args={[crown, undefined, count * 2]} castShadow receiveShadow>
        <meshStandardMaterial flatShading roughness={0.95} />
      </instancedMesh>
    </>
  );
}

// ---------- lettering ----------

/** Extruded letters, centred on their own middle. Bright faces, darker sides. */
function Letters({ text, size, depth, color, side, ...props }: { text: string; size: number; depth: number; color: number; side?: number } & Omit<React.ComponentProps<"mesh">, "children">) {
  const geometry = useMemo(() => {
    const g = new TextGeometry(text, { font, size, depth, curveSegments: 5, bevelEnabled: false });
    g.computeBoundingBox();
    const b = g.boundingBox!;
    g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, 0);
    return g;
  }, [text, size, depth]);
  const materials = useMemo(
    () => [new MeshStandardMaterial({ color, roughness: 0.55, emissive: color, emissiveIntensity: 0.22 }), new MeshStandardMaterial({ color: side ?? shade(color, 0.55), roughness: 0.8 })],
    [color, side],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh geometry={geometry} material={materials} castShadow receiveShadow {...props} />;
}

// ---------- the four named buildings ----------

type Hover = {
  hovered: PlaceId | null;
  /** The building the tour is pointing at. */
  highlight: PlaceId | null;
  onHover: (id: PlaceId | null) => void;
  onSelect: (id: PlaceId) => void;
  /** Until when (performance.now) the padlock on a locked building shakes. */
  shakeUntil: RefObject<number>;
  /** Where hover labels go: a layer above the streets, so no car drives over one. */
  labels: RefObject<HTMLDivElement | null>;
};

/** A box added to a building's own mesh: centre x, base y, centre z, width, height, depth, colour. */
type Extra = [number, number, number, number, number, number, number];

/** Walls with windows, a roof and a parapet, plus any fixed extras, as two meshes. */
function Shell({ w, d, h, style, tint, roof, extras = [] }: { w: number; d: number; h: number; style: FacadeStyle; tint: number; roof: number; extras?: Extra[] }) {
  const { walls, solids } = useMemo(() => {
    const wm = new Mesher();
    const sm = new Mesher();
    wm.walls(0, 0, 0, w, h, d, tint, TILE_U, FLOOR);
    sm.box(0, 0.14, 0, w + 0.16, 0.4, d + 0.16, shade(tint, 0.6));
    sm.box(0, h, 0, w + 0.22, 0.16, d + 0.22, shade(tint, 1.05), roof);
    const rim = shade(tint, 0.95);
    sm.box(0, h + 0.16, -d / 2 + 0.08, w + 0.12, 0.3, 0.18, rim);
    sm.box(0, h + 0.16, d / 2 - 0.08, w + 0.12, 0.3, 0.18, rim);
    sm.box(-w / 2 + 0.08, h + 0.16, 0, 0.18, 0.3, d - 0.2, rim);
    sm.box(w / 2 - 0.08, h + 0.16, 0, 0.18, 0.3, d - 0.2, rim);
    for (const [x, y0, z, ew, eh, ed, color] of extras) sm.box(x, y0, z, ew, eh, ed, color);
    return { walls: wm.geometry(), solids: sm.geometry() };
    // `extras` is rebuilt on every render but only ever depends on the building's size.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w, d, h, tint, roof]);
  const map = useMemo(() => facadeTexture(style), [style]);
  useEffect(
    () => () => {
      walls.dispose();
      solids.dispose();
      map.dispose();
    },
    [walls, solids, map],
  );
  return (
    <>
      <mesh geometry={walls} castShadow receiveShadow>
        <meshStandardMaterial map={map} vertexColors roughness={0.8} />
      </mesh>
      <mesh geometry={solids} castShadow receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.85} />
      </mesh>
    </>
  );
}

function Box({ size, color, ...props }: { size: [number, number, number]; color: number } & Omit<React.ComponentProps<"mesh">, "children">) {
  return (
    <mesh castShadow receiveShadow {...props}>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} roughness={0.8} />
    </mesh>
  );
}

/** One clickable building: its hit area, hover outline and label, around whatever it looks like. */
function Named({ site, hover, top, children }: { site: NamedSite; hover: Hover; top: number; children: React.ReactNode }) {
  const place = placeById(site.id);
  const hovered = hover.hovered === site.id;
  const lit = hovered || hover.highlight === site.id;
  const hull = useMemo(() => new BoxGeometry(site.w + 0.7, site.h + 0.7, site.d + 0.7), [site]);
  const outline = useMemo(() => new MeshBasicMaterial({ color: ACCENT[site.id], side: BackSide }), [site.id]);
  return (
    <group position={[site.x, 0, site.z]}>
      {children}
      <mesh geometry={hull} material={outline} position={[0, site.h / 2 + 0.1, 0]} visible={lit} />
      {/* The hit area. Not drawn (R3F still raycasts it), so it costs no draw call and stays out of the occlusion pass. */}
      <mesh
        visible={false}
        position={[0, top / 2, 0]}
        onPointerOver={(e) => {
          e.stopPropagation();
          hover.onHover(site.id);
        }}
        onPointerOut={() => hover.onHover(null)}
        onClick={(e) => {
          e.stopPropagation();
          hover.onSelect(site.id);
        }}
      >
        <boxGeometry args={[site.w + 0.8, top, site.d + 0.8]} />
      </mesh>
      {hovered && (
        <Html position={[0, top + 1.4, 0]} center zIndexRange={[20, 0]} wrapperClass="city-tag-wrap" portal={hover.labels as RefObject<HTMLElement>}>
          <span className={place.href ? "city-tag" : "city-tag locked"} data-testid="city-tag">
            {place.href ? place.label : OPENING_SOON}
          </span>
        </Html>
      )}
    </group>
  );
}

function Facebook({ site, hover }: { site: NamedSite; hover: Hover }) {
  const { w, d, h } = site;
  const roofTop = h + 0.46;
  return (
    <Named site={site} hover={hover} top={h + 3.4}>
      <Shell
        w={w}
        d={d}
        h={h}
        style={2}
        tint={0xe9f0f8}
        roof={0xd9dde0}
        extras={[
          // A blue hoarding along the lit front edge of the roof; the name is lettered on it in white.
          [0, roofTop, d / 2 - 0.55, w - 0.4, 2.3, 0.5, ACCENT.facebook],
          [-2, h + 0.3, -1.2, 2.2, 0.5, 1.6, 0xdadcdd],
          [2.4, h + 0.3, -1.6, 1.2, 1, 1.2, 0xcfd3d6],
        ]}
      />
      <Letters text="facebook" size={1.15} depth={0.22} color={0xffffff} side={0xc9d8f5} position={[0, roofTop + 0.52, d / 2 - 0.3]} />
    </Named>
  );
}

function Amazon({ site, hover }: { site: NamedSite; hover: Hover }) {
  const { w, d, h } = site;
  const bays = [-2.7, 0, 2.7];
  return (
    <Named site={site} hover={hover} top={h + 3}>
      <Shell
        w={w}
        d={d}
        h={h}
        style={1}
        tint={0xe7d2ad}
        roof={0xcbc5b8}
        extras={[
          // A dark band round the top of the warehouse with the name on it, and a yellow stripe under it.
          [0, h - 1.7, 0, w + 0.3, 1.9, d + 0.3, 0x27313d],
          [0, h - 1.97, 0, w + 0.36, 0.22, d + 0.36, ACCENT.amazon],
          // Roof lights.
          ...bays.map((x): Extra => [x, h + 0.21, 0, 1.5, 0.3, d - 2.4, 0x9fc3dc]),
          // Loading bays on the lit side, with vans backed up to them.
          ...bays.flatMap((x): Extra[] => [
            [x, 0.25, d / 2 + 0.08, 1.7, 1.7, 0.12, 0x3a4652],
            [x, 0.3, d / 2 + 1.75, 1.2, 1.15, 2.3, 0xf4f3ee],
            [x, 0.34, d / 2 + 1.75, 1.25, 0.22, 2.35, ACCENT.amazon],
          ]),
        ]}
      />
      <Letters text="amazon" size={1.3} depth={0.2} color={0xffffff} side={0xb9c0c8} position={[0, h - 1.42, d / 2 + 0.15]} />
    </Named>
  );
}

function Hq({ site, hover }: { site: NamedSite; hover: Hover }) {
  const { w, d, h } = site;
  return (
    <Named site={site} hover={hover} top={h + 4.6}>
      <Shell
        w={w}
        d={d}
        h={h}
        style={0}
        tint={0xf6ecd9}
        roof={0xdcd6ca}
        extras={[
          // A flagpole and flag, an awning and a door.
          [w / 2 - 0.8, h + 0.4, -d / 2 + 0.8, 0.12, 4, 0.12, 0xe8e8e4],
          [w / 2 - 1.7, h + 3.35, -d / 2 + 0.8, 1.7, 1, 0.06, ACCENT.hq],
          [0, 1.62, d / 2 + 0.5, 2.6, 0.16, 1, ACCENT.hq],
          [0, 0.18, d / 2 + 0.06, 1.5, 1.45, 0.1, 0x3c4a57],
        ]}
      />
      {/* Free-standing letters on the roof. */}
      <Letters text="HQ" size={2.3} depth={0.55} color={ACCENT.hq} position={[-0.7, h + 0.46, d / 2 - 0.95]} />
    </Named>
  );
}

function Yc({ site, hover }: { site: NamedSite; hover: Hover }) {
  const { w, d, h } = site;
  const lock = h + 5.1;
  const padlock = useRef<Group>(null);
  // Clicking the locked building rattles its padlock instead of going anywhere.
  useFrame((state) => {
    if (!padlock.current) return;
    const left = hover.shakeUntil.current - performance.now();
    padlock.current.rotation.z = left > 0 ? Math.sin(left / 22) * 0.28 * (left / SHAKE_MS) : 0;
    if (left > 0) state.invalidate();
  });
  return (
    <Named site={site} hover={hover} top={h + 6.4}>
      {/* Locked: the tower is greyed out, with hoarding round its door and a padlock hanging over it. */}
      <Shell
        w={w}
        d={d}
        h={h}
        style={1}
        tint={0xc9ccce}
        roof={0xb9bcbe}
        extras={[
          [0, h + 0.46, 0, 3.2, 3.2, 3.2, shade(ACCENT.yc, 0.9)],
          ...[-2, 0, 2].map((x): Extra => [x, 0.15, d / 2 + 1, 1.7, 0.9, 0.12, x ? 0xf2f0ea : ACCENT.yc]),
        ]}
      />
      <Letters text="YC" size={1.7} depth={0.16} color={0xffffff} side={0xe7d3c3} position={[0, h + 1.2, 1.6]} />
      <group ref={padlock} position={[0, lock, 0]} rotation-y={Math.PI / 4} scale={1.5}>
        <Box size={[1.5, 1.2, 0.6]} color={0xe6b23c} />
        <mesh position={[0, 0.6, 0]} castShadow>
          <torusGeometry args={[0.46, 0.13, 6, 14, Math.PI]} />
          <meshStandardMaterial color={0x9aa1a8} roughness={0.5} metalness={0.3} />
        </mesh>
        <Box size={[0.22, 0.4, 0.64]} color={0x5b4718} position={[0, -0.05, 0]} />
      </group>
    </Named>
  );
}

/** The low building in the middle, with the program's name lying across its roof. */
function Hero({ city }: { city: City }) {
  const { w, d, h } = city.hero;
  return (
    <group position={[city.hero.x, 0, city.hero.z]}>
      <Shell w={w} d={d} h={h} style={2} tint={0xf4f1ea} roof={0xe6e2d8} />
      <Letters text="FELLOWS" size={1.62} depth={1.3} color={ACCENT.hq} side={0x3a1c12} rotation-x={-Math.PI / 2} position={[0, h + 0.3, -0.35]} />
      <Letters text="LITE" size={1.62} depth={1.3} color={ACCENT.hq} side={0x3a1c12} rotation-x={-Math.PI / 2} position={[0, h + 0.3, 2.75]} />
    </group>
  );
}

/** A camera move: from one look-at point and zoom factor to another. Zoom is a multiple of the default view. */
type Move = { from: [number, number, number, number]; to: [number, number, number, number]; start: number; ms: number };
const HOME: [number, number, number, number] = [...TARGET, 1];
/** The point and zoom that fill the view with a building. */
const closeUp = (site: NamedSite): [number, number, number, number] => [site.x, site.h * 0.55, site.z, ENTER_ZOOM];
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/**
 * Keeps the same piece of the city in view whatever shape the canvas is, and plays the one kind of
 * camera move there is: closing on a building or pulling back from it. Frames are drawn only while
 * a move is running.
 */
function Rig({ move, initial, onMove }: { move: RefObject<Move | null>; initial: [number, number, number, number]; onMove: () => void }) {
  const get = useThree((s) => s.get);
  const size = useThree((s) => s.size);
  const at = useRef(initial);
  const apply = useCallback(() => {
    const { camera, size: canvas } = get();
    const [x, y, z, zoom] = at.current;
    camera.position.set(x + 110, y + 110, z + 110);
    (camera as OrthographicCamera).zoom = Math.min(canvas.width / VIEW_W, canvas.height / VIEW_H) * zoom;
    camera.lookAt(x, y, z);
    camera.updateProjectionMatrix();
    // The streets are drawn on their own canvas and have to follow.
    onMove();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onMove only reads a ref
  }, [get]);
  useLayoutEffect(() => {
    apply();
    invalidate();
  }, [apply, size]);
  const finished = useRef<Move | null>(null);
  useFrame((state) => {
    const m = move.current;
    if (!m || m === finished.current) return;
    const t = Math.min(1, Math.max(0, (performance.now() - m.start) / m.ms));
    const k = ease(t);
    at.current = m.from.map((v, i) => v + (m.to[i] - v) * k) as [number, number, number, number];
    apply();
    if (t < 1) state.invalidate();
    // A finished close-up stays where it is: the page is about to change underneath it.
    else finished.current = m;
  });
  return null;
}

/** Tells the page the city's first frames are on screen, so the still picture can fade away. */
function Ready({ onReady }: { onReady: () => void }) {
  const frames = useRef(0);
  useFrame((state) => {
    frames.current += 1;
    // The first frame compiles every shader; the second is the first one that is quick to show.
    if (frames.current === 1) state.invalidate();
    if (frames.current === 2) onReady();
  });
  return null;
}

/** Reports where the tour's building is on screen: a circle that holds all of it, sign included. */
function SpotOn({ site, onSpot }: { site: NamedSite | null; onSpot: (spot: Spot | null) => void }) {
  const get = useThree((s) => s.get);
  const size = useThree((s) => s.size);
  useLayoutEffect(() => {
    if (!site) return onSpot(null);
    const { camera } = get();
    camera.updateMatrixWorld();
    const point = new Vector3();
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const dx of [-0.5, 0.5])
      for (const dz of [-0.5, 0.5])
        for (const y of [0, site.h + SIGN_ROOM]) {
          point.set(site.x + dx * site.w, y, site.z + dz * site.d).project(camera);
          const [px, py] = [((point.x + 1) / 2) * size.width, ((1 - point.y) / 2) * size.height];
          [x0, y0, x1, y1] = [Math.min(x0, px), Math.min(y0, py), Math.max(x1, px), Math.max(y1, py)];
        }
    onSpot({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, r: Math.max(x1 - x0, y1 - y0) / 2 + 12, width: size.width });
  }, [site, size, get, onSpot]);
  return null;
}
/** Height above a building's roof that its sign or padlock takes. */
const SIGN_ROOM = 5;

const BUILDINGS: Record<PlaceId, (props: { site: NamedSite; hover: Hover }) => React.ReactNode> = { facebook: Facebook, amazon: Amazon, hq: Hq, yc: Yc };

export default function CityScene({
  onReady,
  highlight = null,
  onSpot,
}: {
  onReady: () => void;
  highlight?: PlaceId | null;
  onSpot?: (spot: Spot | null) => void;
}) {
  const router = useRouter();
  const enter = useEnterPlace();
  const city = useMemo(() => buildCity(), []);
  const shakeUntil = useRef(0);
  // Back from a building entered from here: start close to it and pull back out.
  const move = useRef<Move | null>(null);
  const [cameFrom] = useState(() => {
    const id = window.sessionStorage.getItem(ENTERED_KEY);
    window.sessionStorage.removeItem(ENTERED_KEY);
    return city.named.find((n) => n.id === id) ?? null;
  });
  const entering = useRef(false);
  const [hovered, setHovered] = useState<PlaceId | null>(null);
  const [occlusion, setOcclusion] = useState(true);
  const streets = useRef<StreetsControl | null>(null);
  const labels = useRef<HTMLDivElement | null>(null);
  // The city's own canvas and camera, once there are any: the streets are laid over them.
  const [base, setBase] = useState<Base | null>(null);
  const hover: Hover = {
    hovered,
    highlight,
    shakeUntil,
    labels,
    onHover: (id) => {
      if (entering.current) return;
      setHovered(id);
      // Warm the page a building leads to as soon as the pointer is on it.
      const href = id && placeById(id).href;
      if (href) router.prefetch(href);
    },
    onSelect: (id) => {
      if (entering.current) return;
      // On the tour only the building it points at can be entered.
      if (highlight && id !== highlight) return;
      const { href } = placeById(id);
      if (!href) {
        // A locked building goes nowhere: its padlock rattles and its "opening soon" label shows.
        shakeUntil.current = performance.now() + SHAKE_MS;
        setHovered(id);
        invalidate();
        return;
      }
      // Go inside: the view closes on the building, the cover comes down over the end of the move, the page opens.
      entering.current = true;
      setHovered(null);
      window.sessionStorage.setItem(ENTERED_KEY, id);
      move.current = { from: HOME, to: closeUp(city.named.find((n) => n.id === id)!), start: performance.now(), ms: ENTER_MS };
      invalidate();
      if (enter) enter(id, { delay: ENTER_MS - COVER_FADE_MS });
      else setTimeout(() => router.push(href), ENTER_MS);
    },
  };
  const hoveredPlace = hovered ? placeById(hovered) : null;

  return (
    <>
      <Canvas
        orthographic
        shadows
        frameloop="demand"
        dpr={[1, 2]}
        gl={{ antialias: true, powerPreference: "high-performance" }}
        camera={{ position: [TARGET[0] + 110, TARGET[1] + 110, TARGET[2] + 110], near: 1, far: 520, zoom: 20 }}
        style={{ cursor: hoveredPlace ? (hoveredPlace.href ? "pointer" : "not-allowed") : "default", touchAction: "auto" }}
        // A click on anything but a named building goes to the streets: it may have landed on a car.
        onPointerMissed={(e) => streets.current?.pick(e.clientX, e.clientY)}
        onCreated={({ gl, camera }) => {
          gl.domElement.dataset.testid = "city-canvas";
          setBase({ canvas: gl.domElement, camera: camera as OrthographicCamera });
          if (cameFrom) move.current = { from: closeUp(cameFrom), to: HOME, start: performance.now() + 120, ms: RETURN_MS };
        }}
      >
        <color attach="background" args={[ASPHALT]} />
        <Rig move={move} initial={cameFrom ? closeUp(cameFrom) : HOME} onMove={() => streets.current?.redraw()} />
        <Ready onReady={onReady} />
        {onSpot && <SpotOn site={city.named.find((n) => n.id === highlight) ?? null} onSpot={onSpot} />}
        <hemisphereLight args={[0xeef4ff, 0xd0c4ae, 1.75]} />
        <directionalLight position={[10, 82, 60]} intensity={2.7} color={0xfff1de} castShadow shadow-mapSize={[4096, 4096]} shadow-bias={-0.0004} shadow-normalBias={0.05}>
          <orthographicCamera attach="shadow-camera" args={[-85, 85, 85, -85, 1, 280]} />
        </directionalLight>
        <Scenery city={city} />
        <Trees city={city} />
        <Hero city={city} />
        {city.named.map((site) => {
          const Building = BUILDINGS[site.id];
          return <Building key={site.id} site={site} hover={hover} />;
        })}
        {/* Soft contact shadows where buildings meet the ground and each other. Tone mapping runs last. */}
        <EffectComposer multisampling={4} enableNormalPass={false}>
          {occlusion ? <N8AO aoRadius={2.4} intensity={2.6} distanceFalloff={1} quality="medium" color="#2a2f3a" /> : <></>}
          <ToneMapping mode={ToneMappingMode.NEUTRAL} />
        </EffectComposer>
      </Canvas>
      {/* What moves in the streets, on a canvas of its own over the city: drawing it never draws the city again. */}
      {base && <Streets city={city} base={base} touring={highlight !== null} entering={entering} ref={streets} onQuality={() => setOcclusion(false)} />}
      <div ref={labels} style={{ position: "absolute", inset: 0, pointerEvents: "none" }} />
    </>
  );
}
