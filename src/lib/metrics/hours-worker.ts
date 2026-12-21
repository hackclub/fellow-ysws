import "server-only";
import { and, asc, eq, gte, isNotNull, lte, sql } from "drizzle-orm";
import { db, pool } from "@/db";
import { codingDays, hackatimeGrants, PROGRAMS, type CodingScope, type Program } from "@/db/schema";
import { HackatimeUnavailableError } from "@/lib/hackatime";
import { fetchSpans, spanSecondsByDay } from "@/lib/lite/hackatime-days";
import { mergeSpans, type Span } from "@/lib/lite/lapse-time";
import { addDays, dayOf, startOfDay, type Day } from "@/lib/lite/time";
import { openGrant } from "./grants";
import { linkedProjects } from "./linked";

// Reads how long people coded on their linked projects, with the access they gave, whether or not
// they're on the site. Runs about once a minute inside the app while HACKATIME_SYNC=on (see
// src/instrumentation.ts). It writes `coding_days` and `hackatime_grants` and nothing else: pay,
// ships and Lite's own days never come from here. See docs/metrics.md.

const LOCK_KEY = "coding-hours";
const BATCH = 10;
/** Hours are counted on UTC days, the same for everyone. */
const TZ = "UTC";
/** Every read replaces today and this many days before it. */
const WINDOW_DAYS = 7;
const MINUTE = 60_000;
const EVERY_MS = 6 * 60 * MINUTE;
const BACKOFF_MS = 5 * MINUTE;
/** While someone is being read nobody else picks them up; if the process dies, they're due again after this. */
const LEASE_MS = 30 * MINUTE;

type Grant = typeof hackatimeGrants.$inferSelect;
export type HoursTick = { ran: boolean; read: number; failed: number };

let running = false;

/** One run: reads up to ten people who are due, one request at a time. ran=false when another run holds the lock. */
export async function tick(now: () => Date = () => new Date()): Promise<HoursTick> {
  const result = { ran: false, read: 0, failed: 0 };
  if (running) return result;
  running = true;
  try {
    const client = await pool().connect();
    try {
      const { rows } = await client.query<{ ok: boolean }>("SELECT pg_try_advisory_lock(hashtext($1)) AS ok", [LOCK_KEY]);
      if (!rows[0]?.ok) return result;
      result.ran = true;
      try {
        for (let i = 0; i < BATCH; i++) {
          const grant = await claim(now());
          if (!grant) break;
          if (await readPerson(grant, now())) result.read++;
          else result.failed++;
        }
      } finally {
        await client.query("SELECT pg_advisory_unlock(hashtext($1))", [LOCK_KEY]);
      }
    } finally {
      client.release();
    }
    return result;
  } finally {
    running = false;
  }
}

/** Takes the person who has been due longest, and moves their due date so a crash can't leave them stuck. */
async function claim(now: Date): Promise<Grant | null> {
  const g = hackatimeGrants;
  const [due] = await db()
    .select({ userId: g.userId })
    .from(g)
    .where(and(isNotNull(g.tokenEnc), lte(g.nextReadAt, now)))
    .orderBy(asc(g.nextReadAt))
    .limit(1);
  if (!due) return null;
  const [row] = await db()
    .update(g)
    .set({ nextReadAt: new Date(now.getTime() + LEASE_MS) })
    .where(and(eq(g.userId, due.userId), isNotNull(g.tokenEnc)))
    .returning();
  return row ?? null;
}

/** Reads one person and replaces their recent days, all or nothing. False when Hackatime couldn't be read. */
async function readPerson(grant: Grant, now: Date): Promise<boolean> {
  let read: Read;
  try {
    const token = openGrant(grant);
    if (!token) throw new Error("access can't be opened");
    read = await fetchPerson(grant, token, now);
  } catch (e) {
    await recordFailure(grant, e instanceof HackatimeUnavailableError && e.refused, now);
    // Name only: never a token, a project or a person.
    if (!(e instanceof HackatimeUnavailableError)) console.error("coding hours read failed:", e instanceof Error ? e.name : "unknown");
    return false;
  }
  await store(grant, read, now);
  return true;
}

type Read = { spans: Map<Program, Span[]>; fromDay: Day } | null;

