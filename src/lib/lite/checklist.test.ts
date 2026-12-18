import { describe, expect, it } from "vitest";
import { checklist, type OnboardingFacts } from "./checklist";

const none: OnboardingFacts = { hackatimeConnected: false, hasProject: false, hasProductiveDay: false, hasShip: false, hasOrder: false };

describe("the getting-started checklist", () => {
  it("has five steps in order, each leading to where it is done", () => {
    const c = checklist(none);
    expect(c.steps.map((s) => [s.id, s.href])).toEqual([
      ["hackatime", "/auth/hackatime/start?next=/dashboard"],
      ["project", "/hq?at=table&start=1"],
      ["day", "/hq?at=bench"],
      ["ship", "/hq?at=table"],
      ["spend", "/shop"],
    ]);
    expect(c).toMatchObject({ done: 0, total: 5, complete: false });
    expect(c.steps.every((s) => !s.done)).toBe(true);
  });

  it.each([
    ["hackatimeConnected", "hackatime"],
    ["hasProject", "project"],
    ["hasProductiveDay", "day"],
    ["hasShip", "ship"],
    ["hasOrder", "spend"],
  ] as const)("ticks only its own step for %s", (fact, step) => {
    const c = checklist({ ...none, [fact]: true });
    expect(c.steps.filter((s) => s.done).map((s) => s.id)).toEqual([step]);
    expect(c.done).toBe(1);
  });

  it("counts what is done and is complete only at five", () => {
    expect(checklist({ ...none, hackatimeConnected: true, hasProject: true })).toMatchObject({ done: 2, complete: false });
    expect(checklist({ ...none, hackatimeConnected: true, hasProject: true, hasProductiveDay: true, hasShip: true })).toMatchObject({ done: 4, complete: false });
    expect(checklist({ hackatimeConnected: true, hasProject: true, hasProductiveDay: true, hasShip: true, hasOrder: true })).toMatchObject({ done: 5, complete: true });
  });
});
