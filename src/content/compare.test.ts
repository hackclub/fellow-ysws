import { describe, expect, it } from "vitest";
import { compareRows } from "./compare";

describe("program comparison", () => {
  it("has the six rows, with something to say for both programs in each", () => {
    expect(compareRows.map((r) => r.label)).toEqual(["who gets in", "cost to join", "team", "length", "what you get", "the pace"]);
    for (const row of compareRows) {
      expect(row.fund.trim(), row.label).not.toBe("");
      expect(row.lite.trim(), row.label).not.toBe("");
    }
  });

  it("promises no money from Lite", () => {
    for (const row of compareRows) expect(row.lite).not.toMatch(/coin|paid|fund|money|\$/i);
  });
});
