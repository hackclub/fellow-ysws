import { describe, expect, it } from "vitest";
import { activity, measure, moves, newLadder, REST_AFTER_MS, SLOW_MS, WINDOW, type ActivityInput } from "./activity";

const base: ActivityInput = { hidden: false, idleMs: 0, touring: false, entering: false, chasing: false, still: false };

describe("when the city runs", () => {
  it("runs while the participant is around", () => {
    expect(activity(base)).toBe("running");
    expect(activity({ ...base, idleMs: REST_AFTER_MS - 1, chasing: true })).toBe("running");
  });

  it("lets a chase finish once they have gone quiet, then rests", () => {
    expect(activity({ ...base, idleMs: REST_AFTER_MS, chasing: true })).toBe("winding");
    expect(activity({ ...base, idleMs: REST_AFTER_MS })).toBe("rest");
  });

  it("rests at once in a hidden tab or on a machine that could not keep up, whatever else is going on", () => {
    for (const other of [{}, { chasing: true }, { touring: true }, { entering: true }]) {
      expect(activity({ ...base, ...other, hidden: true })).toBe("rest");
      expect(activity({ ...base, ...other, still: true })).toBe("rest");
    }
  });

  it("holds still for the tour and for going into a building", () => {
    expect(activity({ ...base, touring: true, chasing: true })).toBe("held");
    expect(activity({ ...base, entering: true })).toBe("held");
    expect(activity({ ...base, touring: true, idleMs: REST_AFTER_MS * 2 })).toBe("held");
  });

  it("moves only when running or winding down", () => {
    expect((["running", "winding", "rest", "held"] as const).filter(moves)).toEqual(["running", "winding"]);
  });
});

describe("the quality ladder", () => {
  const feed = (ladder: ReturnType<typeof newLadder>, ms: number, frames = WINDOW) => {
    let level = ladder.level;
    for (let n = 0; n < frames; n++) level = measure(ladder, ms);
    return level;
  };

  it("stays at full quality on a machine that keeps up", () => {
    expect(feed(newLadder(), 33.4, WINDOW * 10)).toBe("full");
  });

  it("drops ambient occlusion after a slow window, and the street life after another", () => {
    const ladder = newLadder();
    expect(feed(ladder, SLOW_MS + 5, WINDOW - 1)).toBe("full");
    expect(feed(ladder, SLOW_MS + 5, 1)).toBe("plain");
    expect(feed(ladder, SLOW_MS + 5, WINDOW - 1)).toBe("plain");
    expect(feed(ladder, SLOW_MS + 5, 1)).toBe("still");
  });

  it("stops at plain when that was enough, and never climbs back", () => {
    const ladder = newLadder();
    feed(ladder, 80);
    expect(feed(ladder, 30, WINDOW * 5)).toBe("plain");
    feed(ladder, 80);
    expect(feed(ladder, 10, WINDOW * 5)).toBe("still");
  });

  it("is not thrown by one long pause", () => {
    const ladder = newLadder();
    feed(ladder, 33, WINDOW - 1);
    expect(measure(ladder, 60_000)).toBe("full");
  });
});
