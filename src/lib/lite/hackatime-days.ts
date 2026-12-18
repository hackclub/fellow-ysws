import "server-only";
import { hackatime } from "@/lib/auth/providers";
import { HackatimeUnavailableError } from "@/lib/hackatime";
import { LAPSE_HEARTBEAT_TYPE, type Beat, type Span } from "./lapse-time";
import { addSpanByDay, type Day } from "./time";

// One project's coding time per calendar day, and the heartbeats that say which of it came from
// Lapse. See docs/hackatime.md ("Time per day" and "Telling Lapse time apart").

/** No day can hold more than 25 hours (a daylight-saving day). */
const MAX_DAY_SECONDS = 25 * 3600;

/** The heartbeats read has no paging, so a long catch-up is asked for a week at a time. */
const HEARTBEAT_CHUNK_MS = 7 * 86_400_000;

const api = () => hackatime().projects.replace(/\/authenticated\/projects$/, "");

/** The user's coding spans on one project between two instants. Throws HackatimeUnavailableError on failure. */
export async function fetchSpans(accessToken: string, project: string, from: Date, to: Date): Promise<Span[]> {
  const url = new URL(`${api()}/users/my/heartbeats/spans`);
  url.searchParams.set("project", project);
  url.searchParams.set("start_date", from.toISOString());
  url.searchParams.set("end_date", to.toISOString());
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
  } catch {
    throw new HackatimeUnavailableError();
  }
  if (res.status === 401) throw new HackatimeUnavailableError("Hackatime access expired — reconnect Hackatime");
  if (!res.ok) throw new HackatimeUnavailableError();
  const body = (await res.json().catch(() => null)) as { spans?: unknown } | null;
  if (!body || !Array.isArray(body.spans)) throw new HackatimeUnavailableError();
  const spans: Span[] = [];
  for (const s of body.spans as { start_time?: unknown; end_time?: unknown }[]) {
    const start = Number(s?.start_time);
    const end = Number(s?.end_time);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    // Never trust the range: clip to what was asked for.
    const a = Math.max(start * 1000, from.getTime());
    const b = Math.min(end * 1000, to.getTime());
    if (b > a) spans.push({ start: new Date(a), end: new Date(b) });
  }
  return spans;
}

/**
 * The user's Lapse heartbeats, on any project, between two instants. Everything else Hackatime
 * returns is dropped here. Throws HackatimeUnavailableError on failure.
 */
export async function fetchLapseBeats(accessToken: string, from: Date, to: Date): Promise<Beat[]> {
  const beats: Beat[] = [];
  for (let a = from.getTime(); a < to.getTime(); a += HEARTBEAT_CHUNK_MS) {
    const b = Math.min(to.getTime(), a + HEARTBEAT_CHUNK_MS);
    const url = new URL(`${api()}/my/heartbeats`);
    url.searchParams.set("start_time", new Date(a).toISOString());
    url.searchParams.set("end_time", new Date(b).toISOString());
    let res: Response;
    try {
      res = await fetch(url, {
        headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
        signal: AbortSignal.timeout(30_000),
        cache: "no-store",
      });
    } catch {
      throw new HackatimeUnavailableError();
    }
    if (res.status === 401) throw new HackatimeUnavailableError("Hackatime access expired — reconnect Hackatime");
    if (!res.ok) throw new HackatimeUnavailableError();
    const body = (await res.json().catch(() => null)) as { heartbeats?: unknown } | null;
    if (!body || !Array.isArray(body.heartbeats)) throw new HackatimeUnavailableError();
    for (const h of body.heartbeats as { time?: unknown; project?: unknown; type?: unknown; entity?: unknown }[]) {
      const time = Number(h?.time);
      if (h?.type !== LAPSE_HEARTBEAT_TYPE || typeof h.project !== "string" || !Number.isFinite(time)) continue;
      // Never trust the range: only what was asked for.
      if (time * 1000 < from.getTime() || time * 1000 > to.getTime()) continue;
      beats.push({ time, project: h.project, type: LAPSE_HEARTBEAT_TYPE, entity: typeof h.entity === "string" ? h.entity : null });
    }
  }
  return beats;
}

/** Whole seconds per day, in the participant's timezone, that a set of spans covers. */
export function spanSecondsByDay(spans: Span[], tz: string): Map<Day, number> {
  const out = new Map<Day, number>();
  for (const span of spans) addSpanByDay(out, span.start, span.end, tz);
  for (const [day, seconds] of out) out.set(day, Math.min(MAX_DAY_SECONDS, Math.floor(seconds)));
  return out;
}

/** Whole seconds of coding per day, in the participant's timezone, between two instants. */
export async function secondsByDay(accessToken: string, project: string, from: Date, to: Date, tz: string): Promise<Map<Day, number>> {
  if (to.getTime() <= from.getTime()) return new Map();
  return spanSecondsByDay(await fetchSpans(accessToken, project, from, to), tz);
}
