// Fellows Lite coin maths. Pure. Coins and rates are whole hundredths (2400 is 24.00 coins);
// multipliers are whole hundredths too (120 is 1.20x).
// See openspec/changes/fellows-lite/specs/lite-earnings/spec.md.

/** hours x rate x multiplier, rounded down to a hundredth of a coin. */
export function coinsFor(seconds: number, rate: number, multiplier: number): number {
  if (!(seconds > 0) || !(rate > 0) || !(multiplier > 0)) return 0;
  return Math.floor((Math.floor(seconds) * rate * multiplier) / (3600 * 100));
}

export type Rate = { rate: number; effectiveAt: Date };

/** The rate in force at an instant: the latest one set at or before it, or 0 when none was. */
export function rateAt(rates: Rate[], at: Date): number {
  let best: Rate | null = null;
  for (const r of rates) {
    if (r.effectiveAt.getTime() <= at.getTime() && (!best || r.effectiveAt.getTime() >= best.effectiveAt.getTime())) best = r;
  }
  return best?.rate ?? 0;
}

/** "24.00" from 2400. */
export const formatCoins = (hundredths: number) => (hundredths / 100).toFixed(2);
/** "1.20x" from 120. */
export const formatMultiplier = (hundredths: number) => `${(hundredths / 100).toFixed(2)}x`;

/** Parses what an admin types as a rate ("10", "12.5") into hundredths, or null if it isn't a sane amount. */
export function parseRate(raw: string): number | null {
  const s = raw.trim();
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

/** Parses what an admin types as a shop price ("25", "12.50") into hundredths, or null unless it is above zero. */
export function parsePrice(raw: string): number | null {
  const price = parseRate(raw);
  return price !== null && price > 0 ? price : null;
}

/** Parses an optional stock count: blank is unlimited (null); otherwise a whole number from 0 to 100000. */
export function parseStock(raw: string): { ok: true; stock: number | null } | { ok: false } {
  const s = raw.trim();
  if (!s) return { ok: true, stock: null };
  if (!/^\d{1,6}$/.test(s) || Number(s) > 100_000) return { ok: false };
  return { ok: true, stock: Number(s) };
}
