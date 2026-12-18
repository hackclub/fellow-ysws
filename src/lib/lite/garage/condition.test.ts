import { describe, expect, it } from "vitest";
import { computeStreak, type DayTotals } from "../streak";
import { addDays, type Day } from "../time";
import { MAX_CONDITION, roomCondition } from "./condition";

const START = "2026-11-01";
const code = (minutes: number): DayTotals => ({ technicalSeconds: minutes * 60, businessSeconds: 0 });

/** One letter per day from START: "p" productive, "m" missed (10 minutes, so the day is recorded but doesn't count). */
function history(pattern: string) {
  const totals = new Map<Day, DayTotals>();
  [...pattern].forEach((c, n) => totals.set(addDays(START, n), code(c === "p" ? 45 : 10)));
  return totals;
}
/** The condition on the day after the pattern ends, before anything is done that day. */
const after = (pattern: string) => {
  const today = addDays(START, pattern.length);
  return roomCondition(computeStreak(history(pattern), today).byDay, today);
};

describe("the room's condition", () => {
  it("is 0 for someone with no days at all", () => {
    expect(roomCondition(computeStreak(new Map(), START).byDay, START)).toEqual({ level: 0, todayProductive: false, ifProductive: 1, ifMissed: 0 });
  });

  it("reaches 7 after a first week of productive days", () => {
    expect(after("ppppppp").level).toBe(7);
  });

  it("drops one step for one missed day, however long the streak was", () => {
    const pattern = "p".repeat(40) + "m";
    const today = addDays(START, pattern.length);
    const streak = computeStreak(history(pattern), today);
    expect(roomCondition(streak.byDay, today).level).toBe(6);
    // The streak and the multiplier reset the way they always have.
    expect(streak.current).toBe(0);
    expect(streak.todayMultiplier).toBe(100);
  });

  it("goes dark after a long absence and comes back one step at a time", () => {
    expect(after("ppppppp" + "m".repeat(10)).level).toBe(0);
    expect(after("ppppppp" + "m".repeat(10) + "p").level).toBe(1);
  });

  it("never goes above 7", () => {
    expect(after("p".repeat(30)).level).toBe(MAX_CONDITION);
  });

  it("counts days with nothing recorded as missed", () => {
    // Work on day 0 and day 3 only: up one, down two (held at 0), up one.
    const totals = new Map<Day, DayTotals>([
      [START, code(45)],
      [addDays(START, 3), code(45)],
    ]);
    const today = addDays(START, 4);
    expect(roomCondition(computeStreak(totals, today).byDay, today).level).toBe(1);
  });
});

describe("today", () => {
  it("doesn't lower the room until it has ended", () => {
    const c = after("ppppp");
    expect(c).toEqual({ level: 5, todayProductive: false, ifProductive: 6, ifMissed: 4 });
  });

  it("raises the room once it is productive", () => {
    const totals = history("ppppp");
    const today = addDays(START, 5);
    totals.set(today, code(30));
    expect(roomCondition(computeStreak(totals, today).byDay, today)).toEqual({ level: 6, todayProductive: true, ifProductive: 6, ifMissed: 4 });
  });

  it("is counted as missed once it is yesterday", () => {
    expect(after("ppppp" + "m").level).toBe(4);
  });

  it("follows the recorded days when one of them changes", () => {
    const totals = history("ppm");
    const today = addDays(START, 3);
    expect(roomCondition(computeStreak(totals, today).byDay, today).level).toBe(1);
    // Late heartbeats: the 10-minute day is now 50 minutes.
    totals.set(addDays(START, 2), code(50));
    expect(roomCondition(computeStreak(totals, today).byDay, today).level).toBe(3);
  });
});
