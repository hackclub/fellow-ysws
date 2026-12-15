import { describe, expect, it } from "vitest";
import { parseAddress } from "@/lib/auth/providers";
import { mockAddressFor } from "@/lib/test-mode-identity";
import { addressLines, shippable } from "./address";

// The three kinds of test identity the mock Hack Club Auth can return, read the way sign-in reads them.
const claim = (sub: string) => parseAddress(mockAddressFor(sub));

describe("the mock provider's addresses", () => {
  it("gives an ordinary identity a full address", () => {
    const a = claim("ident!buyer");
    expect(a).toEqual({ line1: "15 Falls Rd", line2: null, city: "Shelburne", state: "VT", postalCode: "05482", country: "US" });
    expect(shippable(a)).toBe(true);
  });

  it("gives a 'noaddr' identity no address at all", () => {
    expect(mockAddressFor("ident!noaddr-1")).toBeUndefined();
    expect(claim("ident!noaddr-1")).toBeNull();
    expect(shippable(claim("ident!noaddr-1"))).toBe(false);
  });

  it("gives a 'badaddr' identity an address that can't be shipped to", () => {
    const a = claim("ident!badaddr-1");
    expect(a).toMatchObject({ line1: null, city: "Shelburne", postalCode: null, country: "US" });
    expect(shippable(a)).toBe(false);
  });
});

describe("shippable", () => {
  const full = { line1: "1 Main St", line2: null, city: "Burlington", state: null, postalCode: "05401", country: "US" };

  it("needs a first line, city, postal code and country, and nothing else", () => {
    expect(shippable(full)).toBe(true);
    for (const key of ["line1", "city", "postalCode", "country"] as const) expect(shippable({ ...full, [key]: null }), key).toBe(false);
    expect(shippable(null)).toBe(false);
    expect(shippable(undefined)).toBe(false);
  });

  it("lays an address out as label lines, skipping what's missing", () => {
    expect(addressLines(full)).toEqual(["1 Main St", "Burlington, 05401", "US"]);
    expect(addressLines({ ...full, line2: "Apt 4", state: "VT" })).toEqual(["1 Main St", "Apt 4", "Burlington, VT, 05401", "US"]);
  });
});