/** All the network for one person, before anything is written. Null when they have linked nothing. */
async function fetchPerson(grant: Grant, token: string, now: Date): Promise<Read> {
  const links = (await linkedProjects(grant.userId)).filter((l) => l.since < now);
  if (!links.length) return null;
  const windowStart = startOfDay(addDays(dayOf(now, TZ), -WINDOW_DAYS), TZ);
  const from = grant.fullRead ? new Date(Math.min(...links.map((l) => l.since.getTime()))) : windowStart;
  const spans = new Map<Program, Span[]>();
  for (const link of links) {
    const since = link.since > from ? link.since : from;
    spans.set(link.program, [...(spans.get(link.program) ?? []), ...(await fetchSpans(token, link.name, since, now))]);
  }
  return { spans, fromDay: dayOf(from, TZ) };
}

async function store(grant: Grant, read: Read, now: Date) {
  await db().transaction(async (tx) => {
    const g = hackatimeGrants;
    const [current] = await tx.select().from(g).where(eq(g.userId, grant.userId)).for("update");
    // Disconnected, or connected again, while we were reading: this read is no longer ours to keep.
    if (!current || current.tokenEnc !== grant.tokenEnc) return;
    if (read) {
      const rows = await tx.select().from(codingDays).where(and(eq(codingDays.userId, grant.userId), gte(codingDays.day, read.fromDay)));
      const before = new Map(rows.map((r) => [`${r.program}|${r.day}`, r.seconds]));
      const was = (scope: CodingScope, day: Day) => before.get(`${scope}|${day}`) ?? 0;
      const values: (typeof codingDays.$inferInsert)[] = [];
      const add = (program: CodingScope, day: Day, seconds: number) => {
        if (seconds > 0) values.push({ userId: grant.userId, program, day, seconds: Math.min(86_400, seconds), readAt: now });
      };
      for (const [program, spans] of read.spans) for (const [day, s] of spanSecondsByDay(mergeSpans(spans), TZ)) add(program, day, s);
      // A program they no longer have projects in isn't read, and its past hours stay: they are carried
      // into the combined figure as what it held beyond the program that is still read.
      const unread = PROGRAMS.filter((p) => !read.spans.has(p));
      const all = spanSecondsByDay(mergeSpans([...read.spans.values()].flat()), TZ);
      const kept = unread.length ? rows.filter((r) => r.program === unread[0]).map((r) => r.day) : [];
      for (const day of new Set([...all.keys(), ...kept])) {
        const extra = unread.length ? Math.max(0, was("all", day) - was(unread[0] === "fund" ? "lite" : "fund", day)) : 0;
        add("all", day, (all.get(day) ?? 0) + extra);
      }
      for (const program of [...read.spans.keys(), "all" as const]) {
        await tx.delete(codingDays).where(and(eq(codingDays.userId, grant.userId), eq(codingDays.program, program), gte(codingDays.day, read.fromDay)));
      }
      for (let i = 0; i < values.length; i += 1000) await tx.insert(codingDays).values(values.slice(i, i + 1000));
    }
    // Someone who linked a project meanwhile is due again, from the start: leave that as it is.
    const untouched = current.nextReadAt.getTime() === grant.nextReadAt.getTime();
    await tx
      .update(g)
      .set({ lastReadAt: now, failures: 0, ...(untouched ? { nextReadAt: new Date(now.getTime() + EVERY_MS), ...(read ? { fullRead: false } : {}) } : {}) })
      .where(eq(g.userId, grant.userId));
  });
}

/** Refused access is deleted. Anything else is tried again later, after 5 minutes, then 10, up to 6 hours. */
async function recordFailure(grant: Grant, refused: boolean, now: Date) {
  const g = hackatimeGrants;
  const same = and(eq(g.userId, grant.userId), eq(g.tokenEnc, grant.tokenEnc!));
  if (refused) {
    await db().update(g).set({ tokenEnc: null, needsReconnectAt: now, failures: sql`${g.failures} + 1` }).where(same);
    return;
  }
  const wait = Math.min(EVERY_MS, BACKOFF_MS * 2 ** Math.min(grant.failures, 10));
  await db()
    .update(g)
    .set({ failures: sql`${g.failures} + 1`, nextReadAt: new Date(now.getTime() + wait) })
    .where(same);
}
