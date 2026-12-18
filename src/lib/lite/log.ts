import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, gte, inArray, isNotNull, isNull, max } from "drizzle-orm";
import { db } from "@/db";
import { LITE_ENTRY_KINDS, liteDays, liteLapseEntries, liteLapseTime, liteProjects, type LiteEntryKind } from "@/db/schema";
import { decrypt, encrypt } from "@/lib/crypto";
import { HackatimeUnavailableError } from "@/lib/hackatime";
import { lapseHosts } from "./config";
import { fetchLapseBeats, fetchSpans, spanSecondsByDay } from "./hackatime-days";
import { lapseLinkId, lapseRecordings, lapseTime, mergeSpans, type LapseTime, type Recordings, type Span } from "./lapse-time";
import { lapseBinding, liteKey, lockParticipant } from "./keys";
import { getParticipant } from "./participants";
import { hackatimeLinks, ownedProject } from "./projects";
import { addDays, dayOf, startOfDay, type Day } from "./time";

export { JOURNAL_MAX, JOURNAL_MIN } from "./journal";
import { JOURNAL_MAX, JOURNAL_MIN } from "./journal";

export type SyncResult = { ok: true } | { ok: false; reason: "not_joined" | "not_connected" | "unavailable"; message: string };

/**
 * Reads each project's time per day from Hackatime, with the participant's own token, and replaces
 * every day that isn't in a ship. A project linked to several Hackatime projects gets the time on
 * all of them, with any stretch two of them share counted once. For each day: how long it was, how much of that was recorded with Lapse, and
 * the time each journal entry's recording carries. Days in a ship under review and paid days keep
 * their `ship_id` and are never touched: the read starts the day after the last of them. Time from
 * before a Hackatime project was linked (for the first, when the project was created in Lite) is never read.
 */
export async function syncHackatime(user: { id: string }, hackatimeToken: string | null, now: Date = new Date()): Promise<SyncResult> {
  const participant = await getParticipant(user.id);
  if (!participant) return { ok: false, reason: "not_joined", message: "join fellows lite first" };
  if (!hackatimeToken) return { ok: false, reason: "not_connected", message: "connect hackatime to read your coding time" };
  const tz = participant.timezone;
  const projects = await db().select().from(liteProjects).where(eq(liteProjects.userId, user.id));

  // Network first, outside any transaction. Both reads have to succeed before anything is written.
  const reads: { projectId: string; fromDay: Day; byDay: Map<Day, number>; lapse: LapseTime }[] = [];
  try {
    const spans: { projectId: string; names: string[]; from: Date; spans: Span[] }[] = [];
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
      const links = hackatimeLinks(p);
      const read: Span[] = [];
      for (const link of links) {
        // A link added later is read from when it was added, never from before.
        const since = link.since > from ? link.since : from;
        if (since < now) read.push(...(await fetchSpans(hackatimeToken, link.name, since, now)));
      }
      spans.push({ projectId: p.id, names: links.map((l) => l.name), from, spans: links.length > 1 ? mergeSpans(read) : read });
    }
    // One read of the Lapse heartbeats for everything being re-read: it can't be asked for by project.
    const earliest = spans.reduce<Date | null>((a, s) => (!a || s.from < a ? s.from : a), null);
    const recordings = lapseRecordings(earliest && earliest < now ? await fetchLapseBeats(hackatimeToken, earliest, now) : []);
    for (const s of spans) {
      const byDay = spanSecondsByDay(s.spans, tz);
      // The recordings made on any of its Hackatime projects, each under its own id.
      const made: Recordings = new Map();
      for (const name of s.names) for (const [id, stretches] of recordings.get(name) ?? []) made.set(id, [...(made.get(id) ?? []), ...stretches]);
      reads.push({ projectId: s.projectId, fromDay: dayOf(s.from, tz), byDay, lapse: lapseTime(s.spans, made.size ? made : undefined, byDay, tz) });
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
        .set({ hackatimeSeconds: 0, lapseSeconds: 0, syncedAt: now })
        .where(and(eq(liteDays.projectId, r.projectId), gte(liteDays.day, r.fromDay), isNull(liteDays.shipId)));
      for (const [day, seconds] of r.byDay) {
        const lapseSeconds = r.lapse.byDay.get(day) ?? 0;
        await tx
          .insert(liteDays)
          .values({ projectId: r.projectId, day, hackatimeSeconds: seconds, lapseSeconds, syncedAt: now })
          .onConflictDoUpdate({
            target: [liteDays.projectId, liteDays.day],
            set: { hackatimeSeconds: seconds, lapseSeconds, syncedAt: now },
            setWhere: isNull(liteDays.shipId),
          });
      }
      // What each entry outside a ship carries is worked out again from the recording its link names.
      const entries = await tx
        .select({ id: liteLapseEntries.id, urlEnc: liteLapseEntries.urlEnc })
        .from(liteLapseEntries)
        .where(and(eq(liteLapseEntries.projectId, r.projectId), isNull(liteLapseEntries.shipId), isNotNull(liteLapseEntries.urlEnc)));
      if (!entries.length) continue;
      await tx.delete(liteLapseTime).where(and(inArray(liteLapseTime.entryId, entries.map((e) => e.id)), gte(liteLapseTime.day, r.fromDay)));
      const carried = entries.flatMap((e) => {
        const recording = lapseLinkId(decrypt<string>(e.urlEnc!, lapseBinding("url_enc", e.id)));
        const days = recording ? r.lapse.byRecording.get(recording) : undefined;
        return [...(days ?? [])].filter(([day]) => day >= r.fromDay).map(([day, seconds]) => ({ entryId: e.id, day, seconds }));
      });
      if (carried.length) await tx.insert(liteLapseTime).values(carried);
    }
  });
  return { ok: true };
}

