// The streets of the Fellows Lite city as a graph of one-way lanes, built from the layout. Pure: no
// three.js here. See openspec/changes/lite-city-chaos/design.md decision 2.
import { PITCH, ROAD, type City } from "../layout";

/** How far a lane sits from its road's centre line. Matches where layout.ts puts cars. */
export const LANE = 0.82;
/** Half a road's width: where a turn starts and ends, measured from the middle of an intersection. */
export const TURN = ROAD / 2;
/** How far from the middle of an intersection a waiting car stops, so its nose stays out of the cross traffic. */
export const CLEAR = TURN + 1;
/** Intersections run from road -REACH to road REACH - 1 on each axis: past what the camera shows, even in a very wide window. */
export const REACH = 6;

/** 0 is +x, 1 is +z, 2 is -x, 3 is -z. */
export type Dir = 0 | 1 | 2 | 3;
export const HEAD: readonly (readonly [number, number])[] = [[1, 0], [0, 1], [-1, 0], [0, -1]];
export const opposite = (d: Dir): Dir => ((d + 2) % 4) as Dir;

/**
 * A place where lanes meet. `u` and `v` count half blocks: an intersection has both odd, and a "mid"
 * node (where a park path meets the road beside it) has one even.
 */
export type RoadNode = { id: number; u: number; v: number; x: number; z: number; exits: [number, number, number, number]; outer: boolean; mid: boolean };
/** One lane from one node to the next. A park edge is a path across a park, which only a wanted car takes. */
export type Edge = { id: number; from: number; to: number; dir: Dir; length: number; lane: number; park: boolean; reverse: number };
export type Roads = { nodes: RoadNode[]; edges: Edge[] };

const key = (u: number, v: number) => `${u},${v}`;

export function buildRoads(city: City): Roads {
  const nodes: RoadNode[] = [];
  const at = new Map<string, number>();
  const edge = REACH * 2 - 1;
  const add = (u: number, v: number, mid: boolean) => {
    if (at.has(key(u, v))) return;
    at.set(key(u, v), nodes.length);
    nodes.push({ id: nodes.length, u, v, x: (u * PITCH) / 2, z: (v * PITCH) / 2, exits: [-1, -1, -1, -1], outer: !mid && (Math.abs(u) === edge || Math.abs(v) === edge), mid });
  };
  for (let v = -edge; v <= edge; v += 2) for (let u = -edge; u <= edge; u += 2) add(u, v, false);

  const parks = new Set<string>();
  for (const block of city.blocks) {
    if (block.kind !== "park" || Math.abs(block.i) >= REACH || Math.abs(block.j) >= REACH) continue;
    parks.add(key(block.i * 2, block.j * 2));
    for (const [du, dv] of HEAD) add(block.i * 2 + du, block.j * 2 + dv, true);
  }

  const edges: Edge[] = [];
  const join = (from: RoadNode, to: number, dir: Dir, length: number, park: boolean) => {
    from.exits[dir] = edges.length;
    edges.push({ id: edges.length, from: from.id, to, dir, length, lane: park ? 0 : LANE, park, reverse: -1 });
  };
  for (const node of nodes) {
    for (const dir of [0, 1, 2, 3] as Dir[]) {
      const [du, dv] = HEAD[dir];
      const one = at.get(key(node.u + du, node.v + dv));
      const two = at.get(key(node.u + du * 2, node.v + dv * 2));
      if (one !== undefined) join(node, one, dir, PITCH / 2, false);
      else if (node.mid && two !== undefined && parks.has(key(node.u + du, node.v + dv))) join(node, two, dir, PITCH, true);
      else if (!node.mid && two !== undefined) join(node, two, dir, PITCH, false);
    }
  }
  for (const e of edges) e.reverse = nodes[e.to].exits[opposite(e.dir)];
  return { nodes, edges };
}

/** The lane and the distance along it of a car standing at (x, z) and facing `dir`, or null if it is on no lane. */
export function locate(roads: Roads, x: number, z: number, dir: Dir): { edge: number; s: number } | null {
  const [hx, hz] = HEAD[dir];
  for (const e of roads.edges) {
    if (e.dir !== dir || e.park) continue;
    const from = roads.nodes[e.from];
    const [rx, rz] = [x - from.x, z - from.z];
    const s = rx * hx + rz * hz;
    const across = rx * -hz + rz * hx - e.lane;
    if (Math.abs(across) < 0.4 && s >= 0 && s < e.length) return { edge: e.id, s };
  }
  return null;
}

/** Steps along the grid between two nodes, in half blocks. */
export const gridDistance = (a: RoadNode, b: RoadNode) => Math.abs(a.u - b.u) + Math.abs(a.v - b.v);
