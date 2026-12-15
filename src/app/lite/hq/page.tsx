import Link from "next/link";
import { TodayProgress } from "@/components/lite/TodayProgress";
import { db } from "@/db";
import { readHackatimeToken } from "@/lib/hackatime";
import { formatHours } from "@/lib/hackatime-shared";
import { formatCoins, formatMultiplier } from "@/lib/lite/coins";
import { requireLiteParticipant } from "@/lib/lite/guards";
import { syncHackatime } from "@/lib/lite/log";
import { MAX_PROJECTS, projectView } from "@/lib/lite/projects";
import { payoutHistory } from "@/lib/lite/ships";
import { loadState } from "@/lib/lite/state";

export const metadata = { title: "Your HQ — Hack Club Fellows Lite" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const fmt = (d: Date, timeZone: string) => d.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone });

/** The participant's own work: today's log, projects and payouts. Reached from the HQ building on the dashboard. */
export default async function HqPage({ searchParams }: Props) {
  const { user, participant } = await requireLiteParticipant("/hq");
  const q = await searchParams;
  const sync = await syncHackatime(user, await readHackatimeToken(user.id));
  const state = await loadState(db(), participant);
  const payouts = await payoutHistory(db(), state);
  const projects = state.projects.map(projectView);
  const nameOf = new Map(projects.map((p) => [p.id, p.name]));
  const lastRead = state.projects.map((p) => state.lastSyncedAt(p.id)).reduce<Date | null>((a, b) => (!a || (b && b > a) ? b : a), null);
  const { streak, todayTotals } = state;

  return (
    <main className="container page">
      <h1>
        Your <em>streak</em>.
      </h1>

      {q.hackatime === "denied" && (
        <p className="notice" role="alert">
          hackatime wasn&apos;t connected. connect it so your coding time counts.
        </p>
      )}
      {q.hackatime === "failed" && (
        <p className="notice" role="alert">
          connecting hackatime didn&apos;t work. try again.
        </p>
      )}
      {!sync.ok && sync.reason === "not_connected" && (
        <p className="notice" role="status" data-testid="lite-connect">
          your coding time is read from hackatime when you visit.{" "}
          <a href="/auth/hackatime/start?next=/hq" className="text-link">
            Connect Hackatime
          </a>
          {lastRead && <> (last read {fmt(lastRead, participant.timezone)})</>}
        </p>
      )}
      {!sync.ok && sync.reason === "unavailable" && (
        <p className="notice" role="alert">
          {sync.message}.{lastRead && <> last read {fmt(lastRead, participant.timezone)}.</>}
        </p>
      )}

      <section className="lite-stats" aria-label="Your numbers" data-testid="lite-stats">
        <div className="lite-stat">
          <p className="caps small muted">Streak</p>
          <p className="lite-stat-value" data-testid="lite-streak">
            {streak.current} day{streak.current === 1 ? "" : "s"}
          </p>
        </div>
        <div className="lite-stat">
          <p className="caps small muted">Today earns</p>
          <p className="lite-stat-value" data-testid="lite-multiplier">
            {formatMultiplier(streak.todayMultiplier)}
          </p>
        </div>
        <div className="lite-stat">
          <p className="caps small muted">Balance</p>
          <p className="lite-stat-value" data-testid="lite-balance">
            {formatCoins(state.balance)}
          </p>
          <Link href="/shop" className="text-link small">
            Spend in the shop
          </Link>
        </div>
      </section>

      <section className="stack" aria-labelledby="today">
        <h2 id="today">Today</h2>
        <TodayProgress streak={streak.current} todayProductive={streak.todayProductive} todayMultiplier={streak.todayMultiplier} totals={todayTotals} />
        {sync.ok && lastRead && <p className="small muted">hackatime last read {fmt(lastRead, participant.timezone)}.</p>}
      </section>

      <section className="stack" aria-labelledby="projects">
        <h2 id="projects">Your projects</h2>
        {projects.length === 0 ? (
          <p className="muted">you don&apos;t have a project yet.</p>
        ) : (
          <ul className="project-list" data-testid="lite-projects">
            {projects.map((p) => (
              <li key={p.id} className="panel-row">
                <Link href={`/projects/${p.id}`} className="text-link">
                  {p.name}
                </Link>
                <span className="small" data-testid="lite-pending">
                  {formatCoins(state.pendingOf(p.id))} coins pending (not paid yet)
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="small muted">pending coins are paid into your balance when a ship that covers those days is approved.</p>
        {projects.length < MAX_PROJECTS && (
          <div>
            <Link href="/projects/new" className="button">
              New project
            </Link>
          </div>
        )}
      </section>

      <section className="stack" aria-labelledby="payouts">
        <h2 id="payouts">Payouts</h2>
        {payouts.length === 0 ? (
          <p className="muted">nothing paid yet. once a ship is approved, its coins land here and can be spent in the shop.</p>
        ) : (
          <div className="table-scroll">
            <table className="table" data-testid="lite-payouts">
              <thead>
                <tr>
                  <th>Ship</th>
                  <th>Paid</th>
                  <th>Days</th>
                  <th>Coins</th>
                </tr>
              </thead>
              <tbody>
                {payouts.map((p) => (
                  <tr key={p.shipId}>
                    <td>
                      {nameOf.get(p.projectId)} #{p.number}
                    </td>
                    <td>{fmt(p.paidAt, participant.timezone)}</td>
                    <td>{p.days}</td>
                    <td>{formatCoins(p.coins)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="small muted">
        days are counted in {participant.timezone}. total time today: {formatHours(todayTotals.hackatimeSeconds + todayTotals.lapseSeconds)}.
      </p>
      <form action="/auth/signout" method="post">
        <button className="text-link" type="submit">
          Sign out
        </button>
      </form>
    </main>
  );
}
