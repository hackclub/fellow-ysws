import { formatMultiplier } from "@/lib/lite/coins";
import { PRODUCTIVE_SECONDS, type DayTotals } from "@/lib/lite/streak";

function Meter({ label, seconds }: { label: string; seconds: number }) {
  const pct = Math.min(100, Math.round((seconds / PRODUCTIVE_SECONDS) * 100));
  return (
    <div className="stack-sm">
      <p className="small" style={{ margin: 0 }}>
        {label}: {Math.floor(seconds / 60)} of 30 minutes
      </p>
      <div className="lite-meter" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <span style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** Today against the 30-minute mark, one meter for technical time and one for business time: they are never added together. */
export function TodayProgress({
  streak,
  todayProductive,
  todayMultiplier,
  totals,
}: {
  streak: number;
  todayProductive: boolean;
  todayMultiplier: number;
  totals: DayTotals;
}) {
  return (
    <div className="stack">
      <p className="small" data-testid="lite-today-detail">
        {todayProductive
          ? `today counts: it earns ${formatMultiplier(todayMultiplier)}. your ${streak}-day streak is safe until tomorrow.`
          : `30 minutes of technical work, or 30 minutes of business work, makes today count at ${formatMultiplier(todayMultiplier)}${
              streak > 0 ? ` and keeps your ${streak}-day streak` : ""
            }. the two aren't added together.`}
      </p>
      <Meter label="Technical" seconds={totals.technicalSeconds} />
      <Meter label="Business" seconds={totals.businessSeconds} />
    </div>
  );
}
