import { describe, expect, it } from "vitest";
import { coinsFor, formatCoins, formatMultiplier, parseRate, rateAt } from "./coins";

const H = 3600;

describe("coinsFor", () => {
  it("pays hours x rate x multiplier", () => {
    // 2 hours, 10 coins an hour, 1.20x.
    expect(coinsFor(2 * H, 1000, 120)).toBe(2400);
  });

  it("adds both sources before pricing", () => {
    // 1 hour of Hackatime plus a 30-minute Lapse entry at 1.00x.
    expect(coinsFor(H + 30 * 60, 1000, 100)).toBe(1500);
  });

  it("still pays a short day at 1.00x", () => {
    expect(coinsFor(15 * 60, 1000, 100)).toBe(250);
  });

  it("rounds down to a hundredth of a coin", () => {
    // 1 second at 10 coins an hour is 0.0027… coins.
    expect(coinsFor(1, 1000, 100)).toBe(0);
    expect(coinsFor(100, 1000, 101)).toBe(28);
  });

  it("is 0 with no time or no rate", () => {
    expect(coinsFor(0, 1000, 150)).toBe(0);
    expect(coinsFor(H, 0, 150)).toBe(0);
    expect(coinsFor(Number.NaN, 1000, 100)).toBe(0);
  });
});

describe("rateAt", () => {
  const rates = [
    { rate: 1000, effectiveAt: new Date("2026-12-01T00:00:00Z") },
    { rate: 1200, effectiveAt: new Date("2026-12-09T15:00:00Z") },
  ];

  it("uses the latest rate set at or before the instant", () => {
    expect(rateAt(rates, new Date("2026-12-09T08:00:00Z"))).toBe(1000);
    expect(rateAt(rates, new Date("2026-12-10T08:00:00Z"))).toBe(1200);
    expect(rateAt(rates, new Date("2026-12-09T15:00:00Z"))).toBe(1200);
  });

  it("is 0 before any rate exists", () => {
    expect(rateAt(rates, new Date("2026-11-30T00:00:00Z"))).toBe(0);
    expect(rateAt([], new Date())).toBe(0);
  });
});

describe("formatting and parsing", () => {
  it("formats hundredths", () => {
    expect(formatCoins(2400)).toBe("24.00");
    expect(formatCoins(5)).toBe("0.05");
    expect(formatMultiplier(120)).toBe("1.20x");
  });

  it("parses a typed rate and refuses nonsense", () => {
    expect(parseRate("10")).toBe(1000);
    expect(parseRate(" 12.5 ")).toBe(1250);
    expect(parseRate("0")).toBe(0);
    expect(parseRate("-1")).toBeNull();
    expect(parseRate("ten")).toBeNull();
    expect(parseRate("1.234")).toBeNull();
    expect(parseRate("")).toBeNull();
  });
});
