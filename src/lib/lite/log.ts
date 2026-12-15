import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, gte, isNotNull, isNull, max } from "drizzle-orm";
import { db } from "@/db";
import { liteDays, liteLapseEntries, liteProjects } from "@/db/schema";
import { decrypt, encrypt } from "@/lib/crypto";
import { HackatimeUnavailableError } from "@/lib/hackatime";
import { lapseHosts } from "./config";
import { secondsByDay } from "./hackatime-days";
import { lapseBinding, liteKey, lockParticipant, projectBinding } from "./keys";
import { getParticipant } from "./participants";
import { ownedProject } from "./projects";
import { addDays, dayOf, startOfDay, type Day } from "./time";

export const LAPSE_MIN_MINUTES = 1;
export const LAPSE_MAX_MINUTES = 480;
export const JOURNAL_MIN = 100;
export const JOURNAL_MAX = 4000;

export type SyncResult = { ok: true } | { ok: false; reason: "not_joined" | "not_connected" | "unavailable"; message: string };

/**
 * Reads each project's coding time per day from Hackatime, with the participant's own token, and
 * replaces every day that isn't in a ship. Days in a ship under review and paid days keep their
 * `ship_id` and are never touched: the read starts the day after the last of them. Time from
 * before the project was created in Lite is never read.
 */
export async function syncHackatime(user: { id: string }, hackatimeToken: string | null, now: Date = new Date()): Promise<SyncResult> {
  const participant = await getParticipant(user.id);
  if (!participant) return { ok: false, reason: "not_joined", message: "join fellows lite first" };
  if (!hackatimeToken) return { ok: false, reason: "not_connected", message: "connect hackatime to read your coding time" };
  const tz = participant.timezone;
  const projects = await db().select().from(liteProjects).where(eq(liteProjects.userId, user.id));

  // Network first, outside any transaction.
  const reads: { projectId: string; fromDay: Day; byDay: Map<Day, number> }[] = [];
  try {
    for (const p of projects) {
      const [d] = await db()
        .select({ last: max(liteDays.day) })
        .from(liteDays)
        .where(and(eq(liteDays.projectId, p.id), isNotNull(liteDays.shipId)));
      const [e] = await db()
        .select({ last: max(liteLapseEntries.day) })
        .from(liteLapseEntries)
        .where(and(eq(liteLapseEntries.projectId, p.id), isNotNull(liteLapseEntries.shipId)));
      const lastFrozen = [d?.last, e?.last].filter((v): v is Day => !!v).sort().pop();
      const afterFrozen = lastFrozen ? startOfDay(addDays(lastFrozen, 1), tz) : null;
      const from = afterFrozen && afterFrozen > p.createdAt ? afterFrozen : p.createdAt;
      const name = decrypt<string>(p.hackatimeProjectEnc, projectBinding("hackatime_project_enc", p.id));
      reads.push({ projectId: p.id, fromDay: dayOf(from, tz), byDay: await secondsByDay(hackatimeToken, name, from, now, tz) });
    }
  } catch (e) {
    if (!(e instanceof HackatimeUnavailableError)) throw e;
    return { ok: false, reason: "unavailable", message: "hackatime can't be reached right now, so your days weren't updated" };
  }

  await db().transaction(async (tx) => {
    await lockParticipant(tx, user.id);
    for (const r of reads) {
      // Days Hackatime no longer reports go to 0; days in a ship are left exactly as they are.
      await tx
        .update(liteDays)
        .set({ hackatimeSeconds: 0, syncedAt: now })
        .where(and(eq(liteDays.projectId, r.projectId), gte(liteDays.day, r.fromDay), isNull(liteDays.shipId)));
      for (const [day, seconds] of r.byDay) {
        await tx
          .insert(liteDays)
          .values({ projectId: r.projectId, day, hackatimeSeconds: seconds, syncedAt: now })
          .onConflictDoUpdate({
            target: [liteDays.projectId, liteDays.day],
            set: { hackatimeSeconds: seconds, syncedAt: now },
            setWhere: isNull(liteDays.shipId),
          });
      }
    }
  });
  return { ok: true };
}

export type LapseInput = { projectId?: string; url?: string; minutes?: string; journal?: string };
export type LapseErrors = Partial<Record<"url" | "minutes" | "journal" | "form", string>>;
export type LapseResult = { ok: true; id: string; day: Day } | { ok: false; errors: LapseErrors };

