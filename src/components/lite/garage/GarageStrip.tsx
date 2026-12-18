import { formatCoins, formatMultiplier } from "@/lib/lite/coins";
import { PRODUCTIVE_SECONDS, type DayTotals } from "@/lib/lite/streak";

// Today's numbers, on screen the whole time someone is in HQ, whatever panel is open. They come in
// two parts: the figures in the masthead and the band under the controls. These are the figures
// from when the page was loaded; nothing here re-reads them.
// See openspec/changes/lite-hq-workshop-look/design.md decision 3.

function Meter({ label, seconds }: { label: string; seconds: number }) {
  const pct = Math.min(100, Math.round((seconds / PRODUCTIVE_SECONDS) * 100));
  return (
    <div className="today-meter">
      <span className="today-label">{label}</span>
      <div className="lite-meter" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <span style={{ width: `${pct}%` }} />
      </div>
      <span className="today-count">{Math.floor(seconds / 60)} / 30 min</span>
    </div>
  );
}

/** The masthead's figures: the streak, what today earns and the balance. */
export function GarageFigures({ streak, todayMultiplier, balance }: { streak: number; todayMultiplier: number; balance: number }) {
  return (
    <dl className="garage-figures">
      <div>
        <dt>Streak</dt>
        <dd data-testid="lite-streak">
          {streak} day{streak === 1 ? "" : "s"}
        </dd>
      </div>
      <div>
        <dt>Today earns</dt>
        <dd data-testid="lite-multiplier">{formatMultiplier(todayMultiplier)}</dd>
      </div>
      <div>
        <dt>Balance</dt>
        <dd>
          <span data-testid="lite-balance">{formatCoins(balance)}</span>
          <span className="garage-figure-unit"> alt coins</span>
        </dd>
      </div>
    </dl>
  );
}

/** The band under the controls: each source against the 30-minute mark (they are never added together), whether today counts, and when Hackatime was last read. */
export function GarageToday({
  todayProductive,
  totals,
  lastRead,
}: {
  todayProductive: boolean;
  totals: DayTotals;
  /** When Hackatime was last read, already written out in the participant's timezone. Null if it never was. */
  lastRead: string | null;
}) {
  return (
    <section className="garage-today" aria-label="Today" data-testid="lite-stats">
      <span className="today-title" aria-hidden="true">
        Today:
      </span>
      <Meter label="Technical" seconds={totals.technicalSeconds} />
      <Meter label="Business" seconds={totals.businessSeconds} />
      <p className="today-note" data-testid="lite-today">
        {todayProductive ? "today counts." : "today needs 30 minutes from one of them."}
      </p>
      <p className="today-read" data-testid="lite-read">
        {lastRead ? `hackatime read ${lastRead}` : "hackatime not read yet"}
      </p>
    </section>
  );
}
