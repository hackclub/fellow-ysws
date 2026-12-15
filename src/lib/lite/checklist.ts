// The getting-started checklist. Pure: facts about what a participant has done go in, the five steps
// come out. Nothing here is stored; a step is done exactly when the thing it names has happened.
// See openspec/changes/lite-onboarding/design.md decision 2.

export type OnboardingFacts = {
  hackatimeConnected: boolean;
  hasProject: boolean;
  /** Any day, ever, that counted as productive (30 minutes from one source). */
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
    { id: "project", label: "Create a project", hint: "in HQ. one project, one thing you're building.", href: "/projects/new", done: facts.hasProject },
    { id: "day", label: "Log a 30-minute day", hint: "30 minutes of coding or a lapse makes a day count.", href: "/hq", done: facts.hasProductiveDay },
    { id: "ship", label: "Ship it", hint: "send what you built for review. approved days pay coins.", href: "/hq", done: facts.hasShip },
    { id: "spend", label: "Spend your coins", hint: "in the shop, once a ship has been paid.", href: "/shop", done: facts.hasOrder },
  ];
  const done = steps.filter((s) => s.done).length;
  return { steps, done, total: steps.length, complete: done === steps.length };
}
