import "server-only";
import { hackatime } from "@/lib/auth/providers";
import { HackatimeUnavailableError } from "@/lib/hackatime";
import { addSpanByDay, type Day } from "./time";

// One project's coding time per calendar day. See docs/hackatime.md ("Time per day").

/** No day can hold more than 25 hours (a daylight-saving day). */
const MAX_DAY_SECONDS = 25 * 3600;

type Span = { start: Date; end: Date };

/** The user's coding spans on one project between two instants. Throws HackatimeUnavailableError on failure. */
export async function fetchSpans(accessToken: string, project: string, from: Date, to: Date): Promise<Span[]> {
  const url = new URL(`${hackatime().projects.replace(/\/authenticated\/projects$/, "")}/users/my/heartbeats/spans`);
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

/** Whole seconds of coding per day, in the participant's timezone, between two instants. */
export async function secondsByDay(accessToken: string, project: string, from: Date, to: Date, tz: string): Promise<Map<Day, number>> {
  const out = new Map<Day, number>();
  if (to.getTime() <= from.getTime()) return out;
  for (const span of await fetchSpans(accessToken, project, from, to)) addSpanByDay(out, span.start, span.end, tz);
  for (const [day, seconds] of out) out.set(day, Math.min(MAX_DAY_SECONDS, Math.floor(seconds)));
  return out;
}
