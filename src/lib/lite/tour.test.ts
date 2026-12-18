import { describe, expect, it } from "vitest";
import { BENCH_PARTS, TOUR_STEPS, tourStep, type TourFacts } from "./tour";

// See openspec/changes/lite-journal-and-guided-tour/specs/lite-onboarding/spec.md.

const NEW: TourFacts = { hackatimeConnected: false, hasProject: false };
const CONNECTED: TourFacts = { hackatimeConnected: true, hasProject: false };
const BUILDING: TourFacts = { hackatimeConnected: true, hasProject: true };
const at = (input: Parameters<typeof tourStep>[0]) => {
  const s = tourStep(input);
  return s && [s.step.id, s.canNext];
};

describe("the tour's steps", () => {
  it("are five, in order: HQ, the fuse box, the packing table, the workbench, then explore", () => {
    expect(TOUR_STEPS.map((s) => s.id)).toEqual(["hq", "fuse", "table", "bench", "explore"]);
    expect(TOUR_STEPS.map((s) => s.where)).toEqual(["dashboard", "hq", "hq", "hq", "hq"]);
    expect(TOUR_STEPS.map((s) => s.target)).toEqual([{ place: "hq" }, { object: "fuse" }, { object: "table" }, { object: "bench" }, { object: "door" }]);
  });

  it("say what each thing is for in the program", () => {
    const text = Object.fromEntries(TOUR_STEPS.map((s) => [s.id, s.text]));
    expect(text.hq).toMatch(/garage.*everything you build is logged and shipped/);
    expect(text.fuse).toMatch(/Hackatime tracks the time you spend building.*productive struggle.*lights come on/);
    expect(text.table).toMatch(/project starts as a box on this table.*fills up as you ship and keep shipping/);
    expect(text.explore).toMatch(/Explore it, then start building/);
  });

  it("explain the workbench one part at a time: time, journal, kind, Lapse link, no AI", () => {
    expect(BENCH_PARTS.map((p) => p.mark)).toEqual(["time", "journal", "kind", "lapse", "rules"]);
    expect(BENCH_PARTS[0].text).toMatch(/counted automatically through Hackatime/);
    expect(BENCH_PARTS[3].text).toMatch(/optional/);
    expect(BENCH_PARTS[4].text).toMatch(/No AI, at all/);
  });
});

describe("a step is finished by doing it", () => {
  it("points at HQ on the dashboard and can't be moved past there", () => {
    expect(at({ where: "dashboard", facts: NEW })).toEqual(["hq", false]);
  });

  it("is on the fuse box on entering HQ without Hackatime, and waits for it", () => {
    expect(at({ where: "hq", facts: NEW })).toEqual(["fuse", false]);
  });

  it("moves to the packing table once Hackatime is connected, and waits for a project", () => {
    expect(at({ where: "hq", facts: CONNECTED })).toEqual(["table", false]);
  });

  it("moves to the workbench once there is a project", () => {
    expect(at({ where: "hq", facts: BUILDING })).toEqual(["bench", true]);
  });

  it("goes straight to the packing table for someone who connected before joining", () => {
    expect(at({ where: "hq", facts: CONNECTED })).toEqual(["table", false]);
  });

  it("never waits on the fuse box for a project made some other way", () => {
    // A project needs Hackatime, but the facts are read separately: whichever is missing is asked for first.
    expect(at({ where: "hq", facts: { hackatimeConnected: false, hasProject: true } })).toEqual(["fuse", false]);
  });

  it("moves past the workbench and the last step with a control only", () => {
    expect(at({ where: "hq", facts: BUILDING, passed: 3 })).toEqual(["explore", true]);
    expect(tourStep({ where: "hq", facts: BUILDING, passed: 4 })).toBeNull();
  });

  it("can't be pushed past a step that is waiting for its action", () => {
    expect(at({ where: "hq", facts: NEW, passed: 0 })).toEqual(["fuse", false]);
  });
});

describe("the tour resumes where the participant is", () => {
  it("is on the packing table after a reload in the garage with Hackatime and no project", () => {
    expect(at({ where: "hq", facts: CONNECTED, passed: 0 })).toEqual(["table", false]);
  });

  it("points at HQ again back on the dashboard, however far it got", () => {
    for (const facts of [NEW, CONNECTED, BUILDING]) expect(at({ where: "dashboard", facts })).toEqual(["hq", false]);
  });

  it("shows the workbench step again after a reload, since reading it isn't stored", () => {
    expect(at({ where: "hq", facts: BUILDING })).toEqual(["bench", true]);
  });
});

describe("a replay", () => {
  it("starts from the first step", () => {
    expect(at({ where: "dashboard", facts: BUILDING, replay: true })).toEqual(["hq", false]);
  });

  it("shows the steps already done with a way to continue, in order", () => {
    const seen: unknown[] = [];
    for (let passed = 0; ; passed++) {
      const s = tourStep({ where: "hq", facts: BUILDING, replay: true, passed });
      if (!s) break;
      seen.push([s.step.id, s.canNext]);
      expect(s.index).toBe(passed + 1);
    }
    expect(seen).toEqual([["fuse", true], ["table", true], ["bench", true], ["explore", true]]);
  });

  it("still waits for an action that hasn't happened", () => {
    expect(at({ where: "hq", facts: CONNECTED, replay: true, passed: 1 })).toEqual(["table", false]);
  });
});
