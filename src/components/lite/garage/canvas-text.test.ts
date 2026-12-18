import { describe, expect, it } from "vitest";
import { clipLines, lastLines, wrapText } from "./canvas-text";

// One unit per character: a width of 10 is ten characters.
const measure = (s: string) => s.length;

describe("wrapText", () => {
  it("leaves short text on one line", () => {
    expect(wrapText("pocket synth", 20, measure)).toEqual(["pocket synth"]);
  });

  it("gives one empty line for no text", () => {
    expect(wrapText("", 20, measure)).toEqual([""]);
  });

  it("breaks long text at spaces, never wider than the area", () => {
    const lines = wrapText("talked to three users today about the ordering page", 16, measure);
    expect(lines).toEqual(["talked to three", "users today", "about the", "ordering page"]);
    for (const l of lines) expect(l.length).toBeLessThanOrEqual(16);
  });

  it("breaks inside a word only when the word alone is too wide", () => {
    expect(wrapText("see https://github.com/orpheus/synth now", 12, measure)).toEqual(["see", "https://gith", "ub.com/orphe", "us/synth now"]);
  });

  it("keeps paragraphs apart, blank line and all", () => {
    expect(wrapText("what i got done\n\nwhat i learned today", 15, measure)).toEqual(["what i got done", "", "what i learned", "today"]);
  });

  it("treats runs of spaces as one, and Windows line endings as line endings", () => {
    expect(wrapText("one   two\r\nthree", 20, measure)).toEqual(["one two", "three"]);
  });
});

describe("lastLines", () => {
  it("shows everything that fits", () => {
    expect(lastLines(["a", "b"], 3)).toEqual(["a", "b"]);
  });

  it("shows the most recent lines of a long entry", () => {
    expect(lastLines(["a", "b", "c", "d", "e"], 3)).toEqual(["c", "d", "e"]);
  });
});

describe("clipLines", () => {
  it("leaves text that fits alone", () => {
    expect(clipLines(["a", "b"], 2, 10, measure)).toEqual(["a", "b"]);
  });

  it("keeps the first lines and ends the last with an ellipsis, still within the width", () => {
    const clipped = clipLines(["first line", "second one", "third"], 2, 10, measure);
    expect(clipped).toEqual(["first line", "second on…"]);
    expect(clipped[1].length).toBeLessThanOrEqual(10);
  });
});
