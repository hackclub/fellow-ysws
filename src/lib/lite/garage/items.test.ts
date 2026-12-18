import { describe, expect, it } from "vitest";
import { earned, ITEMS, type PaidDay } from "./items";

const paid = (hours: number, shipId = "ship-1"): PaidDay => ({ shipId, hackatimeSeconds: Math.round(hours * 3600), lapseSeconds: 0 });

describe("what shipped hours add to the garage", () => {
  it("is nothing before anything has been paid, however much was logged", () => {
    // Unpaid days never reach the ledger, so an empty ledger is all that 30 logged hours look like.
    expect(earned([])).toEqual({ shippedSeconds: 0, trophies: 0, items: [], next: { item: ITEMS[0], secondsLeft: 36000 } });
  });

  it("holds the first item back until 10 hours exactly", () => {
    expect(earned([paid(9.9)]).items).toEqual([]);
    expect(earned([paid(9.9)]).next).toEqual({ item: ITEMS[0], secondsLeft: 360 });
    expect(earned([paid(10)]).items).toEqual(["workbench"]);
    expect(earned([paid(10)]).next?.item.id).toBe("monitor");
  });

  it("adds each item at its mark and keeps the earlier ones", () => {
    expect(earned([paid(60)]).items).toEqual(["workbench", "monitor", "pegboard"]);
    expect(earned([paid(60)]).next).toEqual({ item: ITEMS[3], secondsLeft: 40 * 3600 });
  });

  it("has nothing left to earn past 100 hours", () => {
    const e = earned([paid(140)]);
    expect(e.items).toEqual(["workbench", "monitor", "pegboard", "couch"]);
    expect(e.next).toBeNull();
  });

  it("counts Hackatime and Lapse time together, across ships", () => {
    const e = earned([paid(6, "a"), { shipId: "b", hackatimeSeconds: 0, lapseSeconds: 4 * 3600 }]);
    expect(e.shippedSeconds).toBe(36000);
    expect(e.items).toEqual(["workbench"]);
  });

  it("gives one trophy per approved ship, however many days it paid", () => {
    expect(earned([paid(1, "a"), paid(1, "a"), paid(1, "b")]).trophies).toBe(2);
  });

  it("orders the marks from fewest hours to most", () => {
    expect(ITEMS.map((i) => i.hours)).toEqual([10, 25, 50, 100]);
  });
});
