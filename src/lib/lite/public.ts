import "server-only";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { liteLapseEntries, liteProjects, liteShips, type LiteEntryKind } from "@/db/schema";
import type { ShipContent } from "@/lib/applications/shared";
import { firstName } from "@/lib/applications/portal";
import { loadUser } from "@/lib/auth/session";
import { decrypt } from "@/lib/crypto";
import { screenshotUrl } from "@/lib/screenshots/store";
import { lapseBinding, projectBinding, shipBinding } from "./keys";
import { SEARCH_QUERY_MAX, SEARCH_RESULTS_MAX, searchQuery } from "./feed";
import { likesFor } from "./likes";
import { projectView } from "./projects";
import type { Day } from "./time";

// What anyone can see, signed in or not. Only approved ships and the journal entries they paid are
// ever read here: no drafts, nothing under review, nothing rejected or struck, and of the owner
// only a first name.

export type PublicShip = {
  number: number;
  approvedAt: Date;
  codeUrl: string;
  playableUrl: string;
  description: string;
  screenshotUrl: string | null;
  /** The journal entries this ship paid, newest first. `text` is markdown as the maker typed it. */
  journal: { day: Day; kind: LiteEntryKind; text: string }[];
};

export type PublicProject = {
  slug: string;
  name: string;
  description: string;
  ownerFirstName: string;
  latestScreenshotUrl: string | null;
  lastShippedAt: Date;
  ships: PublicShip[];
  /** How many participants like it. Who they are is never read. */
  likes: number;
  /** Whether the person looking is one of them, and whether the project is theirs. Worked out here, so no user id leaves the server. */
  likedByViewer: boolean;
  ownedByViewer: boolean;
};

const ownerName = async (userId: string) => firstName((await loadUser(userId))?.name ?? null) ?? "A hack clubber";

type Row = typeof liteProjects.$inferSelect;

/** The public view of these projects, in the order given. A project with no approved ship is left out. */
async function build(projects: Row[], withJournal: boolean, viewerId: string | null): Promise<PublicProject[]> {
  if (!projects.length) return [];
  const ids = projects.map((p) => p.id);
  const ships = await db()
    .select()
    .from(liteShips)
    .where(and(inArray(liteShips.projectId, ids), eq(liteShips.status, "approved")));
  const entries =
    withJournal && ships.length
      ? await db()
          .select()
          .from(liteLapseEntries)
          .where(and(inArray(liteLapseEntries.shipId, ships.map((s) => s.id)), isNull(liteLapseEntries.struckAt)))
      : [];
  const likes = await likesFor(ids, viewerId);
  const names = new Map<string, Promise<string>>();
  const out: PublicProject[] = [];
  for (const p of projects) {
    const mine = ships.filter((s) => s.projectId === p.id && s.decidedAt).sort((a, b) => b.number! - a.number!);
    // Not public until a ship is approved.
    if (!mine.length) continue;
    const view = projectView(p);
    const publicShips = mine.map((s): PublicShip => {
      const content = decrypt<ShipContent>(s.contentEnc, shipBinding("content_enc", s.id));
      return {
        number: s.number!,
        approvedAt: s.decidedAt!,
        codeUrl: content.codeUrl,
        playableUrl: content.playableUrl,
        description: content.description,
        screenshotUrl: screenshotUrl(content.screenshotKey),
        journal: entries
          .filter((e) => e.shipId === s.id)
          .sort((a, b) => (a.day < b.day ? 1 : -1))
          .map((e) => ({ day: e.day, kind: e.kind, text: decrypt<string>(e.journalEnc, lapseBinding("journal_enc", e.id)) })),
      };
    });
    if (!names.has(p.userId)) names.set(p.userId, ownerName(p.userId));
    const liked = likes(p.id);
    out.push({
      slug: view.slug,
      name: view.name,
      description: view.description,
      ownerFirstName: await names.get(p.userId)!,
      latestScreenshotUrl: publicShips[0].screenshotUrl,
      lastShippedAt: publicShips[0].approvedAt,
      ships: publicShips,
      likes: liked.count,
      likedByViewer: liked.mine,
      ownedByViewer: viewerId !== null && p.userId === viewerId,
    });
  }
  return out;
}

// The order of the feed and of search results: the project whose latest approved ship is newest
// comes first, and two approved in the same millisecond go by slug. Both halves are things a
// visitor can already see, so the pair is also the cursor a page of the feed continues from.
const approvedMs = sql`floor(extract(epoch from max(s.decided_at)) * 1000)::bigint`;
const publicRows = sql`
  FROM ${liteProjects} p
  JOIN ${liteShips} s ON s.project_id = p.id AND s.status = 'approved' AND s.decided_at IS NOT NULL
  WHERE p.hidden_at IS NULL
  GROUP BY p.id`;

