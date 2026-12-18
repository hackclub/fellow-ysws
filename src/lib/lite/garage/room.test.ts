import { describe, expect, it } from "vitest";
import type { Condition } from "./condition";
import { earned } from "./items";
import { boxState, isPanel, OBJECTS, PANELS, ROOM_D, ROOM_W, roomView, type ShipFacts } from "./room";

const condition = (level: number): Condition => ({ level, todayProductive: false, ifProductive: Math.min(7, level + 1), ifMissed: Math.max(0, level - 1) });
const nothing = earned([]);
const view = (over: Partial<Parameters<typeof roomView>[0]> = {}) => roomView({ condition: condition(4), hackatimeConnected: true, earned: nothing, ship: null, ...over });
const ship = (over: Partial<ShipFacts> = {}): ShipFacts => ({ number: 1, status: "new", inReview: null, ...over });

describe("the garage's objects", () => {
  it("has nine, each with a name and something it opens", () => {
    expect(OBJECTS.map((o) => o.id)).toEqual(["bench", "table", "board", "boxes", "shelf", "jar", "calendar", "fuse", "door"]);
    for (const o of OBJECTS) {
      expect(o.label, o.id).not.toBe("");
      expect(o.opens, o.id).not.toBe("");
    }
    expect(new Set(OBJECTS.map((o) => o.label)).size).toBe(9);
  });

  it("opens a panel from every object but the door, which leads to the city", () => {
    expect(PANELS).toEqual(["bench", "table", "board", "boxes", "shelf", "jar", "calendar", "fuse"]);
    expect(OBJECTS.filter((o) => o.href).map((o) => [o.id, o.href])).toEqual([["door", "/dashboard"]]);
    expect(isPanel("table")).toBe(true);
    expect(isPanel("door")).toBe(false);
    expect(isPanel(undefined)).toBe(false);
  });

  it("labels the workbench as today's work and the door as the way back", () => {
    expect(OBJECTS.find((o) => o.id === "bench")!.opens).toBe("today's work");
    expect(OBJECTS.find((o) => o.id === "door")!.opens).toBe("back to the city");
  });

  it("keeps every object inside the room", () => {
    for (const o of OBJECTS) {
      expect(Math.abs(o.at[0]) + o.size[0] / 2, o.id).toBeLessThanOrEqual(ROOM_W / 2 + 0.2);
      expect(Math.abs(o.at[2]) + o.size[2] / 2, o.id).toBeLessThanOrEqual(ROOM_D / 2 + 0.2);
    }
  });
});

describe("the room one participant sees", () => {
  it("is lit at its condition when Hackatime is connected", () => {
    expect(view({ condition: condition(6) })).toMatchObject({ level: 6, power: true, glow: 6 });
  });

  it("has no power without Hackatime, and keeps its condition", () => {
    expect(view({ condition: condition(6), hackatimeConnected: false })).toMatchObject({ level: 6, power: false, glow: 0 });
  });

  it("carries the permanent items and caps the trophies it draws", () => {
    const paid = Array.from({ length: 15 }, (_, n) => ({ shipId: `s${n}`, hackatimeSeconds: 2 * 3600, lapseSeconds: 0 }));
    expect(view({ earned: earned(paid) })).toMatchObject({ items: ["workbench", "monitor"], trophies: 12 });
    expect(view()).toMatchObject({ items: [], trophies: 0 });
  });

  it("keeps the permanent items at condition 0", () => {
    const paid = [{ shipId: "a", hackatimeSeconds: 60 * 3600, lapseSeconds: 0 }];
    expect(view({ condition: condition(0), earned: earned(paid) })).toMatchObject({ level: 0, items: ["workbench", "monitor", "pegboard"], trophies: 1 });
  });
});

describe("the packing table", () => {
  it("is empty with no project", () => {
    expect(boxState(null)).toBe("none");
    expect(view().table).toBe("start your project here");
  });

  it("is empty before a ship is started", () => {
    expect(view({ ship: ship({ number: 3 }) })).toMatchObject({ box: "none", table: "pack ship #3" });
  });

  it("holds an open box for a draft", () => {
    expect(view({ ship: ship({ status: "draft", number: 2 }) })).toMatchObject({ box: "draft", table: "ship #2 is half packed" });
  });

  it("is empty while a ship is under review", () => {
    expect(view({ ship: ship({ number: 3, inReview: 2 }) })).toMatchObject({ box: "review", table: "ship #2 is with the reviewer" });
  });

  it("holds a box sent back with a note", () => {
    expect(view({ ship: ship({ status: "needs_changes", number: 2, inReview: null }) })).toMatchObject({ box: "changes", table: "ship #2 needs changes" });
  });

  it("shows the draft when one is being packed while another is under review", () => {
    expect(view({ ship: ship({ status: "draft", number: 3, inReview: 2 }) })).toMatchObject({ box: "draft", table: "ship #2 is with the reviewer. ship #3 is half packed" });
  });
});
