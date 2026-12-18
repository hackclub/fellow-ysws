// The guided first run. Pure: where the participant is and what they have done go in, the step the
// tour is on comes out. Nothing about the step is stored; only that the tour was finished or skipped.
// See openspec/changes/lite-journal-and-guided-tour/design.md decision 7.

import type { ObjectId } from "./garage/room";

export type TourFacts = { hackatimeConnected: boolean; hasProject: boolean };
/** The two pages that host the tour. */
export type TourWhere = "dashboard" | "hq";
export type TourStepId = "hq" | "fuse" | "table" | "bench" | "explore";

export type TourStep = {
  id: TourStepId;
  /** The page the step is shown on. */
  where: TourWhere;
  title: string;
  text: string;
  /** What the step marks: the HQ building over the city, or a thing in the garage. */
  target: { place: "hq" } | { object: ObjectId };
  /** For a step that asks for something: whether it has happened. Steps without one are moved past with a control. */
  done?: (facts: TourFacts) => boolean;
  /** What the control that moves past this step says. */
  next: string;
};

export const TOUR_STEPS: readonly TourStep[] = [
  {
    id: "hq",
    where: "dashboard",
    title: "Your garage",
    text: "This is your HQ: a garage of your own, where everything you build is logged and shipped. Click it to go in.",
    target: { place: "hq" },
    done: () => false,
    next: "Next",
  },
  {
    id: "fuse",
    where: "hq",
    title: "The fuse box",
    text: "Hackatime tracks the time you spend building: your productive struggle. Connect it at the fuse box and the lights come on.",
    target: { object: "fuse" },
    done: (f) => f.hackatimeConnected,
    next: "Next",
  },
  {
    id: "table",
    where: "hq",
    title: "The packing table",
    text: "A project starts as a box on this table. Click the table and start your first one. The garage fills up as you ship and keep shipping.",
    target: { object: "table" },
    done: (f) => f.hasProject,
    next: "Next",
  },
  {
    id: "bench",
    where: "hq",
    title: "The workbench",
    text: "This is where a day gets logged.",
    target: { object: "bench" },
    next: "Next",
  },
  {
    id: "explore",
    where: "hq",
    title: "Go and build",
    text: "That's the whole loop: build, write it down, ship. The garage door leads back to the city. Explore it, then start building.",
    target: { object: "door" },
    next: "Finish",
  },
];

/** The workbench step is told one part at a time. `mark` names the part of the panel it is about (`data-tour`). */
export type BenchPart = { mark: "time" | "journal" | "kind" | "lapse" | "rules"; text: string };

export const BENCH_PARTS: readonly BenchPart[] = [
  { mark: "time", text: "Today's time. It is counted automatically through Hackatime while you work. You never type how long anything took. 30 minutes makes the day count." },
  { mark: "journal", text: "The journal. Each day, write what you got done, what you learned and how you thought about it. It's shown with your project once a ship is approved." },
  { mark: "kind", text: "Business or technical. Say which kind of work the entry is about: talking to users, selling and pitching are business; building is technical." },
  { mark: "lapse", text: "The Lapse link is optional. Record business work with Lapse on this project and link the recording: that is how business time is counted." },
  { mark: "rules", text: "One rule: write it yourself. No AI, at all. A reviewer reads every entry." },
];

export type TourInput = {
  where: TourWhere;
  facts: TourFacts;
  /** A replay walks every step, offering to move on from the ones already done. */
  replay?: boolean;
  /** The last step in HQ the participant moved past with the control: its number counting from 0, or 0 for none. */
  passed?: number;
};

export type TourAt = {
  /** Counting from 0. */
  index: number;
  step: TourStep;
  /** Whether the step may be moved past with a control. False while it waits for its action. */
  canNext: boolean;
};

/** The step the tour is on, or null when nothing is left of it. */
export function tourStep({ where, facts, replay = false, passed = 0 }: TourInput): TourAt | null {
  // On the dashboard it always points at HQ: every later step happens in there.
  if (where === "dashboard") return { index: 0, step: TOUR_STEPS[0], canNext: false };
  for (let index = 1; index < TOUR_STEPS.length; index++) {
    const step = TOUR_STEPS[index];
    if (passed >= index) continue;
    if (!step.done) return { index, step, canNext: true };
    if (!step.done(facts)) return { index, step, canNext: false };
    // Done already. A first run goes straight past it; a replay shows it and offers to move on.
    if (replay) return { index, step, canNext: true };
  }
  return null;
}
