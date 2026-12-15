import { describe, expect, it } from "vitest";
import { buildCity, PITCH, ROAD, seeded } from "../layout";
import { KINDS, nearestCivilian } from "./agents";
import { CALM, FIRST_CALM, HEAT2_AT, HEAT3_AT, hidesSign, PURSUIT_MAX, settle, wanted } from "./director";
import { createWorld, step, STEP } from "./world";

const city = buildCity();
const offRoad = (x: number, z: number) => {
  const off = (c: number) => Math.abs(c / PITCH - 0.5 - Math.round(c / PITCH - 0.5)) * PITCH;
  return Math.min(off(x), off(z));
};
const run = (w: ReturnType<typeof createWorld>, seconds: number, each?: () => void) => {
  for (let n = 0; n < seconds / STEP; n++) {
    step(w);
    each?.();
  }
};

describe("ordinary traffic", () => {
  it("starts the layout's moving cars where the layout put them, with police on patrol", () => {
    const w = createWorld(city, seeded(1));
    const movers = city.cars.filter((c) => c.moving);
    const civilians = w.vehicles.filter((v) => v.kind === "civilian");
    // Within a car's length: a car the layout left in an intersection is nudged back to the line.
    for (const v of civilians.slice(0, 5)) expect(movers.some((c) => Math.hypot(c.x - v.x, c.z - v.z) < 3 && c.color === v.color)).toBe(true);
    expect(civilians.length).toBeGreaterThanOrEqual(16);
    expect(w.vehicles.filter((v) => v.role === "patrol").map((v) => v.kind)).toEqual(["cruiser", "cruiser"]);
  });

  it("keeps the same vehicles on the roads for ten minutes without one leaving a road, hitting another or getting stuck", () => {
    for (const seed of [1, 2, 3]) {
      const w = createWorld(city, seeded(seed), { chases: false });
      const count = w.vehicles.length;
      const still = new Map<number, number>();
      let turned = 0;
      const lanes = new Map(w.vehicles.map((v) => [v.id, v.edge]));
      run(w, 600, () => {
        expect(w.vehicles).toHaveLength(count);
        for (let a = 0; a < w.vehicles.length; a++) {
          const v = w.vehicles[a];
          if (offRoad(v.x, v.z) > ROAD / 2 + 0.01) throw new Error(`vehicle ${v.id} left the road at ${v.x}, ${v.z}`);
          still.set(v.id, v.speed < 0.05 ? (still.get(v.id) ?? 0) + 1 : 0);
          if (still.get(v.id)! > 30 / STEP) throw new Error(`vehicle ${v.id} has not moved for 30 seconds`);
          if (w.roads.edges[v.edge].dir !== w.roads.edges[lanes.get(v.id)!].dir) turned += 1;
          lanes.set(v.id, v.edge);
          for (let b = a + 1; b < w.vehicles.length; b++) {
            const o = w.vehicles[b];
            if (Math.hypot(v.x - o.x, v.z - o.z) < 1) throw new Error(`vehicles ${v.id} and ${o.id} overlap`);
          }
        }
      });
      expect(turned).toBeGreaterThan(50);
      expect(w.director.phase).toBe("calm");
      expect(w.events).toHaveLength(0);
    }
  }, 60_000);
});

/** Runs a world through its chases, calling back at every change of phase. */
function chases(seed: number, seconds: number, options = {}) {
  const w = createWorld(city, seeded(seed), options);
  const seen: { start: number; end: number; ending: string; heat: number; heli: boolean; cleanup: number }[] = [];
  let phase = w.director.phase;
  let current: (typeof seen)[number] | null = null;
  const kinds = new Set<string>();
  const events = new Set<string>();
  let hidden = 0;
  let calmStart = 0;
  const calms: number[] = [];
  run(w, seconds, () => {
    for (const v of w.vehicles) kinds.add(v.kind);
    for (const e of w.events) events.add(e.type);
    w.events.length = 0;
    if (w.heli.active && hidesSign(w, w.heli.x, w.heli.y, w.heli.z)) hidden += 1;
    if (current) [current.heat, current.heli] = [Math.max(current.heat, w.director.heat), current.heli || w.heli.active];
    if (w.director.phase === phase) return;
    phase = w.director.phase;
    if (phase === "pursuit") {
      calms.push(w.time - calmStart);
      current = { start: w.time, end: 0, ending: "", heat: 1, heli: false, cleanup: 0 };
    }
    if (phase === "ending") Object.assign(current!, { end: w.time, ending: w.director.ending });
    if (phase === "cleanup") current!.cleanup = w.time;
    if (phase === "calm") {
      seen.push(current!);
      current = null;
      calmStart = w.time;
    }
  });
  return { w, seen, kinds, events, hidden, calms };
}

