// The getting-started checklist. Pure: facts about what a participant has done go in, the five steps
// come out. Nothing here is stored; a step is done exactly when the thing it names has happened.
// See openspec/changes/lite-onboarding/design.md decision 2.

import { START_PROJECT } from "./garage/room";

export type OnboardingFacts = {
  hackatimeConnected: boolean;
  hasProject: boolean;
  /** Any day, ever, that counted as productive (30 minutes of technical work, or 30 of business work). */
  hasProductiveDay: boolean;
  /** A ship submitted for review, whatever became of it. */
  hasShip: boolean;
  /** A shop order, refunded or not. */
  hasOrder: boolean;
};

export type ChecklistStep = { id: "hackatime" | "project" | "day" | "ship" | "spend"; label: string; hint: string; href: string; done: boolean };
export type Checklist = { steps: ChecklistStep[]; done: number; total: number; complete: boolean };

export function checklist(facts: OnboardingFacts): Checklist {
  const steps: ChecklistStep[] = [
    { id: "hackatime", label: "Connect Hackatime", hint: "it's how your coding time is counted.", href: "/auth/hackatime/start?next=/dashboard", done: facts.hackatimeConnected },
    { id: "project", label: "Create a project", hint: "at the packing table in HQ. one project, one thing you're building.", href: START_PROJECT, done: facts.hasProject },
    { id: "day", label: "Log a 30-minute day", hint: "30 minutes of technical work, or 30 of business work recorded with lapse, makes a day count.", href: "/hq?at=bench", done: facts.hasProductiveDay },
    { id: "ship", label: "Ship it", hint: "pack what you built and send it for review. approved days pay alt coins.", href: "/hq?at=table", done: facts.hasShip },
    { id: "spend", label: "Spend your alt coins", hint: "in the shop, once a ship has been paid.", href: "/shop", done: facts.hasOrder },
  ];
  const done = steps.filter((s) => s.done).length;
  return { steps, done, total: steps.length, complete: done === steps.length };
}
