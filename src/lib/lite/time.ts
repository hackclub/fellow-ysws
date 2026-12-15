// Calendar days in a participant's timezone. A day is a "YYYY-MM-DD" string. Pure.

export type Day = string;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
export const isDay = (v: unknown): v is Day => typeof v === "string" && DAY_RE.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

/** Whether this is a named timezone the runtime knows (e.g. "America/Los_Angeles"). */
export function isValidTimezone(tz: unknown): tz is string {
  if (typeof tz !== "string" || tz.length === 0 || tz.length > 64 || !/^[A-Za-z0-9_+\-/]+$/.test(tz)) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(tz: string) {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatters.set(tz, f);
  }
  return f;
}

/** The wall-clock fields of an instant in a timezone. */
function wall(at: Date, tz: string) {
  const parts: Record<string, number> = {};
  for (const p of formatter(tz).formatToParts(at)) if (p.type !== "literal") parts[p.type] = Number(p.value);
  return parts as { year: number; month: number; day: number; hour: number; minute: number; second: number };
}

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

/** The calendar day an instant falls on in a timezone. */
export function dayOf(at: Date, tz: string): Day {
  const w = wall(at, tz);
  return `${pad(w.year, 4)}-${pad(w.month)}-${pad(w.day)}`;
}

/** The day `n` days after `day` (negative for before). Plain calendar arithmetic. */
export function addDays(day: Day, n: number): Day {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Every day from `from` to `to`, both included. Empty when `from` is after `to`. */
export function daysBetween(from: Day, to: Day): Day[] {
  const out: Day[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/**
 * The instant a day begins in a timezone: local midnight, or the first moment after it when a
 * daylight-saving jump skips midnight.
 */
export function startOfDay(day: Day, tz: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  const target = Date.UTC(y, m - 1, d);
  // Start from midnight UTC and correct by the zone's offset; twice settles offset changes near midnight.
  let guess = target;
  for (let i = 0; i < 3; i++) {
    const w = wall(new Date(guess), tz);
    const seen = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
    const diff = target - seen;
    if (diff === 0) break;
    guess += diff;
  }
  // If midnight doesn't exist that day, `guess` lands on the previous day: step to the first instant of `day`.
  while (dayOf(new Date(guess), tz) < day) guess += 15 * 60_000;
  return new Date(guess);
}

/** Splits [start, end) into whole seconds per calendar day in a timezone, adding into `into`. */
export function addSpanByDay(into: Map<Day, number>, start: Date, end: Date, tz: string) {
  let from = start.getTime();
  const to = end.getTime();
  while (from < to) {
    const day = dayOf(new Date(from), tz);
    const next = Math.min(to, startOfDay(addDays(day, 1), tz).getTime());
    // Guard against a zero-length step if a zone's rules ever make `next` not advance.
    const until = next > from ? next : to;
    into.set(day, (into.get(day) ?? 0) + (until - from) / 1000);
    from = until;
  }
}