describe("chases", () => {
  it("start on their own after 8 to 15 seconds, then 45 to 90 seconds apart, one at a time", () => {
    for (const seed of [11, 12, 13, 14]) {
      const { calms, w } = chases(seed, 400);
      expect(calms.length).toBeGreaterThanOrEqual(3);
      expect(calms[0]).toBeGreaterThanOrEqual(FIRST_CALM[0]);
      expect(calms[0]).toBeLessThanOrEqual(FIRST_CALM[1] + STEP * 2);
      for (const calm of calms.slice(1)) {
        expect(calm).toBeGreaterThanOrEqual(CALM[0]);
        expect(calm).toBeLessThanOrEqual(CALM[1] + STEP * 2);
      }
      expect(w.vehicles.filter((v) => v.role === "wanted").length).toBeLessThanOrEqual(1);
    }
  });

  it("differ from one visit to the next", () => {
    const first = (seed: number) => {
      const w = createWorld(city, seeded(seed));
      while (w.director.phase === "calm") step(w);
      const car = w.vehicles.find((v) => v.role === "wanted")!;
      return `${w.time.toFixed(2)} ${car.id} ${car.x.toFixed(1)} ${car.z.toFixed(1)}`;
    };
    expect(new Set([21, 22, 23, 24, 25].map(first)).size).toBe(5);
  });

  it("have police close in on a car that is fleeing, and civilians stop to let them by", () => {
    const w = createWorld(city, seeded(5), { gunfire: false });
    while (w.director.phase === "calm") step(w);
    const car = w.vehicles.find((v) => v.role === "wanted")!;
    const pursuers = w.vehicles.filter((v) => v.role === "pursuer");
    expect(pursuers).toHaveLength(2);
    expect(pursuers.every((v) => v.lights)).toBe(true);
    const gap = () => Math.min(...pursuers.map((v) => Math.hypot(v.x - car.x, v.z - car.z)));
    const before = gap();
    let pulled = false;
    run(w, 9, () => {
      for (const v of w.vehicles) {
        if (v.role !== "traffic" || v.state === "spinning") continue;
        const near = w.vehicles.some((c) => (c.role === "wanted" || c.role === "pursuer") && Math.hypot(c.x - v.x, c.z - v.z) < PITCH * 0.9);
        if (near && v.state === "pulled") pulled = true;
        if (v.state === "pulled" && !w.holder.includes(v.id)) expect(v.speed).toBeLessThanOrEqual(v.cruise);
      }
    });
    if (w.director.phase === "pursuit") expect(gap()).toBeLessThan(before);
    expect(pulled).toBe(true);
  });

  it("escalate in order, end every way there is, never drag on, and leave the streets as they were", () => {
    const endings = new Set<string>();
    const kinds = new Set<string>();
    let total = 0;
    let withHelicopter = 0;
    let hidden = 0;
    for (let seed = 100; seed < 360; seed++) {
      const { w, seen, ...rest } = chases(seed * 31, 190);
      const count = createWorld(city, seeded(seed * 31)).vehicles.length;
      rest.kinds.forEach((k) => kinds.add(k));
      hidden += rest.hidden;
      for (const chase of seen) {
        total += 1;
        endings.add(chase.ending);
        const length = chase.end - chase.start;
        expect(length).toBeLessThanOrEqual(PURSUIT_MAX + STEP * 2);
        if (chase.heli) withHelicopter += 1;
        // More police and the roadblock at ten seconds; the helicopter only after that.
        // (A chase that ends on the very step a level begins could count either way.)
        if ([HEAT2_AT, HEAT3_AT].some((at) => Math.abs(length - at) < STEP * 2)) continue;
        expect(chase.heat).toBe(length >= HEAT3_AT ? 3 : length >= HEAT2_AT ? 2 : 1);
        expect(chase.heli).toBe(length >= HEAT3_AT);
      }
      if (w.director.phase === "calm") {
        expect(w.vehicles).toHaveLength(count);
        expect(w.vehicles.every((v) => !v.gone && !v.extra && v.sink === 0 && !v.lights && (v.role === "traffic" || v.role === "patrol"))).toBe(true);
        expect(w.heli.active).toBe(false);
      }
    }
    expect(total).toBeGreaterThan(500);
    expect([...endings].sort()).toEqual(["boxed", "escaped", "roadblock", "tyre"]);
    // Nothing but civilian cars, police cruisers and police vans is ever on the streets.
    expect([...kinds].sort()).toEqual([...KINDS].sort());
    // The helicopter comes to a minority of chases, and never sits in front of a building's sign.
    expect(withHelicopter / total).toBeGreaterThan(0.15);
    expect(withHelicopter / total).toBeLessThan(0.5);
    expect(hidden).toBe(0);
  }, 120_000);

  it("show tracer fire and explosions, and neither when they are switched off", () => {
    const loud = new Set<string>();
    const quiet = new Set<string>();
    for (let seed = 300; seed < 330; seed++) {
      chases(seed, 120).events.forEach((e) => loud.add(e));
      chases(seed, 120, { gunfire: false, explosions: false }).events.forEach((e) => quiet.add(e));
    }
    expect([...loud].sort()).toEqual(["explosion", "shot", "skid", "spark"]);
    expect(quiet.has("shot") || quiet.has("explosion")).toBe(false);
    expect(quiet.has("skid")).toBe(true);
  }, 60_000);
});

