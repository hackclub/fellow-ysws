// Which of a project's Hackatime time came from Lapse, and from which recording. Pure.
// Lapse posts one heartbeat per snapshot (docs/hackatime.md, "Telling Lapse time apart"); the spans
// Hackatime reports stay the measure of how long a day was, and this only says which part of them
// a recording covers. See openspec/changes/lite-journal-and-guided-tour/design.md decisions 1 to 3.
import { addSpanByDay, type Day } from "./time";

/** The `type` Lapse gives every heartbeat it sends. */
export const LAPSE_HEARTBEAT_TYPE = "timelapse";
/** Hackatime's default: heartbeats further apart than this are separate stretches of work. */
export const HEARTBEAT_TIMEOUT_SECONDS = 120;

export type Span = { start: Date; end: Date };
/** A heartbeat as Hackatime returns it, with only what is read here. `time` is epoch seconds. */
export type Beat = { time: number; project: string; type: string | null; entity: string | null };
/** Recording id to the stretches it covers. Heartbeats whose recording can't be told are under "". */
export type Recordings = Map<string, Span[]>;

/** The timelapse id at the end of a Lapse heartbeat's entity, "name (id)"; or null. */
export function recordingIdOf(entity: string | null | undefined): string | null {
  return /\(([A-Za-z0-9_-]+)\)\s*$/.exec(entity ?? "")?.[1] ?? null;
}

/** The timelapse id a recording's address names, `/timelapse/<id>`; or null when the address isn't a recording's. */
export function lapseLinkId(url: string): string | null {
  try {
    return /^\/timelapse\/([A-Za-z0-9_-]+)\/?$/.exec(new URL(url).pathname)?.[1] ?? null;
  } catch {
    return null;
  }
}

/** Each project's Lapse recordings: runs of one recording's heartbeats with no gap longer than the timeout. */
export function lapseRecordings(beats: Beat[], timeoutSeconds = HEARTBEAT_TIMEOUT_SECONDS): Map<string, Recordings> {
  const times = new Map<string, Map<string, number[]>>();
  for (const b of beats) {
    if (b.type !== LAPSE_HEARTBEAT_TYPE || !b.project || !Number.isFinite(b.time)) continue;
    const byRecording = times.get(b.project) ?? new Map<string, number[]>();
    const id = recordingIdOf(b.entity) ?? "";
    byRecording.set(id, [...(byRecording.get(id) ?? []), b.time]);
    times.set(b.project, byRecording);
  }
  const out = new Map<string, Recordings>();
  for (const [project, byRecording] of times) {
    const recordings: Recordings = new Map();
    for (const [id, ts] of byRecording) {
      const spans: Span[] = [];
      let start = NaN;
      let last = NaN;
      for (const t of ts.sort((a, b) => a - b)) {
        if (Number.isNaN(start)) start = t;
        else if (t - last > timeoutSeconds) {
          spans.push({ start: new Date(start * 1000), end: new Date(last * 1000) });
          start = t;
        }
        last = t;
      }
      if (!Number.isNaN(start)) spans.push({ start: new Date(start * 1000), end: new Date(last * 1000) });
      recordings.set(id, spans);
    }
    out.set(project, recordings);
  }
  return out;
}

/** Overlapping or touching stretches joined, so time under two recordings at once is counted once. */
export function mergeSpans(spans: Span[]): Span[] {
  const out: Span[] = [];
  for (const s of [...spans].sort((a, b) => a.start.getTime() - b.start.getTime())) {
    const prev = out.at(-1);
    if (prev && s.start.getTime() <= prev.end.getTime()) {
      if (s.end > prev.end) prev.end = s.end;
    } else out.push({ start: s.start, end: s.end });
  }
  return out;
}

/** Whole seconds per day, in a timezone, that are inside both the project's spans and the given stretches. */
export function overlapByDay(spans: Span[], within: Span[], tz: string): Map<Day, number> {
  const out = new Map<Day, number>();
  const windows = mergeSpans(within);
  for (const s of mergeSpans(spans)) {
    for (const w of windows) {
      const a = Math.max(s.start.getTime(), w.start.getTime());
      const b = Math.min(s.end.getTime(), w.end.getTime());
      if (b > a) addSpanByDay(out, new Date(a), new Date(b), tz);
    }
  }
  for (const [day, seconds] of out) {
    if (seconds < 1) out.delete(day);
    else out.set(day, Math.floor(seconds));
  }
  return out;
}

export type LapseTime = {
  /** Per day: time from any recording, never more than the day's own seconds. */
  byDay: Map<Day, number>;
  /** Per recording id, per day. Recordings that can't be told apart are left out. */
  byRecording: Map<string, Map<Day, number>>;
};

/** One project's Lapse time, given its spans, its recordings and its seconds per day. */
export function lapseTime(spans: Span[], recordings: Recordings | undefined, secondsByDay: Map<Day, number>, tz: string): LapseTime {
  const cap = (m: Map<Day, number>) => {
    for (const [day, seconds] of m) {
      const most = Math.min(seconds, secondsByDay.get(day) ?? 0);
      if (most > 0) m.set(day, most);
      else m.delete(day);
    }
    return m;
  };
  const all = [...(recordings?.values() ?? [])].flat();
  const byRecording = new Map<string, Map<Day, number>>();
  for (const [id, windows] of recordings ?? []) {
    if (!id) continue;
    const days = cap(overlapByDay(spans, windows, tz));
    if (days.size) byRecording.set(id, days);
  }
  return { byDay: cap(overlapByDay(spans, all, tz)), byRecording };
}
