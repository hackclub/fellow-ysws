import { describe, expect, it } from "vitest";
import { availableSeconds, claimedBefore, minimumSeconds, type Claim } from "./hours";

const H = 3600;

describe("claimedBefore", () => {
  const claims: Claim[] = [
    { hackatimeId: "42", project: "my-startup", seconds: 12 * H, source: "application" },
    { hackatimeId: "42", project: "my-startup", seconds: 20 * H, source: "ship" },
    { hackatimeId: "77", project: "side-thing", seconds: 3 * H, source: "partner_fee" },
  ];

  it("adds the application snapshot and approved ships on the same account and project", () => {
    expect(claimedBefore(claims, "42", "my-startup")).toBe(32 * H);
    expect(availableSeconds(50 * H, claimedBefore(claims, "42", "my-startup"))).toBe(18 * H);
  });

  it("counts a partner's own fee project", () => {
    expect(availableSeconds(20 * H, claimedBefore(claims, "77", "side-thing"))).toBe(17 * H);
  });

  it("ignores another account with the same project name", () => {
    expect(claimedBefore(claims, "99", "my-startup")).toBe(0);
  });

  it("ignores a different project", () => {
    expect(claimedBefore(claims, "42", "new-thing")).toBe(0);
  });

  it("has nothing to subtract for an aid team's first ship", () => {
    expect(availableSeconds(30 * H, claimedBefore([], "42", "my-startup"))).toBe(30 * H);
  });

  it("matches an application with an unknown account on the project name", () => {
    expect(claimedBefore([{ hackatimeId: null, project: "my-startup", seconds: 5 * H, source: "application" }], "42", "my-startup")).toBe(5 * H);
  });

  it("only counts what callers pass: rejected and needs-changes ships are left out", () => {
    // A rejected ship's 15h isn't in the claims, so it's available again.
    expect(availableSeconds(15 * H, claimedBefore([], "77", "synth"))).toBe(15 * H);
  });
});

describe("availableSeconds", () => {
  it("floors at 0", () => {
    expect(availableSeconds(10 * H, 12 * H)).toBe(0);
    expect(availableSeconds(12 * H, 12 * H)).toBe(0);
  });
});

describe("minimumSeconds", () => {
  it("is 10 hours per person", () => {
    expect(minimumSeconds(1)).toBe(10 * H);
    expect(minimumSeconds(4)).toBe(40 * H);
  });
});
