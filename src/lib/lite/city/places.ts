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
  /** What the dashboard tour says about it. */
  tour: string;
  /** The colour the screen fills with on the way in. */
  cover: string;
};

export const OPENING_SOON = "opening soon";

export const PLACES: readonly Place[] = [
  { id: "facebook", sign: "facebook", label: "projects", blurb: "see what other fellows have shipped.", href: "/projects", tour: "Everything other fellows have shipped, open to anyone. When one of your ships is approved, your project shows up here too.", cover: "#2f6fed" },
  { id: "amazon", sign: "amazon", label: "shop", blurb: "spend your coins.", href: "/shop", tour: "The shop. Approved ships pay coins, and this is where you spend them. Orders are posted to the address you keep at Hack Club Auth.", cover: "#1b232d" },
  { id: "hq", sign: "HQ", label: "your work", blurb: "your projects, daily log and payouts.", href: "/hq", tour: "Your desk. Start a project here, see today's coding time and your streak, and send a ship for review when you have something to show.", cover: "#e2502a" },
  { id: "yc", sign: "YC", label: OPENING_SOON, blurb: "other fellows' pitches.", href: null, tour: "Pitches from other fellows will live here. It isn't open yet, so the building stays locked for now.", cover: "#5b6168" },
];

export const placeById = (id: PlaceId): Place => PLACES.find((p) => p.id === id)!;

/** The order the dashboard tour visits the places in: where work starts first, the locked one last. */
export const TOUR_ORDER: readonly PlaceId[] = ["hq", "facebook", "amazon", "yc"];

/**
 * A cookie remembering that this browser showed the city, so the next visit opens in the city's
 * layout at once. No personal data. Kept here, not with the client components, so the server can read it.
 */
export const CITY_COOKIE = "ff_lite_city";
