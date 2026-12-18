import { describe, expect, it } from "vitest";
import { applicationsClosed, closedFor } from "./deadline";

describe("application deadline", () => {
  it("is open through 11:59 pm EST on January 15", () => {
    expect(applicationsClosed(new Date("2027-01-15T23:59:59-05:00"))).toBe(false);
  });

  it("is closed from midnight EST on January 16", () => {
    expect(applicationsClosed(new Date("2027-01-16T00:00:00-05:00"))).toBe(true);
  });

  it("still lets a needs-changes application be fixed after the deadline", () => {
    const after = new Date("2027-02-01T12:00:00Z");
    expect(closedFor("rejected_malformed", after)).toBe(false);
    expect(closedFor(undefined, after)).toBe(true);
    expect(closedFor("rejected_cut", after)).toBe(true);
  });
});
