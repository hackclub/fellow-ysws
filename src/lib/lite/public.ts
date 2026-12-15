import "server-only";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { liteLapseEntries, liteProjects, liteShips } from "@/db/schema";
import type { ShipContent } from "@/lib/applications/shared";
import { firstName } from "@/lib/applications/portal";
import { loadUser } from "@/lib/auth/session";
import { decrypt } from "@/lib/crypto";
import { screenshotUrl } from "@/lib/screenshots/store";
import { lapseBinding, shipBinding } from "./keys";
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
  journal: { day: Day; minutes: number; text: string }[];
};

export type PublicProject = {
  slug: string;
  name: string;
  description: string;
  ownerFirstName: string;
  latestScreenshotUrl: string | null;
  lastShippedAt: Date;
  ships: PublicShip[];
};

const ownerName = async (userId: string) => firstName((await loadUser(userId))?.name ?? null) ?? "A hack clubber";

async function build(projects: (typeof liteProjects.$inferSelect)[], withJournal: boolean): Promise<PublicProject[]> {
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
          .map((e) => ({ day: e.day, minutes: e.minutes, text: decrypt<string>(e.journalEnc, lapseBinding("journal_enc", e.id)) })),
      };
    });
    out.push({
      slug: view.slug,
      name: view.name,
      description: view.description,
      ownerFirstName: await ownerName(p.userId),
      latestScreenshotUrl: publicShips[0].screenshotUrl,
      lastShippedAt: publicShips[0].approvedAt,
      ships: publicShips,
    });
  }
  return out;
}

/** Every public project, most recently approved ship first. Hidden projects are never listed. */
export async function publicProjects(): Promise<PublicProject[]> {
  const rows = await db().select().from(liteProjects).where(isNull(liteProjects.hiddenAt));
  return (await build(rows, false)).sort((a, b) => b.lastShippedAt.getTime() - a.lastShippedAt.getTime());
}

/** One public project, or null when it is hidden, has no approved ship, or doesn't exist. */
export async function publicProject(slug: string): Promise<PublicProject | null> {
  if (!/^[a-z0-9-]{1,60}$/.test(slug)) return null;
  const rows = await db()
    .select()
    .from(liteProjects)
    .where(and(eq(liteProjects.slug, slug), isNull(liteProjects.hiddenAt)))
    .limit(1);
  return (await build(rows, true))[0] ?? null;
}
