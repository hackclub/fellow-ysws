import { describe, expect, it } from "vitest";
import { cleanText, formatDollars, parseDollars, slackStatusText } from "./shared";

describe("program shared rules", () => {
  it("parses dollar amounts into cents, blank as no amount", () => {
    expect(parseDollars("")).toBeNull();
    expect(parseDollars("  ")).toBeNull();
    expect(parseDollars("200")).toBe(20000);
    expect(parseDollars("$1,250.5")).toBe(125050);
    expect(parseDollars("0.05")).toBe(5);
    expect(parseDollars("-3")).toBe("invalid");
    expect(parseDollars("12.345")).toBe("invalid");
    expect(parseDollars("abc")).toBe("invalid");
  });

  it("formats cents as dollars", () => {
    expect(formatDollars(20000)).toBe("$200");
    expect(formatDollars(125050)).toBe("$1,250.50");
  });

  it("trims text and refuses blank or long text", () => {
    expect(cleanText("  hi ", "a note", 10)).toEqual({ ok: true, value: "hi" });
    expect(cleanText(" ", "a note", 10)).toEqual({ ok: false, error: "add a note" });
    expect(cleanText("x".repeat(11), "a note", 10).ok).toBe(false);
    expect(cleanText(undefined, "a note", 10).ok).toBe(false);
  });

  it("describes slack outcomes for admins", () => {
    expect(slackStatusText(null, null)).toBeNull();
    expect(slackStatusText("sent", null)).toBe("sent to slack");
    expect(slackStatusText("sent", "not_reached:2")).toMatch(/2 members not reached/);
    expect(slackStatusText("failed", "channel_not_found")).toMatch(/failed.*channel_not_found/);
    expect(slackStatusText("skipped", "sender_not_token_owner")).toMatch(/another admin/);
  });
});
