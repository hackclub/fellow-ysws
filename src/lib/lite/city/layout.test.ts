import { describe, expect, it } from "vitest";
import { BLOCK, buildCity, PITCH } from "./layout";
import { OPENING_SOON, PLACES, placeById } from "./places";

describe("the places", () => {
  it("are facebook, amazon, HQ and YC; three lead somewhere and YC is locked", () => {
    expect(PLACES.map((p) => [p.sign, p.href])).toEqual([
      ["facebook", "/projects"],
      ["amazon", "/shop"],
      ["HQ", "/hq"],
      ["YC", null],
    ]);
    expect(placeById("yc").label).toBe(OPENING_SOON);
    expect(placeById("amazon").label).toBe("shop");
  });
});

describe("the city layout", () => {
  const city = buildCity();

  it("has one building for each place, each on its own block near the middle", () => {
    expect(city.named.map((n) => n.id).sort()).toEqual(PLACES.map((p) => p.id).sort());
    expect(new Set(city.named.map((n) => n.block.join())).size).toBe(4);
    for (const site of city.named) {
      expect(Math.abs(site.block[0])).toBeLessThanOrEqual(1);
      expect(Math.abs(site.block[1])).toBeLessThanOrEqual(1);
      expect(site.w).toBeLessThanOrEqual(BLOCK);
      expect(site.d).toBeLessThanOrEqual(BLOCK);
    }
  });

  it("comes out the same every time for the same seed, and different for another", () => {
    expect(buildCity()).toEqual(city);
    expect(buildCity(7)).toEqual(buildCity(7));
    expect(buildCity(7).buildings).not.toEqual(city.buildings);
  });

  it("keeps scenery off the named blocks and the centre block", () => {
    const reserved = [...city.named.map((n) => n.block), [0, 0]].map(([i, j]) => [i * PITCH, j * PITCH]);
    for (const b of city.buildings) {
      for (const [x, z] of reserved) {
        const clear = Math.abs(b.x - x) >= (b.w + BLOCK) / 2 - 0.001 || Math.abs(b.z - z) >= (b.d + BLOCK) / 2 - 0.001;
        expect(clear).toBe(true);
      }
    }
  });

  it("keeps every building inside a block, off the roads", () => {
    const within = (centre: number, size: number) => {
      const offset = centre - Math.round(centre / PITCH) * PITCH;
      return Math.abs(offset) + size / 2 <= BLOCK / 2 + 0.001;
    };
    for (const b of city.buildings) {
      expect(within(b.x, b.w)).toBe(true);
      expect(within(b.z, b.d)).toBe(true);
      expect(b.h).toBeGreaterThan(0);
    }
  });

  it("has trees, parked and moving cars, and road markings", () => {
    expect(city.trees.length).toBeGreaterThan(40);
    expect(city.cars.some((c) => c.moving)).toBe(true);
    expect(city.cars.some((c) => !c.moving)).toBe(true);
    expect(city.marks.length).toBeGreaterThan(100);
  });
});
