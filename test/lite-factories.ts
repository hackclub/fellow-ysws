import { randomUUID } from "node:crypto";
import { db } from "@/db";
import { liteDays, liteLapseEntries, liteLapseTime, liteParticipants, liteProjects, liteShips, type LiteEntryKind } from "@/db/schema";
import type { ShipContent } from "@/lib/applications/shared";
import { encrypt } from "@/lib/crypto";
import { lapseBinding, liteKey, projectBinding, shipBinding } from "@/lib/lite/keys";
import { makeUser } from "./factories";

// Fellows Lite rows for integration tests, written straight to the tables: a participant, and a
// project with as many approved ships as asked for. A project with none isn't public.

export async function makeParticipant(hcId?: string) {
  const u = await makeUser(hcId);
  await db().insert(liteParticipants).values({ userId: u.id, timezone: "UTC" });
  return u;
}

let made = 0;

export type MadeProject = { id: string; slug: string; ownerId: string };

export async function makeLiteProject(
  ownerId: string,
  opts: { name?: string; description?: string; hidden?: boolean; ships?: number; approvedAt?: Date; shipStatus?: "approved" | "submitted" | "rejected" } = {},
): Promise<MadeProject> {
  const id = randomUUID();
  const n = ++made;
  const slug = `p${n}-${id.slice(0, 6)}`;
  await db()
    .insert(liteProjects)
    .values({
      id,
      userId: ownerId,
      slug,
      nameEnc: encrypt(opts.name ?? `Project ${n}`, projectBinding("name_enc", id)),
      descriptionEnc: encrypt(opts.description ?? "a thing that does a thing", projectBinding("description_enc", id)),
      hackatimeProjectEnc: encrypt(`ht-${n}`, projectBinding("hackatime_project_enc", id)),
      hackatimeIdEnc: encrypt("42", projectBinding("hackatime_id_enc", id)),
      hackatimeKey: id,
      hiddenAt: opts.hidden ? new Date() : null,
    });
  const ships = opts.ships ?? 1;
  const last = opts.approvedAt ?? new Date();
  for (let i = 1; i <= ships; i++) {
    // The newest ship carries `approvedAt`; each earlier one was approved a day before the next.
    await approveShip(id, i, new Date(last.getTime() - (ships - i) * 86_400_000), opts.shipStatus);
  }
  return { id, slug, ownerId };
}

/** Adds one decided ship to a project. Approved unless told otherwise. */
export async function approveShip(projectId: string, number: number, at: Date = new Date(), status: "approved" | "submitted" | "rejected" = "approved") {
  const id = randomUUID();
  const content: ShipContent = { codeUrl: "https://github.com/x/y", playableUrl: "https://y.example.com", description: `ship ${number} notes` };
  await db()
    .insert(liteShips)
    .values({ id, projectId, number, status, contentEnc: encrypt(content, shipBinding("content_enc", id)), submittedAt: at, decidedAt: status === "submitted" ? null : at });
  return id;
}

/**
 * Adds a journal entry to a project on a day, as if the day had already been read from Hackatime:
 * with `seconds`, the entry links to a recording that long, inside a day at least that long.
 */
export async function makeEntry(
  project: MadeProject,
  day: string,
  opts: { kind?: LiteEntryKind; journal?: string; seconds?: number; shipId?: string | null; struck?: boolean } = {},
) {
  const id = randomUUID();
  const url = opts.seconds ? `https://lapse.hackclub.com/timelapse/${id.slice(0, 8)}` : null;
  await db()
    .insert(liteDays)
    .values({ projectId: project.id, day, hackatimeSeconds: opts.seconds ?? 0, lapseSeconds: opts.seconds ?? 0, shipId: opts.shipId ?? null })
    .onConflictDoNothing();
  await db()
    .insert(liteLapseEntries)
    .values({
      id,
      projectId: project.id,
      userId: project.ownerId,
      day,
      kind: opts.kind ?? "business",
      urlEnc: url ? encrypt(url, lapseBinding("url_enc", id)) : null,
      urlKey: url ? liteKey("lapse-link", url) : null,
      journalEnc: encrypt(opts.journal ?? "what i did, what i learned, and how i thought about it.", lapseBinding("journal_enc", id)),
      shipId: opts.shipId ?? null,
      struckAt: opts.struck ? new Date() : null,
      struckByUserId: opts.struck ? project.ownerId : null,
    });
  if (opts.seconds) await db().insert(liteLapseTime).values({ entryId: id, day, seconds: opts.seconds });
  return id;
}
