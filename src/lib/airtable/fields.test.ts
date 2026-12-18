import { describe, expect, it } from "vitest";
import { buildFields, githubOwner, splitName } from "./fields";

const content = {
  hackatimeProject: "big-project",
  codeUrl: "https://github.com/orpheus/big-project",
  playableUrl: "https://big.example.com",
  description: "a game",
  heardFrom: "slack",
};
const pii = { hcId: "ident!x", name: "Orpheus the Dino", email: "o@example.com", slackId: "U1" };

describe("buildFields", () => {
  it("maps a project review onto the YSWS table, capping hours at 2", () => {
    const f = buildFields({
      content,
      screenshotUrl: "https://screenshots.example/screenshots/example.webp",
      pii,
      hackatimeId: "8997",
      loggedSeconds: 5 * 3600 + 30 * 60,
      cappedSeconds: 7200,
      submittedAt: new Date("2026-11-11T10:00:00Z"),
      justification: "solid demo",
    });
    expect(f).toMatchObject({
      "Code URL": content.codeUrl,
      "Playable URL": content.playableUrl,
      "How did you hear about this?": "slack",
      "First Name": "Orpheus",
      "Last Name": "the Dino",
      Email: "o@example.com",
      Description: "a game",
      Screenshot: [{ url: "https://screenshots.example/screenshots/example.webp" }],
      "GitHub Username": "orpheus",
      "Optional - Override Hours Spent": 2,
      "Justification - Submitter Hackatime ID": "8997",
      "Justification - Hackatime Project Name(s) + Date Range(s)": "big-project (all time, through 2026-11-11)",
      "Justification - Additional Justification": "solid demo",
    });
    const why = f["Optional - Override Hours Spent Justification"] as string;
    expect(why).toContain("Hackatime ID: 8997");
    expect(why).toContain("5.5h logged");
    expect(why).toContain("Reviewer justification:\nsolid demo");
  });

  it("never ticks the Unified YSWS submit box and leaves unknown fields out", () => {
    const f = buildFields({ content, screenshotUrl: null, pii: { ...pii, email: null }, hackatimeId: null, loggedSeconds: 7200, cappedSeconds: 7200, submittedAt: new Date(), justification: null });
    expect(f).not.toHaveProperty("Automation - Submit to Unified YSWS");
    for (const k of ["Screenshot", "Email", "Birthday", "City", "Justification - Submitter Hackatime ID", "Justification - Additional Justification"]) {
      expect(f).not.toHaveProperty(k);
    }
  });

  it("uses Hack Club Auth's address, birthday and name parts when present", () => {
    const f = buildFields({
      content,
      screenshotUrl: null,
      pii: {
        ...pii,
        givenName: "Orph",
        familyName: "Eus",
        birthdate: "2009-04-01",
        address: { line1: "15 Falls Rd", line2: null, city: "Shelburne", state: "VT", postalCode: "05482", country: "US" },
      },
      hackatimeId: "1",
      loggedSeconds: 7200,
      cappedSeconds: 7200,
      submittedAt: new Date(),
      justification: "ok",
    });
    expect(f).toMatchObject({
      "First Name": "Orph",
      "Last Name": "Eus",
      Birthday: "2009-04-01",
      "Address (Line 1)": "15 Falls Rd",
      City: "Shelburne",
      "State / Province": "VT",
      "ZIP / Postal Code": "05482",
      Country: "US",
    });
    expect(f).not.toHaveProperty("Address (Line 2)");
  });
});

describe("buildFields — ships", () => {
  const content = {
    hackatimeProject: "big-project",
    codeUrl: "https://github.com/orpheus/big-project",
    playableUrl: "https://big.example.com",
    description: "the prototype",
  };
  const base = {
    content,
    screenshotUrl: null,
    pii,
    hackatimeId: "8997",
    loggedSeconds: 50 * 3600,
    cappedSeconds: 18 * 3600,
    submittedAt: new Date("2026-12-01T10:00:00Z"),
    justification: "real prototype",
  };

  it("names every Hackatime project a member's hours came from, each with its time", () => {
    const several = { ...content, hackatimeProject: "", hackatimeProjects: [{ name: "app", seconds: 30 * 3600 }, { name: "api", seconds: 20 * 3600 }] };
    const f = buildFields({ ...base, content: several, ship: { number: 2, claimedBeforeSeconds: 32 * 3600 } });
    expect(f["Justification - Hackatime Project Name(s) + Date Range(s)"]).toBe("app, api (all time, through 2026-12-01; the first 32h were claimed before)");
    const why = f["Optional - Override Hours Spent Justification"] as string;
    expect(why).toContain("Hackatime projects: app (30h), api (20h); 50h logged in total as of 2026-12-01");
    expect(why).toContain("32h on these projects were claimed before");
    // One project still reads as it always did.
    const one = buildFields({ ...base, ship: { number: 2, claimedBeforeSeconds: 0 } })["Optional - Override Hours Spent Justification"] as string;
    expect(one).toContain("Hackatime project: big-project (50h logged as of 2026-12-01)");
    expect(one).toContain("nothing on this project was claimed before");
  });

  it("leaves 'how did you hear' out and reports the member's hours in the ship", () => {
    const f = buildFields({ ...base, ship: { number: 2, claimedBeforeSeconds: 32 * 3600 } });
    expect(f).not.toHaveProperty("How did you hear about this?");
    expect(f["Optional - Override Hours Spent"]).toBe(18);
    expect(f["Justification - Hackatime Project Name(s) + Date Range(s)"]).toBe(
      "big-project (all time, through 2026-12-01; the first 32h were claimed before)",
    );
  });

  it("names the ship and the hours claimed before in the justification", () => {
    const why = buildFields({ ...base, ship: { number: 2, claimedBeforeSeconds: 32 * 3600 } })["Optional - Override Hours Spent Justification"] as string;
    expect(why).toContain("FELLOWS FUND™ prototype ship #2");
    expect(why).toContain("32h on this project were claimed before (at application or in earlier ships); 18h counted in this ship.");
    expect(why).toContain("Reviewer justification:\nreal prototype");
    expect(why).not.toContain("capped");
  });

  it("says nothing was claimed before on a fresh project", () => {
    const f = buildFields({ ...base, loggedSeconds: 12 * 3600, cappedSeconds: 12 * 3600, ship: { number: 1, claimedBeforeSeconds: 0 } });
    expect(f["Optional - Override Hours Spent"]).toBe(12);
    expect(f["Optional - Override Hours Spent Justification"]).toContain("12h counted in this ship; nothing on this project was claimed before.");
    expect(f["Justification - Hackatime Project Name(s) + Date Range(s)"]).toBe("big-project (all time, through 2026-12-01)");
  });
});

describe("helpers", () => {
  it("splits names and reads GitHub owners", () => {
    expect(splitName({ ...pii, name: "Ada" })).toEqual({ first: "Ada", last: null });
    expect(splitName({ ...pii, name: null })).toEqual({ first: null, last: null });
    expect(githubOwner("https://github.com/hackclub/site.git")).toBe("hackclub");
    expect(githubOwner("https://gitlab.com/a/b")).toBeNull();
  });
});
