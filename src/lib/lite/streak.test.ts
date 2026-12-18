import { describe, expect, it } from "vitest";
import { computeStreak, isProductive, multiplierForStreakDay, type DayTotals } from "./streak";
import { addDays, type Day } from "./time";

const M = 60;
const code = (minutes: number): DayTotals => ({ technicalSeconds: minutes * M, businessSeconds: 0 });
const lapse = (minutes: number): DayTotals => ({ technicalSeconds: 0, businessSeconds: minutes * M });
const START: Day = "2026-01-01";
/** `n` productive days in a row starting at START. */
const run = (n: number, from: Day = START) => new Map<Day, DayTotals>(Array.from({ length: n }, (_, i) => [addDays(from, i), code(45)]));

describe("productive day", () => {
  it("needs 30 minutes from one source", () => {
    expect(isProductive(code(35))).toBe(true);
    expect(isProductive(lapse(30))).toBe(true);
    expect(isProductive(code(29))).toBe(false);
    expect(isProductive(undefined)).toBe(false);
  });

  it("never adds the two sources together", () => {
    expect(isProductive({ technicalSeconds: 20 * M, businessSeconds: 20 * M })).toBe(false);
  });
});

describe("multiplier", () => {
  it("starts at 1.00 and grows 0.01 a day", () => {
    const s = computeStreak(run(10), addDays(START, 9));
    expect([...s.byDay.values()].map((d) => d.multiplier)).toEqual([100, 101, 102, 103, 104, 105, 106, 107, 108, 109]);
    expect(s.current).toBe(10);
  });

  it("caps at 2.00 from day 101", () => {
    const s = computeStreak(run(150), addDays(START, 149));
    expect(s.byDay.get(addDays(START, 99))!.multiplier).toBe(199);
    expect(s.byDay.get(addDays(START, 100))!.multiplier).toBe(200);
    expect(s.byDay.get(addDays(START, 149))!.multiplier).toBe(200);
    expect(multiplierForStreakDay(5000)).toBe(200);
  });

  it("resets after a missed day and leaves earlier days alone", () => {
    const totals = run(40);
    const missed = addDays(START, 40);
    const back = addDays(START, 41);
    totals.set(back, code(60));
    const s = computeStreak(totals, back);
    expect(s.byDay.get(addDays(START, 39))!.multiplier).toBe(139);
    expect(s.byDay.get(missed)).toEqual({ productive: false, multiplier: 100 });
    expect(s.byDay.get(back)).toEqual({ productive: true, multiplier: 100 });
    expect(s.current).toBe(1);
  });

  it("treats a short day as a missed day that still has a 1.00 multiplier", () => {
    const totals = run(3);
    totals.set(addDays(START, 3), code(15));
    totals.set(addDays(START, 4), code(31));
    const s = computeStreak(totals, addDays(START, 4));
    expect(s.byDay.get(addDays(START, 3))).toEqual({ productive: false, multiplier: 100 });
    expect(s.byDay.get(addDays(START, 4))!.multiplier).toBe(100);
  });
});

describe("today", () => {
  it("doesn't break the streak until it ends", () => {
    const today = addDays(START, 12);
    const s = computeStreak(run(12), today);
    expect(s.current).toBe(12);
    expect(s.todayProductive).toBe(false);
    expect(s.todayMultiplier).toBe(112);
  });

  it("shows what today would earn part-way through", () => {
    const totals = run(5);
    const today = addDays(START, 5);
    totals.set(today, code(10));
    const s = computeStreak(totals, today);
    expect(s.current).toBe(5);
    expect(s.todayMultiplier).toBe(105);
    // Until it is productive, today's own hours are priced at 1.00.
    expect(s.byDay.get(today)).toEqual({ productive: false, multiplier: 100 });
  });

  it("counts today once it is productive", () => {
    const today = addDays(START, 5);
    const s = computeStreak(run(6), today);
    expect(s.current).toBe(6);
    expect(s.todayProductive).toBe(true);
    expect(s.todayMultiplier).toBe(105);
  });

  it("is missed once it is yesterday", () => {
    const s = computeStreak(run(12), addDays(START, 13));
    expect(s.current).toBe(0);
    expect(s.todayMultiplier).toBe(100);
  });

  it("handles someone with no days at all", () => {
    const s = computeStreak(new Map(), START);
    expect(s).toMatchObject({ current: 0, todayProductive: false, todayMultiplier: 100 });
  });
});
