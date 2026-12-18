import { describe, expect, it } from "vitest";
import { AUTO_SUBMIT_WINDOW_MS, parseDraft, wantsAutoSubmit, type ApplyDraft } from "./draft";

const draft: ApplyDraft = { saidNew: true, videoUrl: "https://youtu.be/dQw4w9WgXcQ", heardFrom: "a friend", ackVideoContents: true };

describe("parseDraft", () => {
  it("reads back what was stored", () => {
    expect(parseDraft(JSON.stringify(draft))).toEqual(draft);
    expect(parseDraft(JSON.stringify({ ...draft, continuedAt: 123 }))).toEqual({ ...draft, continuedAt: 123 });
  });

  it("is nothing when there's nothing usable", () => {
    for (const raw of [null, undefined, "", "not json", "null", "[]", "3"]) expect(parseDraft(raw)).toBeNull();
  });

  it("trusts nothing in a hand-edited value", () => {
    expect(parseDraft(JSON.stringify({ saidNew: "yes", videoUrl: 7, heardFrom: "x".repeat(900), ackVideoContents: 1, continuedAt: "now", extra: true }))).toEqual({
      saidNew: false,
      videoUrl: "",
      heardFrom: "x".repeat(300),
      ackVideoContents: false,
    });
  });
});

describe("wantsAutoSubmit", () => {
  const now = 1_800_000_000_000;

  it("is true only for a recent continue press by someone who said they're new", () => {
    expect(wantsAutoSubmit({ ...draft, continuedAt: now - 60_000 }, now)).toBe(true);
    expect(wantsAutoSubmit({ ...draft, continuedAt: now - AUTO_SUBMIT_WINDOW_MS }, now)).toBe(true);
  });

  it("is false with no press, a stale press, a press from the future, or a 'no' answer", () => {
    expect(wantsAutoSubmit(null, now)).toBe(false);
    expect(wantsAutoSubmit(draft, now)).toBe(false);
    expect(wantsAutoSubmit({ ...draft, continuedAt: now - AUTO_SUBMIT_WINDOW_MS - 1 }, now)).toBe(false);
    expect(wantsAutoSubmit({ ...draft, continuedAt: now + 1 }, now)).toBe(false);
    expect(wantsAutoSubmit({ ...draft, saidNew: false, continuedAt: now }, now)).toBe(false);
  });
});
