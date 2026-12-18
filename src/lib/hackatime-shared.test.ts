import { describe, expect, it } from "vitest";
import { coversFee, eligibleProjects, feeSeconds, formatHours, listProjectNames, pickedNames, pickedSeconds, readPicks } from "./hackatime-shared";

describe("eligibleProjects", () => {
  it("hides projects under 2 hours and keeps exactly 2 hours", () => {
    const out = eligibleProjects([
      { name: "under", totalSeconds: 2 * 3600 - 60 },
      { name: "exact", totalSeconds: 2 * 3600 },
      { name: "big", totalSeconds: 5 * 3600 + 600 },
    ]);
    expect(out.map((p) => p.name)).toEqual(["big", "exact"]);
  });

  it("drops unnamed projects", () => {
    expect(eligibleProjects([{ name: " ", totalSeconds: 99_999 }])).toEqual([]);
  });
});

describe("formatHours", () => {
  it("formats hours and minutes", () => {
    expect(formatHours(5 * 3600 + 10 * 60 + 59)).toBe("5h 10m");
    expect(formatHours(14 * 3600 + 30 * 60)).toBe("14h 30m");
  });
});

describe("feeSeconds", () => {
  it("charges 2 hours per person on the team", () => {
    expect([1, 2, 3, 4].map(feeSeconds)).toEqual([2, 4, 6, 8].map((h) => h * 3600));
  });

  it("never charges less than one person's fee", () => {
    expect(feeSeconds(0)).toBe(2 * 3600);
  });
});

describe("coversFee", () => {
  const project = (h: number, m = 0) => ({ name: "p", totalSeconds: h * 3600 + m * 60 });

  it("is true at exactly the fee and false a minute under", () => {
    expect(coversFee(project(6), 3)).toBe(true);
    expect(coversFee(project(5, 59), 3)).toBe(false);
  });

  it("lets a listed 2h project cover a solo fee only", () => {
    expect(coversFee(project(2), 1)).toBe(true);
    expect(coversFee(project(2), 2)).toBe(false);
  });
});

describe("picking several projects", () => {
  const projects = [
    { name: "app", totalSeconds: 3 * 3600 },
    { name: "api", totalSeconds: 2 * 3600 + 600 },
    { name: "tiny", totalSeconds: 600 },
  ];

  it("cleans up what a form sent: trimmed, no blanks, no repeats, in order", () => {
    expect(pickedNames([" api ", "", "app", "api", undefined, 7])).toEqual(["api", "app"]);
  });

  it("adds the picked projects' time, counting names that aren't listed as nothing", () => {
    expect(pickedSeconds(projects, ["app", "api", "gone"])).toBe(5 * 3600 + 600);
    expect(pickedSeconds(projects, [])).toBe(0);
  });

  it("reads each pick's time and the total", () => {
    expect(readPicks(projects, ["app", "api"])).toEqual({
      ok: true,
      picks: [{ name: "app", seconds: 3 * 3600 }, { name: "api", seconds: 2 * 3600 + 600 }],
      totalSeconds: 5 * 3600 + 600,
    });
  });

  it("refuses a pick under 2 hours or not theirs, naming it when there are several", () => {
    expect(readPicks(projects, ["tiny"])).toEqual({ ok: false, error: "that project isn't one of your hackatime projects with 2+ hours" });
    expect(readPicks(projects, ["app", "tiny"])).toEqual({ ok: false, error: "tiny isn't one of your hackatime projects with 2+ hours" });
    expect(readPicks(projects, ["app", "nope"])).toEqual({ ok: false, error: "nope isn't one of your hackatime projects with 2+ hours" });
  });

  it("writes names as a sentence", () => {
    expect(listProjectNames(["a"])).toBe("a");
    expect(listProjectNames(["a", "b"])).toBe("a and b");
    expect(listProjectNames(["a", "b", "c"])).toBe("a, b and c");
  });
});