describe("settling", () => {
  it("ends a chase at any moment and leaves the ordinary vehicles on the road, lights off", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const w = createWorld(city, seeded(seed));
      const before = w.vehicles.length;
      // Stop somewhere different in each: calm, early pursuit, roadblock, helicopter, ending, cleanup.
      run(w, 10 + seed * 1.7);
      settle(w);
      expect(w.director.phase).toBe("calm");
      expect(w.heli.active).toBe(false);
      const left = w.vehicles.filter((v) => !v.gone);
      expect(left).toHaveLength(before);
      for (const v of left) {
        expect(["traffic", "patrol"]).toContain(v.role);
        expect(v.lights).toBe(false);
        expect(v.sink).toBe(0);
        // A car caught on a path through a park stays on it until it drives out.
        if (!w.roads.edges[v.edge].park) expect(offRoad(v.x, v.z)).toBeLessThan(ROAD / 2 + 0.01);
      }
    }
  });
});

describe("making a car wanted", () => {
  const fresh = () => {
    const w = createWorld(city, seeded(9));
    step(w);
    return w;
  };

  it("starts a chase of a civilian car when the streets are calm", () => {
    const w = fresh();
    const car = w.vehicles.find((v) => v.role === "traffic")!;
    expect(wanted(w, car.id)).toBe(true);
    expect(w.director.phase).toBe("pursuit");
    expect(car.role).toBe("wanted");
    expect(car.cruise).toBeGreaterThan(5);
  });

  it("does nothing for a police car, an unknown car, or any car while a chase is on", () => {
    const w = fresh();
    expect(wanted(w, w.vehicles.find((v) => v.kind === "cruiser")!.id)).toBe(false);
    expect(wanted(w, 9999)).toBe(false);
    expect(w.director.phase).toBe("calm");
    const [a, b] = w.vehicles.filter((v) => v.role === "traffic");
    expect(wanted(w, a.id)).toBe(true);
    expect(wanted(w, b.id)).toBe(false);
    expect(b.role).toBe("traffic");
  });

  it("finds the moving civilian car nearest a point, within reach", () => {
    const w = fresh();
    const car = w.vehicles.find((v) => v.role === "traffic")!;
    expect(nearestCivilian(w, car.x + 0.5, car.z - 0.4, 1.3)).toBe(car);
    expect(nearestCivilian(w, car.x + 0.5, car.z - 0.4, 0.2)).toBeNull();
    const cruiser = w.vehicles.find((v) => v.kind === "cruiser")!;
    expect(nearestCivilian(w, cruiser.x, cruiser.z, 0.3)).toBeNull();
  });

  it("starts no chase of its own while the city is winding down", () => {
    const w = createWorld(city, seeded(4));
    w.director.allowNew = false;
    run(w, 40);
    expect(w.director.phase).toBe("calm");
  });
});
