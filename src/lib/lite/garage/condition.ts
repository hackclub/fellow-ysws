// The garage's condition: how alive the room is, from 0 (dark) to 7 (everything running). Pure, and
// worked out from the same days as the streak, so nothing is stored and late Hackatime data or a
// struck Lapse entry moves it exactly as it moves the streak.
// See openspec/changes/lite-hq-garage/design.md decision 2.
import type { DayResult } from "../streak";
import type { Day } from "../time";

export const MAX_CONDITION = 7;

const clamp = (n: number) => Math.min(MAX_CONDITION, Math.max(0, n));

export type Condition = {
  /** 0 to 7. */
  level: number;
  todayProductive: boolean;
  /** The level once today has ended if it is (or becomes) productive. */
  ifProductive: number;
  /** The level once today has ended without becoming productive. */
  ifMissed: number;
};

/**
 * Walks the streak's days in order: a productive day raises the room one step, a day that isn't
 * lowers it one, never past 0 or 7. Today only ever raises it: it isn't missed until it has ended.
 */
export function roomCondition(byDay: Map<Day, DayResult>, today: Day): Condition {
  let before = 0;
  for (const day of [...byDay.keys()].sort()) {
    if (day >= today) break;
    before = clamp(before + (byDay.get(day)!.productive ? 1 : -1));
  }
  const todayProductive = byDay.get(today)?.productive ?? false;
  const ifProductive = clamp(before + 1);
  return { level: todayProductive ? ifProductive : before, todayProductive, ifProductive, ifMissed: clamp(before - 1) };
}
