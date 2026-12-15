// What the mock Hack Club Auth (src/app/test-oauth) says about a test identity. Only used in test mode.

// Same shape as Hack Club Auth's `address` claim (the user's primary address).
export const MOCK_ADDRESS = { street_address: "15 Falls Rd", locality: "Shelburne", region: "VT", postal_code: "05482", country: "US" };

/**
 * The `address` claim for a test identity. Everyone has a full address, except ids containing
 * "noaddr" (no address on file: the claim is absent) and "badaddr" (an address with no street or
 * postal code), so tests of the Fellows Lite checkout can sign in as each kind.
 */
export function mockAddressFor(sub: string): Record<string, string> | undefined {
  if (sub.includes("noaddr")) return undefined;
  if (sub.includes("badaddr")) return { locality: "Shelburne", region: "VT", country: "US" };
  return MOCK_ADDRESS;
}
