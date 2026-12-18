import type { PublicProject } from "./public";

// What the projects feed sends to the browser for one project: plain values only, already worded,
// so the page the server draws and the parts loaded later are made from exactly the same thing.
// See openspec/changes/lite-facebook/design.md decision 5.

/** How many projects one part of the feed holds. */
export const FEED_PAGE_SIZE = 6;
const EXCERPT_MAX = 220;

export const SEARCH_QUERY_MAX = 80;
export const SEARCH_RESULTS_MAX = 50;

/** What a search is run on: trimmed and cut to the length a project name can be. Empty means there is nothing to search for. */
export const searchQuery = (raw: string | null | undefined) => (raw ?? "").trim().slice(0, SEARCH_QUERY_MAX).trim();

export type LikeView = { slug: string; count: number; liked: boolean; own: boolean };

export type FeedItem = {
  slug: string;
  name: string;
  ownerFirstName: string;
  releases: number;
  /** The day of the latest approved ship, as text. */
  lastShipped: string;
  excerpt: string;
  screenshotUrl: string | null;
  /** Where it stands among all public projects, from 1. */
  position: number;
  like: LikeView;
};

/** A date as the frame shows it. Always worded in UTC, so the server and the browser agree. */
export const feedDate = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export const excerpt = (text: string, max = EXCERPT_MAX) => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
};

export const releasesLabel = (n: number) => `${n} release${n === 1 ? "" : "s"}`;

/** "12 fellows like this", worded for none and for one. */
export const likesLabel = (n: number) => (n === 0 ? "no likes yet" : n === 1 ? "1 fellow likes this" : `${n} fellows like this`);

export const likeView = (p: PublicProject): LikeView => ({ slug: p.slug, count: p.likes, liked: p.likedByViewer, own: p.ownedByViewer });

export const feedItem = (p: PublicProject, position: number): FeedItem => ({
  slug: p.slug,
  name: p.name,
  ownerFirstName: p.ownerFirstName,
  releases: p.ships.length,
  lastShipped: feedDate(p.lastShippedAt),
  excerpt: excerpt(p.description),
  screenshotUrl: p.latestScreenshotUrl,
  position,
  like: likeView(p),
});
