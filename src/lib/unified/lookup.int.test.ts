import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fake, installFakeProviders } from "../../../test/fake-providers";
import { disableUnified, enableUnified } from "../../../test/unified";
import { emailFormula, lookupEmail, lookupPerson, lookupRepo, programName, repoFormula, repoKey, repoTakenError, repoTakenMessage, sameRepo } from "./lookup";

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

describe("matching a repository", () => {
  it("compares the canonical repository, lowercased and without its scheme", () => {
    expect(repoKey("https://github.com/You/App")).toBe("github.com/you/app");
    expect(repoKey("http://www.github.com/You/App.git")).toBe("github.com/you/app");
    expect(repoKey("https://github.com/you/app/tree/main")).toBe("github.com/you/app");
    expect(repoKey("https://gitlab.com/Group/Sub/App/-/tree/main")).toBe("gitlab.com/group/sub/app");
    expect(repoKey("https://codeberg.org/you/app/")).toBe("codeberg.org/you/app");
    for (const not of ["https://example.com/you/app", "github.com/you/app", "", null, undefined]) expect(repoKey(not)).toBeNull();
  });

  it("matches other spellings of the same repository and nothing that only starts like it", () => {
    const key = "github.com/you/app";
    for (const same of ["http://www.github.com/You/App.git", "https://github.com/you/app/", "https://github.com/YOU/APP/tree/main?tab=readme", " https://github.com/you/app "]) {
      expect(sameRepo(same, key)).toBe(true);
    }
    for (const other of ["https://github.com/you/app-2", "https://github.com/you/application", "https://github.com/someone/you/app", "https://gitlab.com/you/app", "see github.com/you/app", 7, null, ["https://github.com/you/app"]]) {
      expect(sameRepo(other, key)).toBe(false);
    }
  });

  it("writes the key into the formula as one escaped literal", () => {
    expect(repoFormula("Code URL", "github.com/you/app")).toBe("FIND('github.com/you/app', LOWER({Code URL})) > 0");
    expect(repoFormula("Code URL", "a\\'b")).toBe("FIND('a\\\\\\'b', LOWER({Code URL})) > 0");
  });

  it("names the program when there is one", () => {
    expect(repoTakenMessage("Arcade")).toBe("this project was already submitted to Arcade. submit something you haven't shipped to a hack club program");
    expect(repoTakenMessage(null)).toBe("this project was already submitted to another hack club program. submit something you haven't shipped before");
  });
});

describe("lookupRepo", () => {
  it("says taken when a record has the repository, however it's spelled there", async () => {
    fake.unifiedRepos.set("http://www.github.com/You/App.git", ["Arcade"]);
    expect(await lookupRepo("https://github.com/you/app/tree/main")).toEqual({ result: "taken", program: null });
  });

  it("names the program when the program field is set", async () => {
    enableUnified({ UNIFIED_PROGRAM_FIELD: "YSWS–Name" });
    fake.unifiedRepos.set("https://github.com/you/app", "Arcade");
    expect(await lookupRepo("https://github.com/You/App")).toEqual({ result: "taken", program: "Arcade" });
    expect(fake.unifiedCalls[0].fields).toEqual(["Code URL", "YSWS–Name"]);
  });

  it("says clear when no record has it, and when the only candidates just start like it", async () => {
    expect(await lookupRepo("https://github.com/you/app")).toEqual({ result: "clear", program: null });
    fake.unifiedRepos.set("https://github.com/you/app-2", "Arcade");
    fake.unifiedRepos.set("https://github.com/you/application", "Arcade");
    expect(await lookupRepo("https://github.com/you/app")).toEqual({ result: "clear", program: null });
  });

  it("finds the real match among look-alikes", async () => {
    fake.unifiedRepos.set("https://github.com/you/app-2", "Arcade");
    fake.unifiedRepos.set("https://github.com/you/app/", "High Seas");
    enableUnified({ UNIFIED_PROGRAM_FIELD: "Program" });
    expect(await lookupRepo("https://github.com/you/app")).toEqual({ result: "taken", program: "High Seas" });
  });

  it.each([429, 401, 403, 422, 500, 503])("is unavailable when the unified database answers %i", async (status) => {
    fake.unifiedRepos.set("https://github.com/you/app", "Arcade");
    fake.unifiedFailStatus = status;
    expect((await lookupRepo("https://github.com/you/app")).result).toBe("unavailable");
  });

  it("is unavailable when the body is malformed or the request throws", async () => {
    fake.unifiedMalformed = true;
    expect((await lookupRepo("https://github.com/you/app")).result).toBe("unavailable");
    fake.unifiedMalformed = false;
    fake.unifiedDown = true;
    expect((await lookupRepo("https://github.com/you/app")).result).toBe("unavailable");
  });

  it("is unavailable when the request times out", async () => {
    const realFetch = globalThis.fetch;
    globalThis.fetch = (() => Promise.reject(new DOMException("timed out", "TimeoutError"))) as typeof fetch;
    try {
      expect((await lookupRepo("https://github.com/you/app")).result).toBe("unavailable");
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it("is unavailable, without a request, when it isn't configured or the URL isn't a repository", async () => {
    expect((await lookupRepo("https://example.com/x")).result).toBe("unavailable");
    disableUnified();
    expect((await lookupRepo("https://github.com/you/app")).result).toBe("unavailable");
    expect(fake.unifiedCalls).toEqual([]);
  });

  it("only reads: one GET naming the repository, asking for the code URL alone, with nothing about the person", async () => {
    await lookupRepo("https://github.com/You/App");
    expect(fake.unifiedCalls).toEqual([
      { method: "GET", formula: "FIND('github.com/you/app', LOWER({Code URL})) > 0", fields: ["Code URL"], maxRecords: null, pageSize: "100" },
    ]);
  });

  it("uses the configured code URL field", async () => {
    enableUnified({ UNIFIED_CODE_URL_FIELD: "Repo" });
    fake.unifiedRepos.set("https://github.com/you/app", "Arcade");
    expect((await lookupRepo("https://github.com/you/app")).result).toBe("taken");
    expect(fake.unifiedCalls[0].fields).toEqual(["Repo"]);
  });
});

describe("repoTakenError", () => {
  it("gives the message for a taken repository and nothing for a clear one", async () => {
    enableUnified({ UNIFIED_PROGRAM_FIELD: "Program" });
    fake.unifiedRepos.set("https://github.com/you/app", "Arcade");
    expect(await repoTakenError("https://github.com/you/app")).toBe(repoTakenMessage("Arcade"));
    expect(await repoTakenError("https://github.com/you/other")).toBeNull();
  });

  it("never looks up one of the team's own repositories", async () => {
    fake.unifiedRepos.set("https://github.com/you/app", "Arcade");
    expect(await repoTakenError("https://github.com/you/app", [undefined, "https://github.com/You/App"])).toBeNull();
    expect(fake.unifiedCalls).toEqual([]);
    expect(await repoTakenError("https://github.com/you/app", ["https://github.com/you/app-2"])).toBe(repoTakenMessage(null));
  });

  it("lets the submit through when the unified database can't answer", async () => {
    fake.unifiedRepos.set("https://github.com/you/app", "Arcade");
    fake.unifiedDown = true;
    expect(await repoTakenError("https://github.com/you/app")).toBeNull();
    disableUnified();
    expect(await repoTakenError("https://github.com/you/app")).toBeNull();
  });
});
