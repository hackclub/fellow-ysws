import { describe, expect, it } from "vitest";
import { addDays, addSpanByDay, dayOf, daysBetween, isDay, isValidTimezone, startOfDay } from "./time";

const LA = "America/Los_Angeles";

describe("timezones", () => {
  it("accepts named timezones and refuses anything else", () => {
    expect(isValidTimezone(LA)).toBe(true);
    expect(isValidTimezone("Asia/Kolkata")).toBe(true);
    expect(isValidTimezone("Mars/Olympus")).toBe(false);
    expect(isValidTimezone("")).toBe(false);
    expect(isValidTimezone(null)).toBe(false);
    expect(isValidTimezone("America/Los_Angeles; DROP")).toBe(false);
  });
});

describe("days", () => {
  it("puts late-night work on the local day, not the UTC day", () => {
    // 11:30 pm on Dec 10 in Los Angeles is already Dec 11 in UTC.
    expect(dayOf(new Date("2026-12-11T07:30:00Z"), LA)).toBe("2026-12-10");
    expect(dayOf(new Date("2026-12-11T07:30:00Z"), "UTC")).toBe("2026-12-11");
  });

  it("does calendar arithmetic across months and years", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(daysBetween("2026-12-30", "2027-01-01")).toEqual(["2026-12-30", "2026-12-31", "2027-01-01"]);
    expect(daysBetween("2026-12-02", "2026-12-01")).toEqual([]);
  });

  it("recognises day strings", () => {
    expect(isDay("2026-12-11")).toBe(true);
    expect(isDay("2026-13-41")).toBe(false);
    expect(isDay("yesterday")).toBe(false);
  });

  it("finds local midnight, including across a daylight-saving change", () => {
    expect(startOfDay("2026-12-11", LA).toISOString()).toBe("2026-12-11T08:00:00.000Z");
    // Clocks go forward on 2026-03-08 in Los Angeles: that day is 23 hours long.
    expect(startOfDay("2026-03-08", LA).toISOString()).toBe("2026-03-08T08:00:00.000Z");
    expect(startOfDay("2026-03-09", LA).toISOString()).toBe("2026-03-09T07:00:00.000Z");
    expect(startOfDay("2026-12-11", "Asia/Kolkata").toISOString()).toBe("2026-12-10T18:30:00.000Z");
  });

  it("starts the day after midnight where a zone skips midnight", () => {
    // Santiago moved its clocks forward at midnight on 2022-09-11: 00:00 became 01:00.
    const start = startOfDay("2022-09-11", "America/Santiago");
    expect(dayOf(start, "America/Santiago")).toBe("2022-09-11");
    expect(dayOf(new Date(start.getTime() - 1000), "America/Santiago")).toBe("2022-09-10");
  });
});

describe("addSpanByDay", () => {
  it("keeps a session inside one local day together", () => {
    const m = new Map<string, number>();
    // 11:00 pm to 11:45 pm in Los Angeles.
    addSpanByDay(m, new Date("2026-12-11T07:00:00Z"), new Date("2026-12-11T07:45:00Z"), LA);
    expect([...m]).toEqual([["2026-12-10", 45 * 60]]);
  });

  it("splits a session at local midnight", () => {
    const m = new Map<string, number>();
    // 11:30 pm to 12:20 am in Los Angeles.
    addSpanByDay(m, new Date("2026-12-11T07:30:00Z"), new Date("2026-12-11T08:20:00Z"), LA);
    expect([...m]).toEqual([
      ["2026-12-10", 30 * 60],
      ["2026-12-11", 20 * 60],
    ]);
  });

  it("adds to what is already there and ignores empty spans", () => {
    const m = new Map<string, number>([["2026-12-10", 60]]);
    addSpanByDay(m, new Date("2026-12-10T20:00:00Z"), new Date("2026-12-10T20:10:00Z"), LA);
    addSpanByDay(m, new Date("2026-12-10T21:00:00Z"), new Date("2026-12-10T21:00:00Z"), LA);
    expect(m.get("2026-12-10")).toBe(660);
  });
});
