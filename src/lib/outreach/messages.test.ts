import { describe, expect, it } from "vitest";
import { AUTOMATED_COPY, firstName, renderTemplate, TEMPLATE_MAX, validateTemplate } from "./messages";

const links = { appUrl: "https://fund.example/" };

describe("outreach messages", () => {
  it("picks a first name from the given name, then the name, then 'there'", () => {
    expect(firstName({ name: "Ada Lovelace", givenName: "Augusta" })).toBe("Augusta");
    expect(firstName({ name: "Ada Lovelace", givenName: " " })).toBe("Ada");
    expect(firstName({ name: "  ", givenName: null })).toBe("there");
    expect(firstName({ name: null })).toBe("there");
  });

  it("renders placeholders per recipient", () => {
    expect(renderTemplate("hey {first_name}, your app is waiting: {dashboard_url}", { name: "Ada Lovelace" }, links)).toBe(
      "hey Ada, your app is waiting: https://fund.example/submissions",
    );
    expect(renderTemplate("{name} -> {apply_url}", { name: "Ada Lovelace" }, links)).toBe(
      "Ada Lovelace -> https://fund.example/apply",
    );
    expect(renderTemplate("{name}", { name: null }, links)).toBe("there");
  });

  it("rejects empty, too long and unknown placeholders", () => {
    expect(validateTemplate("   ")).toEqual({ code: "empty" });
    expect(validateTemplate("x".repeat(TEMPLATE_MAX + 1))).toEqual({ code: "too_long", max: TEMPLATE_MAX });
    expect(validateTemplate("hi {frist_name} {frist_name} {x}")).toEqual({
      code: "unknown_placeholder",
      names: ["frist_name", "x"],
    });
    expect(validateTemplate("hi {first_name}, see {dashboard_url}")).toBeNull();
    expect(validateTemplate("x".repeat(TEMPLATE_MAX))).toBeNull();
  });

  it("keeps the review update free of any outcome", () => {
    const text = renderTemplate(AUTOMATED_COPY.review_update, { name: "Ada" }, links).toLowerCase();
    for (const word of ["approved", "rejected", "fraud", "cut", "interview", "needs changes", "selected", "congrat", "sorry"]) {
      expect(text).not.toContain(word);
    }
    expect(text).toContain("https://fund.example/submissions");
  });

  it("uses only known placeholders in the fixed copy", () => {
    for (const copy of Object.values(AUTOMATED_COPY)) expect(validateTemplate(copy)).toBeNull();
  });
});
