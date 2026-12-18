import { describe, expect, it } from "vitest";
import { lapseLinkId, lapseRecordings, lapseTime, mergeSpans, overlapByDay, recordingIdOf, type Beat, type Span } from "./lapse-time";

const at = (iso: string) => new Date(iso);
const t = (iso: string) => at(iso).getTime() / 1000;
const span = (a: string, b: string): Span => ({ start: at(a), end: at(b) });
const lapse = (iso: string, id = "abc", project = "synth"): Beat => ({ time: t(iso), project, type: "timelapse", entity: `my recording (${id})` });
/** One heartbeat a minute from `from` for `minutes` minutes, inclusive of both ends. */
const run = (from: string, minutes: number, id = "abc", project = "synth") =>
  Array.from({ length: minutes + 1 }, (_, i) => lapse(new Date(at(from).getTime() + i * 60_000).toISOString(), id, project));

describe("recording ids", () => {
  it("reads the id from the end of a Lapse entity", () => {
    expect(recordingIdOf("user interviews (cmf3x9a_1-Z)")).toBe("cmf3x9a_1-Z");
    expect(recordingIdOf("a (draft) name (abc123)")).toBe("abc123");
  });
  it("gives null without one", () => {
    expect(recordingIdOf("/Users/me/code/app.ts")).toBeNull();
    expect(recordingIdOf(null)).toBeNull();
  });
  it("reads the id from a recording's address", () => {
    expect(lapseLinkId("https://lapse.hackclub.com/timelapse/abc123")).toBe("abc123");
    expect(lapseLinkId("https://lapse.hackclub.com/timelapse/abc123/")).toBe("abc123");
  });
  it("refuses addresses that aren't a recording's", () => {
    expect(lapseLinkId("https://lapse.hackclub.com/user/abc123")).toBeNull();
    expect(lapseLinkId("https://lapse.hackclub.com/timelapse/create/x")).toBeNull();
    expect(lapseLinkId("not a url")).toBeNull();
  });
});

describe("lapseRecordings", () => {
  it("joins heartbeats within the timeout into one stretch", () => {
    const got = lapseRecordings(run("2026-12-17T10:00:00Z", 30)).get("synth")!.get("abc")!;
    expect(got).toEqual([span("2026-12-17T10:00:00Z", "2026-12-17T10:30:00Z")]);
  });
  it("splits a recording where the gap is longer than the timeout", () => {
    const beats = [...run("2026-12-17T10:00:00Z", 10), ...run("2026-12-17T10:20:00Z", 5)];
    expect(lapseRecordings(beats).get("synth")!.get("abc")).toEqual([span("2026-12-17T10:00:00Z", "2026-12-17T10:10:00Z"), span("2026-12-17T10:20:00Z", "2026-12-17T10:25:00Z")]);
  });
  it("tells recordings and projects apart", () => {
    const beats = [...run("2026-12-17T10:00:00Z", 5, "abc"), ...run("2026-12-17T10:02:00Z", 5, "def"), ...run("2026-12-17T12:00:00Z", 5, "ghi", "other")];
    const got = lapseRecordings(beats);
    expect([...got.get("synth")!.keys()].sort()).toEqual(["abc", "def"]);
    expect([...got.get("other")!.keys()]).toEqual(["ghi"]);
  });
  it("ignores heartbeats that aren't from Lapse", () => {
    const beats: Beat[] = [{ time: t("2026-12-17T10:00:00Z"), project: "synth", type: "file", entity: "/src/app.ts (abc)" }];
    expect(lapseRecordings(beats).size).toBe(0);
  });
  it("keeps a recording it can't name under an empty id", () => {
    const beats: Beat[] = [
      { time: t("2026-12-17T10:00:00Z"), project: "synth", type: "timelapse", entity: null },
      { time: t("2026-12-17T10:01:00Z"), project: "synth", type: "timelapse", entity: null },
    ];
    expect(lapseRecordings(beats).get("synth")!.get("")).toEqual([span("2026-12-17T10:00:00Z", "2026-12-17T10:01:00Z")]);
  });
});

describe("overlapByDay", () => {
  const spans = [span("2026-12-17T09:00:00Z", "2026-12-17T11:00:00Z")];
  it("is empty when nothing overlaps", () => {
    expect(overlapByDay(spans, [span("2026-12-17T12:00:00Z", "2026-12-17T13:00:00Z")], "UTC").size).toBe(0);
  });
  it("counts only the part inside both", () => {
    expect(overlapByDay(spans, [span("2026-12-17T10:30:00Z", "2026-12-17T12:00:00Z")], "UTC")).toEqual(new Map([["2026-12-17", 1800]]));
  });
  it("splits a stretch that crosses midnight in the participant's timezone", () => {
    const late = [span("2026-12-18T07:30:00Z", "2026-12-18T08:30:00Z")]; // 11:30pm to 12:30am in Los Angeles
    expect(overlapByDay(late, late, "America/Los_Angeles")).toEqual(new Map([["2026-12-17", 1800], ["2026-12-18", 1800]]));
  });
  it("counts time under two overlapping stretches once", () => {
    const within = [span("2026-12-17T09:00:00Z", "2026-12-17T10:00:00Z"), span("2026-12-17T09:30:00Z", "2026-12-17T10:30:00Z")];
    expect(overlapByDay(spans, within, "UTC")).toEqual(new Map([["2026-12-17", 5400]]));
    expect(mergeSpans(within)).toEqual([span("2026-12-17T09:00:00Z", "2026-12-17T10:30:00Z")]);
  });
});

describe("lapseTime", () => {
  const spans = [span("2026-12-17T09:00:00Z", "2026-12-17T11:00:00Z")];
  const seconds = new Map([["2026-12-17", 7200]]);
  it("gives the day's total and each recording's own time", () => {
    const recordings = lapseRecordings([...run("2026-12-17T09:00:00Z", 45, "abc"), ...run("2026-12-17T10:00:00Z", 15, "def")]).get("synth");
    const got = lapseTime(spans, recordings, seconds, "UTC");
    expect(got.byDay).toEqual(new Map([["2026-12-17", 3600]]));
    expect(got.byRecording.get("abc")).toEqual(new Map([["2026-12-17", 2700]]));
    expect(got.byRecording.get("def")).toEqual(new Map([["2026-12-17", 900]]));
  });
  it("never gives more Lapse time than the day has", () => {
    const recordings = lapseRecordings(run("2026-12-17T09:00:00Z", 120)).get("synth");
    const got = lapseTime(spans, recordings, new Map([["2026-12-17", 3000]]), "UTC");
    expect(got.byDay.get("2026-12-17")).toBe(3000);
    expect(got.byRecording.get("abc")!.get("2026-12-17")).toBe(3000);
  });
  it("counts an unnamed recording in the day but under no recording", () => {
    const beats: Beat[] = run("2026-12-17T09:00:00Z", 30).map((b) => ({ ...b, entity: "no id here" }));
    const got = lapseTime(spans, lapseRecordings(beats).get("synth"), seconds, "UTC");
    expect(got.byDay.get("2026-12-17")).toBe(1800);
    expect(got.byRecording.size).toBe(0);
  });
  it("is empty with no recordings", () => {
    const got = lapseTime(spans, undefined, seconds, "UTC");
    expect(got.byDay.size).toBe(0);
    expect(got.byRecording.size).toBe(0);
  });
});
