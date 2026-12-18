// The Fellows Lite streak. Pure: the same days always give the same multipliers.
// See openspec/changes/fellows-lite/specs/lite-daily-log/spec.md.
import { daysBetween, type Day } from "./time";

/** 30 minutes of technical time, or 30 of business time, makes a day productive. */
export const PRODUCTIVE_SECONDS = 30 * 60;
/** Multipliers are whole hundredths: 100 is 1.00x. */
export const BASE_MULTIPLIER = 100;
export const MAX_MULTIPLIER = 200;

/**
 * One participant's paid work on one day, across all their projects. Business time is what their
 * business journal entries carry from Lapse recordings; technical time is everything else that is
 * paid. Time the reviewer struck is in neither.
 */
export type DayTotals = { technicalSeconds: number; businessSeconds: number };

export type DayResult = { productive: boolean; multiplier: number };

export type Streak = {
  byDay: Map<Day, DayResult>;
  /** Consecutive productive days, through today if today is productive, otherwise through yesterday. */
  current: number;
  todayProductive: boolean;
  /** What today earns if it is (or becomes) productive. */
  todayMultiplier: number;
};

/** The two are never added together to reach 30 minutes. */
export const isProductive = (t: DayTotals | undefined) =>
  !!t && (t.technicalSeconds >= PRODUCTIVE_SECONDS || t.businessSeconds >= PRODUCTIVE_SECONDS);

/** The multiplier on the nth consecutive productive day (n starts at 1): 1.00, 1.01, … capped at 2.00. */
export const multiplierForStreakDay = (n: number) => Math.min(MAX_MULTIPLIER, BASE_MULTIPLIER + Math.max(0, n - 1));

/**
 * Walks every day from the first one with any work up to `today`. A day that isn't productive
 * earns 1.00x and ends the streak, except today, which only counts as missed once it has ended.
 */
export function computeStreak(totals: Map<Day, DayTotals>, today: Day): Streak {
  const byDay = new Map<Day, DayResult>();
  let run = 0;
  const first = [...totals.keys()].sort()[0];
  if (first && first <= today) {
    for (const day of daysBetween(first, today)) {
      if (isProductive(totals.get(day))) {
        run += 1;
        byDay.set(day, { productive: true, multiplier: multiplierForStreakDay(run) });
      } else {
        byDay.set(day, { productive: false, multiplier: BASE_MULTIPLIER });
        if (day !== today) run = 0;
      }
    }
  }
  const todayProductive = byDay.get(today)?.productive ?? false;
  return {
    byDay,
    current: run,
    todayProductive,
    todayMultiplier: todayProductive ? byDay.get(today)!.multiplier : multiplierForStreakDay(run + 1),
  };
}
