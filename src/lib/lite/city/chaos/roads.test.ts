import { describe, expect, it } from "vitest";
import { buildCity, PITCH, ROAD } from "../layout";
import { makeVehicle, pose, turning } from "./agents";
import { buildRoads, HEAD, LANE, locate, opposite, REACH, type Dir } from "./roads";

const city = buildCity();
const roads = buildRoads(city);
/** How far a point is from the nearest road's centre line. */
const offRoad = (x: number, z: number) => {
  const off = (c: number) => Math.abs(c / PITCH - 0.5 - Math.round(c / PITCH - 0.5)) * PITCH;
  return Math.min(off(x), off(z));
};

describe("the road graph", () => {
  it("has an intersection wherever two roads cross, out past what the camera shows", () => {
    const crossings = roads.nodes.filter((n) => !n.mid);
    expect(crossings).toHaveLength((REACH * 2) ** 2);
    for (const n of crossings) expect(offRoad(n.x, n.z)).toBeCloseTo(0);
    expect(Math.max(...crossings.map((n) => n.x))).toBeCloseTo((REACH - 0.5) * PITCH);
  });

  it("gives every inner intersection four exits, and every lane a lane back the other way", () => {
    for (const n of roads.nodes) if (!n.mid && !n.outer) expect(n.exits.every((e) => e >= 0)).toBe(true);
    for (const e of roads.edges) {
      const back = roads.edges[e.reverse];
      expect([back.from, back.to, back.dir]).toEqual([e.to, e.from, opposite(e.dir)]);
    }
  });

  it("runs each lane beside its road's centre line, on the right", () => {
    for (const e of roads.edges) {
      const [a, b] = [roads.nodes[e.from], roads.nodes[e.to]];
      const [hx, hz] = HEAD[e.dir];
      expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeCloseTo(e.length);
      expect([(b.x - a.x) / e.length, (b.z - a.z) / e.length]).toEqual([expect.closeTo(hx), expect.closeTo(hz)]);
      expect(e.lane).toBe(e.park ? 0 : LANE);
      if (!e.park) expect(offRoad(a.x + (hx * e.length) / 2, a.z + (hz * e.length) / 2)).toBeCloseTo(0);
    }
  });

  it("lets only a park's own paths cross it, from the middle of one road to the middle of the next", () => {
    const paths = roads.edges.filter((e) => e.park);
    const parks = city.blocks.filter((b) => b.kind === "park" && Math.abs(b.i) < REACH && Math.abs(b.j) < REACH);
    expect(paths).toHaveLength(parks.length * 4);
    for (const e of paths) {
      const [a, b] = [roads.nodes[e.from], roads.nodes[e.to]];
      expect(a.mid && b.mid).toBe(true);
      expect(parks.some((p) => Math.hypot(p.x - (a.x + b.x) / 2, p.z - (a.z + b.z) / 2) < 0.01)).toBe(true);
    }
  });

  it("finds the lane a car from the layout is standing on", () => {
    const movers = city.cars.filter((c) => c.moving);
    expect(movers.length).toBeGreaterThan(5);
    for (const car of movers) {
      const dir = (car.alongX ? (car.dir === 1 ? 0 : 2) : car.dir === 1 ? 1 : 3) as Dir;
      const found = locate(roads, car.x, car.z, dir);
      expect(found).not.toBeNull();
      const v = makeVehicle(1, "civilian", "traffic", found!.edge, found!.s, dir, 0, 0);
      pose(roads, v);
      expect(Math.hypot(v.x - car.x, v.z - car.z)).toBeLessThan(0.05);
    }
    expect(locate(roads, 0, 0, 0)).toBeNull();
  });
});

describe("a vehicle on the graph", () => {
  it("moves without a jump along a lane, round a turn and onto the next lane, always on a road", () => {
    for (const first of roads.edges.filter((e) => !e.park && !roads.nodes[e.to].outer)) {
      for (const exit of roads.nodes[first.to].exits) {
        if (exit < 0 || roads.edges[exit].park) continue;
        const v = makeVehicle(1, "civilian", "traffic", first.id, 0, first.dir, 0, 0);
        v.next = exit;
        let last: [number, number] | null = null;
        for (let travelled = 0; travelled < first.length + roads.edges[exit].length; travelled += 0.05) {
          if (v.s >= roads.edges[v.edge].length) Object.assign(v, { s: v.s - roads.edges[v.edge].length, prev: roads.edges[v.edge].dir, edge: exit, next: -1 });
          pose(roads, v);
          // Checked by hand: a few hundred thousand `expect` calls take seconds.
          if (last && Math.hypot(v.x - last[0], v.z - last[1]) >= 0.12) throw new Error(`jumped on lane ${first.id} into ${exit} at ${v.s}`);
          if (offRoad(v.x, v.z) > ROAD / 2) throw new Error(`left the road on lane ${first.id} into ${exit} at ${v.s}`);
          last = [v.x, v.z];
          v.s += 0.05;
        }
      }
    }
  });

  it("faces the way it is going, and knows when it is turning", () => {
    const e = roads.edges.find((x) => x.dir === 1 && !x.park && roads.nodes[x.to].exits[0] >= 0)!;
    const v = makeVehicle(1, "civilian", "traffic", e.id, e.length / 2, e.dir, 0, 0);
    pose(roads, v);
    expect(v.yaw).toBeCloseTo(-Math.PI / 2);
    expect(turning(roads, v)).toBe(false);
    Object.assign(v, { s: e.length - 0.5, next: roads.nodes[e.to].exits[0] });
    expect(turning(roads, v)).toBe(true);
  });
});