export type LapseInput = { projectId?: string; kind?: string; url?: string; journal?: string };
export type LapseErrors = Partial<Record<"kind" | "url" | "journal" | "form", string>>;
export type LapseResult = { ok: true; id: string; day: Day } | { ok: false; errors: LapseErrors };

/** An https link to a recording on an accepted Lapse host, without its query or fragment; or null. The server never fetches it. */
export function normalizeLapseUrl(raw: string, hosts: string[]): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || !hosts.includes(url.hostname.toLowerCase())) return null;
  const id = lapseLinkId(url.toString());
  // One spelling per recording, so the same one can't be logged twice with a different query.
  return id ? `https://${url.hostname.toLowerCase()}/timelapse/${id}` : null;
}

const isKind = (v: unknown): v is LiteEntryKind => (LITE_ENTRY_KINDS as readonly unknown[]).includes(v);

/**
 * Adds a journal entry: business or technical, what they did and learned, and the Lapse recording
 * it is about if there is one. No duration is taken: the recording's time comes from Hackatime at
 * the next read. The entry is always dated today in the participant's timezone, whatever the
 * request says, and a recording can only be linked once by anyone.
 */
export async function addLapseEntry(user: { id: string }, input: LapseInput, now: Date = new Date()): Promise<LapseResult> {
  const participant = await getParticipant(user.id);
  if (!participant) return { ok: false, errors: { form: "join fellows lite first" } };
  const project = await ownedProject(user.id, input.projectId ?? "");
  if (!project) return { ok: false, errors: { form: "that isn't your project" } };

  const errors: LapseErrors = {};
  const kind = input.kind;
  if (!isKind(kind)) errors.kind = "say whether this was business or technical work";
  const rawUrl = (input.url ?? "").trim();
  const url = rawUrl ? normalizeLapseUrl(rawUrl, lapseHosts()) : null;
  if (rawUrl && !url) errors.url = "paste the address of your lapse recording, or leave this empty";
  const journal = (input.journal ?? "").trim();
  if (journal.length < JOURNAL_MIN) errors.journal = `write at least ${JOURNAL_MIN} characters about what you did, what you learned and how you thought about it`;
  else if (journal.length > JOURNAL_MAX) errors.journal = `keep it under ${JOURNAL_MAX} characters`;
  if (!isKind(kind) || Object.keys(errors).length) return { ok: false, errors };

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
        kind,
        urlEnc: url ? encrypt(url, lapseBinding("url_enc", id)) : null,
        urlKey: url ? liteKey("lapse-link", url) : null,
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

export type LapseView = {
  id: string;
  day: Day;
  kind: LiteEntryKind;
  /** True when a reviewer set the kind. */
  kindByReviewer: boolean;
  /** The recording's address, or null for an entry without one. */
  url: string | null;
  /** Only on entries from before time came from Hackatime: the minutes they stated. */
  minutes: number | null;
  /** What the entry carries from its recording, across the days it was recorded on. */
  seconds: number;
  journal: string;
  struck: boolean;
  shipId: string | null;
};

export function lapseView(row: typeof liteLapseEntries.$inferSelect, seconds = 0): LapseView {
  return {
    id: row.id,
    day: row.day,
    kind: row.kind,
    kindByReviewer: !!row.kindSetAt,
    url: row.urlEnc ? decrypt<string>(row.urlEnc, lapseBinding("url_enc", row.id)) : null,
    minutes: row.minutes,
    seconds,
    journal: decrypt<string>(row.journalEnc, lapseBinding("journal_enc", row.id)),
    struck: !!row.struckAt,
    shipId: row.shipId,
  };
}
