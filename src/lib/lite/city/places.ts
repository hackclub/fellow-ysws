// The places on the Fellows Lite dashboard. Pure data, shared by the city and the plain dashboard so
// both always lead to the same pages. Paths are as the Lite host serves them.
// See openspec/changes/lite-city-shop/specs/lite-city-dashboard/spec.md.

export type PlaceId = "facebook" | "amazon" | "hq" | "yc";

export type Place = {
  id: PlaceId;
  /** The lettering on the building. */
  sign: string;
  /** Shown on hover and on the link: where the building leads. */
  label: string;
  /** One line under the link on the plain dashboard. */
  blurb: string;
  /** Where it leads, or null for a building that is locked. */
  href: string | null;
  /** The colour the screen fills with on the way in. */
  cover: string;
};

export const OPENING_SOON = "opening soon";

export const PLACES: readonly Place[] = [
  { id: "facebook", sign: "facebook", label: "projects", blurb: "see what other fellows have shipped.", href: "/projects", cover: "#3b5998" },
  { id: "amazon", sign: "amazon", label: "shop", blurb: "spend your alt coins.", href: "/shop", cover: "#1b232d" },
  { id: "hq", sign: "HQ", label: "your work", blurb: "your garage: daily log, ships and payouts.", href: "/hq", cover: "#e2502a" },
  { id: "yc", sign: "YC", label: OPENING_SOON, blurb: "other fellows' pitches.", href: null, cover: "#5b6168" },
];

export const placeById = (id: PlaceId): Place => PLACES.find((p) => p.id === id)!;

/**
 * A cookie remembering that this browser showed the city, so the next visit opens in the city's
 * layout at once. No personal data. Kept here, not with the client components, so the server can read it.
 */
export const CITY_COOKIE = "ff_lite_city";
