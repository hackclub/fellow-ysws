import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fake, installFakeProviders } from "../../../test/fake-providers";
import { disableUnified, enableUnified } from "../../../test/unified";
import { emailFormula, lookupEmail, lookupPerson, programName } from "./lookup";

beforeEach(() => {
  fake.reset();
  installFakeProviders();
  enableUnified();
});
afterEach(disableUnified);

describe("lookupEmail", () => {
  it("says known when the email has a record", async () => {
    fake.unifiedEmails.add("ana@example.com");
    expect(await lookupEmail("ana@example.com")).toBe("known");
  });

  it("says new when the unified database answers with no records", async () => {
    fake.unifiedEmails.add("ana@example.com");
    expect(await lookupEmail("ben@example.com")).toBe("new");
  });

  it("matches whatever the letter case or padding", async () => {
    fake.unifiedEmails.add("ana@example.com");
    expect(await lookupEmail("  Ana@Example.COM ")).toBe("known");
  });

  it("matches an email with an apostrophe exactly, and nobody else", async () => {
    fake.unifiedEmails.add("o'neil@example.com");
    fake.unifiedEmails.add("ana@example.com");
    expect(await lookupEmail("o'neil@example.com")).toBe("known");
    expect(await lookupEmail("d'arcy@example.com")).toBe("new");
    // An email written to close the string and match everyone stays one literal that matches no one.
    expect(await lookupEmail("x' , TRUE(), '@example.com")).toBe("new");
    expect(await lookupEmail("x\\' , TRUE(), '@example.com")).toBe("new");
    expect(emailFormula("Email", "a\\'b")).toBe("LOWER(TRIM({Email})) = 'a\\\\\\'b'");
  });

  it.each([429, 401, 403, 422, 500, 503])("is unavailable when the unified database answers %i", async (status) => {
    fake.unifiedFailStatus = status;
    expect(await lookupEmail("ana@example.com")).toBe("unavailable");
  });

  it("is unavailable when the token is rejected", async () => {
    enableUnified({ UNIFIED_PAT_TOKEN: "pat-wrong" });
    expect(await lookupEmail("ana@example.com")).toBe("unavailable");
  });

  it("is unavailable when a 200 has no records list", async () => {
    fake.unifiedMalformed = true;
    expect(await lookupEmail("ana@example.com")).toBe("unavailable");
  });

  it("is unavailable when the request throws", async () => {
    fake.unifiedDown = true;
    expect(await lookupEmail("ana@example.com")).toBe("unavailable");
  });

  it("is unavailable, without a request, when there is no email", async () => {
    expect(await lookupEmail(null)).toBe("unavailable");
    expect(await lookupEmail("   ")).toBe("unavailable");
    expect(fake.unifiedCalls).toEqual([]);
  });

  it("is unavailable, without a request, when it isn't configured", async () => {
    disableUnified();
    expect(await lookupEmail("ana@example.com")).toBe("unavailable");
    enableUnified({ UNIFIED_TABLE_NAME: "" });
    expect(await lookupEmail("ana@example.com")).toBe("unavailable");
    expect(fake.unifiedCalls).toEqual([]);
  });

  it("only reads: one GET for one record, asking for the email field alone", async () => {
    await lookupEmail("Ana@example.com");
    expect(fake.unifiedCalls).toEqual([
      { method: "GET", formula: "LOWER(TRIM({Email})) = 'ana@example.com'", fields: ["Email"], maxRecords: "1" },
    ]);
  });

  it("uses the configured email field", async () => {
    enableUnified({ UNIFIED_EMAIL_FIELD: "Work Email" });
    await lookupEmail("ana@example.com");
    expect(fake.unifiedCalls[0].formula).toBe("LOWER(TRIM({Work Email})) = 'ana@example.com'");
    expect(fake.unifiedCalls[0].fields).toEqual(["Work Email"]);
  });

  it("reads the program off a known person's record when the program field is set", async () => {
    enableUnified({ UNIFIED_PROGRAM_FIELD: "YSWS Name" });
    fake.unifiedEmails.add("ana@example.com");
    fake.unifiedPrograms.set("ana@example.com", ["Summer of Making"]);
    expect(await lookupPerson("ana@example.com")).toEqual({ result: "known", program: "Summer of Making" });
    expect(fake.unifiedCalls[0].fields).toEqual(["Email", "YSWS Name"]);
    expect(await lookupPerson("ben@example.com")).toEqual({ result: "new", program: null });
  });

  it("has no program when the field isn't set, the cell is empty, or it holds record ids", async () => {
    fake.unifiedEmails.add("ana@example.com");
    fake.unifiedPrograms.set("ana@example.com", "Summer of Making");
    expect(await lookupPerson("ana@example.com")).toEqual({ result: "known", program: null });
    enableUnified({ UNIFIED_PROGRAM_FIELD: "YSWS" });
    fake.unifiedPrograms.set("ana@example.com", ["recABCDEFGHIJKLMN"]);
    expect(await lookupPerson("ana@example.com")).toEqual({ result: "known", program: null });
    fake.unifiedPrograms.delete("ana@example.com");
    expect(await lookupPerson("ana@example.com")).toEqual({ result: "known", program: null });
  });

  it("tidies a program name and refuses anything that isn't text", () => {
    expect(programName("  Summer\n of   Making ")).toBe("Summer of Making");
    expect(programName(["High Seas", "Arcade"])).toBe("High Seas");
    expect(programName("x".repeat(200))).toHaveLength(80);
    for (const cell of [undefined, null, "", "   ", 7, {}, [], [{ name: "x" }]]) expect(programName(cell)).toBeNull();
  });
});