const CURSOR = /^(\d{1,15})\.([a-z0-9-]{1,60})$/;
type Cursor = { ms: string; slug: string };

/** Reads a feed cursor. Anything that isn't one is treated as no cursor: the feed starts from the top. */
export function parseCursor(value: string | null | undefined): Cursor | null {
  const m = typeof value === "string" ? CURSOR.exec(value) : null;
  return m ? { ms: m[1], slug: m[2] } : null;
}

export type PublicPage = {
  projects: PublicProject[];
  /** Where the next, older part starts, or null when this part ends the feed. */
  next: string | null;
  /** How many public projects there are, and where this part's first one stands among them (from 1). */
  total: number;
  start: number;
};

/**
 * One part of the feed: up to `limit` public projects, newest approved ship first, starting after
 * `after`. Only these are decrypted. Continuing from a cursor and not from a count is what keeps a
 * project from showing twice, or being skipped, when a ship is approved while someone is browsing.
 */
export async function publicProjectsPage(after: string | null | undefined, limit: number, viewerId: string | null): Promise<PublicPage> {
  const cursor = parseCursor(after);
  const older = cursor ? sql`HAVING (${approvedMs}, p.slug) < (${cursor.ms}::bigint, ${cursor.slug})` : sql``;
  const page = await db().execute<{ id: string; slug: string; ms: string }>(
    sql`SELECT p.id, p.slug, ${approvedMs} AS ms ${publicRows} ${older} ORDER BY ms DESC, p.slug DESC LIMIT ${limit + 1}`,
  );
  const counts = await db().execute<{ total: number; before: number }>(
    sql`WITH pub AS (SELECT p.slug, ${approvedMs} AS ms ${publicRows})
        SELECT count(*)::int AS total, ${cursor ? sql`(count(*) FILTER (WHERE (ms, slug) >= (${cursor.ms}::bigint, ${cursor.slug})))::int` : sql`0`} AS before FROM pub`,
  );
  const shown = page.rows.slice(0, limit);
  const rows = shown.length ? await db().select().from(liteProjects).where(inArray(liteProjects.id, shown.map((r) => r.id))) : [];
  const projects = await build(shown.flatMap((r) => rows.find((x) => x.id === r.id) ?? []), false, viewerId);
  const last = shown.at(-1);
  return {
    projects,
    next: page.rows.length > limit && last ? `${last.ms}.${last.slug}` : null,
    total: counts.rows[0].total,
    start: counts.rows[0].before + 1,
  };
}

export { SEARCH_QUERY_MAX, SEARCH_RESULTS_MAX, searchQuery };

export type SearchResult = { query: string; projects: PublicProject[]; more: boolean };

/**
 * Public projects whose name contains the query, ignoring case, newest approved ship first. Only the
 * name is matched. Names are encrypted, so the database can't do this: every public project's name is
 * decrypted here and compared. See openspec/changes/lite-facebook/design.md decision 7.
 */
export async function searchPublicProjects(raw: string | null | undefined, viewerId: string | null): Promise<SearchResult | null> {
  const query = searchQuery(raw);
  if (!query) return null;
  const needle = query.toLowerCase();
  const all = await db().execute<{ id: string; name_enc: string }>(sql`SELECT p.id, p.name_enc ${publicRows} ORDER BY ${approvedMs} DESC, p.slug DESC`);
  const matched = all.rows.filter((r) => decrypt<string>(r.name_enc, projectBinding("name_enc", r.id)).toLowerCase().includes(needle));
  const shown = matched.slice(0, SEARCH_RESULTS_MAX);
  const rows = shown.length ? await db().select().from(liteProjects).where(inArray(liteProjects.id, shown.map((r) => r.id))) : [];
  const projects = await build(shown.flatMap((r) => rows.find((x) => x.id === r.id) ?? []), false, viewerId);
  return { query, projects, more: matched.length > SEARCH_RESULTS_MAX };
}

/** One public project, or null when it is hidden, has no approved ship, or doesn't exist. */
export async function publicProject(slug: string, viewerId: string | null = null): Promise<PublicProject | null> {
  if (!/^[a-z0-9-]{1,60}$/.test(slug)) return null;
  const rows = await db()
    .select()
    .from(liteProjects)
    .where(and(eq(liteProjects.slug, slug), isNull(liteProjects.hiddenAt)))
    .limit(1);
  return (await build(rows, true, viewerId))[0] ?? null;
}