/** An https link on an accepted Lapse host, without its fragment; or null. The server never fetches it. */
export function normalizeLapseUrl(raw: string, hosts: string[]): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || !hosts.includes(url.hostname.toLowerCase())) return null;
  if (url.pathname === "/" && !url.search) return null;
  url.hash = "";
  return url.toString();
}

/**
 * Logs business work: a Lapse link, how long it was, and what they learned. The entry is always
 * dated today in the participant's timezone, whatever the request says, and a link can only be
 * used once by anyone.
 */
export async function addLapseEntry(user: { id: string }, input: LapseInput, now: Date = new Date()): Promise<LapseResult> {
  const participant = await getParticipant(user.id);
  if (!participant) return { ok: false, errors: { form: "join fellows lite first" } };
  const project = await ownedProject(user.id, input.projectId ?? "");
  if (!project) return { ok: false, errors: { form: "that isn't your project" } };

  const errors: LapseErrors = {};
  const url = normalizeLapseUrl(input.url ?? "", lapseHosts());
  if (!url) errors.url = "paste the link to your lapse recording";
  const minutesRaw = (input.minutes ?? "").trim();
  const minutes = /^\d{1,4}$/.test(minutesRaw) ? Number(minutesRaw) : NaN;
  if (!(minutes >= LAPSE_MIN_MINUTES && minutes <= LAPSE_MAX_MINUTES)) {
    errors.minutes = `enter how long the recording is, from ${LAPSE_MIN_MINUTES} to ${LAPSE_MAX_MINUTES} minutes`;
  }
  const journal = (input.journal ?? "").trim();
  if (journal.length < JOURNAL_MIN) errors.journal = `write at least ${JOURNAL_MIN} characters about what you learned`;
  else if (journal.length > JOURNAL_MAX) errors.journal = `keep it under ${JOURNAL_MAX} characters`;
  if (!url || Object.keys(errors).length) return { ok: false, errors };

  const id = randomUUID();
  const day = dayOf(now, participant.timezone);
  try {
    await db().transaction(async (tx) => {
      await lockParticipant(tx, user.id);
      await tx.insert(liteDays).values({ projectId: project.id, day }).onConflictDoNothing();
      await tx.insert(liteLapseEntries).values({
        id,
        projectId: project.id,
        userId: user.id,
        day,
        urlEnc: encrypt(url, lapseBinding("url_enc", id)),
        urlKey: liteKey("lapse-link", url),
        minutes,
        journalEnc: encrypt(journal, lapseBinding("journal_enc", id)),
      });
    });
  } catch (e) {
    if (isUniqueViolation(e, "lite_lapse_entries_url_key_unique")) {
      return { ok: false, errors: { url: "that recording has already been logged" } };
    }
    throw e;
  }
  return { ok: true, id, day };
}

function isUniqueViolation(e: unknown, constraint: string): boolean {
  for (let cur: unknown = e; cur && typeof cur === "object"; cur = (cur as { cause?: unknown }).cause) {
    const err = cur as { code?: string; constraint?: string };
    if (err.code === "23505" && err.constraint === constraint) return true;
  }
  return false;
}

/** The owner can delete an entry until a submitted ship covers it. */
export async function deleteLapseEntry(user: { id: string }, entryId: string): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/i.test(entryId)) return false;
  const deleted = await db()
    .delete(liteLapseEntries)
    .where(and(eq(liteLapseEntries.id, entryId), eq(liteLapseEntries.userId, user.id), isNull(liteLapseEntries.shipId)))
    .returning({ id: liteLapseEntries.id });
  return deleted.length > 0;
}

export type LapseView = { id: string; day: Day; url: string; minutes: number; journal: string; struck: boolean; shipId: string | null };

export function lapseView(row: typeof liteLapseEntries.$inferSelect): LapseView {
  return {
    id: row.id,
    day: row.day,
    url: decrypt<string>(row.urlEnc, lapseBinding("url_enc", row.id)),
    minutes: row.minutes,
    journal: decrypt<string>(row.journalEnc, lapseBinding("journal_enc", row.id)),
    struck: !!row.struckAt,
    shipId: row.shipId,
  };
}

