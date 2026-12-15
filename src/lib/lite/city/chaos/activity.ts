// When the Fellows Lite city's streets run and when they rest, and how much the machine can afford
// to draw. Pure. See openspec/changes/lite-city-chaos/design.md decisions 7 and 8.

/** With no pointer move or key press for this long, the city winds down and comes to rest. */
export const REST_AFTER_MS = 60_000;
/** The streets draw no more often than this while they are running: sixty times a second, even on a faster display. */
export const FRAME_MS = 1000 / 60;

/**
 * running: step and draw. winding: the same, but no new chase starts. rest: nothing steps and
 * nothing is drawn. held: nothing steps; frames are drawn only as the tour or a camera move needs.
 */
export type Activity = "running" | "winding" | "rest" | "held";

export type ActivityInput = {
  /** The browser tab is in the background. */
  hidden: boolean;
  /** Milliseconds since the participant last moved the pointer or pressed a key. */
  idleMs: number;
  /** The onboarding tour is pointing at a building. */
  touring: boolean;
  /** The view is moving into a building. */
  entering: boolean;
  /** A chase is under way, or being cleared up. */
  chasing: boolean;
  /** The machine could not keep up, so the street life has been stopped. */
  still: boolean;
};

export function activity(i: ActivityInput): Activity {
  if (i.hidden || i.still) return "rest";
  if (i.touring || i.entering) return "held";
  if (i.idleMs < REST_AFTER_MS) return "running";
  return i.chasing ? "winding" : "rest";
}

export const moves = (a: Activity) => a === "running" || a === "winding";

/** full: everything. plain: the ambient-occlusion pass is dropped and the streets are drawn at one pixel per point. still: the street life stops too. */
export type Quality = "full" | "plain" | "still";
/** Frames averaging longer than this over a whole window cost a level. A frame at the cap takes 17 ms. */
export const SLOW_MS = 45;
export const WINDOW = 90;

export type Ladder = { level: Quality; count: number; total: number };
export const newLadder = (): Ladder => ({ level: "full", count: 0, total: 0 });

/**
 * Records how long one frame took and returns the quality to draw at. The level only ever goes
 * down: a machine that was too slow once is not tried again in the same visit.
 */
export function measure(ladder: Ladder, ms: number): Quality {
  if (ladder.level === "still") return "still";
  ladder.count += 1;
  ladder.total += Math.min(ms, 250);
  if (ladder.count < WINDOW) return ladder.level;
  const slow = ladder.total / ladder.count > SLOW_MS;
  ladder.count = 0;
  ladder.total = 0;
  if (slow) ladder.level = ladder.level === "full" ? "plain" : "still";
  return ladder.level;
}
