import Link from "next/link";
import { notFound } from "next/navigation";
import { strikeLapseAction } from "@/app/lite/admin/actions";
import { LiteDecisionForm } from "@/components/lite/LiteDecisionForm";
import { SHIP_ADMIN_LABEL } from "@/lib/applications/shared";
import { formatHours } from "@/lib/hackatime-shared";
import { getLiteShip } from "@/lib/lite/admin";
import { formatCoins, formatMultiplier } from "@/lib/lite/coins";
import { requireLiteAdmin } from "@/lib/lite/guards";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const fmt = (d: Date) => d.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
const DECISION_LABEL = { approve: "Approved", needs_changes: "Needs changes", reject: "Rejected" } as const;

export default async function LiteAdminShipPage({ params, searchParams }: Props) {
  const { id } = await params;
  await requireLiteAdmin(`/admin/ships/${id}`);
  const detail = await getLiteShip(id);
  if (!detail) notFound();
  const q = await searchParams;
  const { ship: s, project, owner, days, total, reviews } = detail;
  const reviewing = s.status === "submitted";

  return (
    <div className="stack" style={{ gap: 32, maxWidth: 820 }}>
      <Link href="/admin" className="text-link small">
        ← All ships
      </Link>
      <div className="stack-sm">
        <p className="caps small muted">Ship #{s.number}</p>
        <h1 style={{ fontSize: "2rem" }}>{project.name}</h1>
        <p className="small muted">
          <Link href={`/admin/participants/${owner.id}`} className="text-link">
            {owner.name ?? "(no name)"}
          </Link>{" "}
          · {owner.email ?? "no email"} · days in {owner.timezone}
          {detail.otherShips.length > 0 && (
            <>
              {" · other ships: "}
              {detail.otherShips.map((o, i) => (
                <span key={o.id}>
                  {i > 0 && ", "}
                  <Link href={`/admin/ships/${o.id}`} className="text-link">
                    #{o.number} ({SHIP_ADMIN_LABEL[o.status].toLowerCase()})
                  </Link>
                </span>
              ))}
            </>
          )}
        </p>
      </div>

      {q.strike === "refused" && (
        <p className="notice" role="alert">
          that entry can&apos;t be changed: its ship is already decided.
        </p>
      )}
      {detail.fundClaimedSeconds > 0 && (
        <p className="notice" role="alert" data-testid="lite-fund-claim">
          double-dip warning: this person has claimed {formatHours(detail.fundClaimedSeconds)} in Fellows Fund on the same hackatime project (
          {project.hackatimeProject}).
        </p>
      )}

      <div className="panel-row">
        <span>Status</span>
        <span className="status" data-testid="lite-admin-status">
          {SHIP_ADMIN_LABEL[s.status]}
        </span>
      </div>

      <section className="stack-sm" aria-labelledby="content">
        <h2 id="content" className="field-label">
          What they shipped
        </h2>
        {s.screenshotUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={s.screenshotUrl} alt="Ship screenshot" style={{ maxWidth: "100%", height: "auto" }} />
        )}
        <p className="small">
          <a href={s.content.playableUrl} className="text-link" target="_blank" rel="noopener noreferrer">
            {s.content.playableUrl}
          </a>
          <br />
          <a href={s.content.codeUrl} className="text-link" target="_blank" rel="noopener noreferrer">
            {s.content.codeUrl}
          </a>
          <br />
          <a href={detail.telescreenUrl} className="text-link" target="_blank" rel="noopener noreferrer">
            Hackatime in Telescreen ({project.hackatimeProject})
          </a>
        </p>
        <p style={{ whiteSpace: "pre-wrap" }}>{s.content.description}</p>
      </section>

      <section className="stack-sm" aria-labelledby="days">
        <h2 id="days" className="field-label">
          {s.status === "approved" ? "Days paid" : "Days this ship covers"}
        </h2>
        {days.length === 0 ? (
          <p className="small muted">
            none. the days were released when this ship was sent back or rejected, and a later ship can cover them.
          </p>
        ) : (
          <div className="table-scroll">
            <table className="table" data-testid="lite-admin-days">
              <thead>
                <tr>
                  <th>Day</th>
                  <th>Hackatime</th>
                  <th>Lapse</th>
                  <th>Productive</th>
                  <th>Multiplier</th>
                  <th>Rate</th>
                  <th>Coins</th>
                </tr>
              </thead>
              <tbody>
                {days.map((d) => (
                  <tr key={d.day}>
                    <td>{d.day}</td>
                    <td>{formatHours(d.hackatimeSeconds)}</td>
                    <td>{formatHours(d.lapseSeconds)}</td>
                    <td>{d.productive ? "Yes" : "No"}</td>
                    <td>{formatMultiplier(d.multiplier)}</td>
                    <td>{formatCoins(d.rate)}</td>
                    <td>{formatCoins(d.coins)}</td>
                  </tr>
                ))}
                <tr>
                  <td>
                    <strong>Total</strong>
                  </td>
                  <td colSpan={5}>{formatHours(total.seconds)}</td>
                  <td data-testid="lite-admin-total">
                    <strong>{formatCoins(total.coins)}</strong>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </section>

      {days.some((d) => d.entries.length > 0) && (
        <section className="stack" aria-labelledby="lapse">
          <h2 id="lapse" className="field-label">
            Lapse entries
          </h2>
          {days.flatMap((d) =>
            d.entries.map((e) => (
              <div key={e.id} className="stack-sm" data-testid="lite-admin-entry">
                <p className={e.struck ? "small lite-struck" : "small"} style={{ margin: 0 }}>
                  {e.day} · stated {e.minutes} min ·{" "}
                  <a href={e.url} className="text-link" target="_blank" rel="noopener noreferrer">
                    open recording
                  </a>
                </p>
                <p className="lite-journal small">{e.journal}</p>
                {reviewing && (
                  <form action={strikeLapseAction}>
                    <input type="hidden" name="shipId" value={s.id} />
                    <input type="hidden" name="entryId" value={e.id} />
                    <input type="hidden" name="struck" value={e.struck ? "0" : "1"} />
                    <button type="submit" className="text-link small">
                      {e.struck ? "Count this entry again" : "Strike this entry"}
                    </button>
                  </form>
                )}
              </div>
            )),
          )}
        </section>
      )}

      {reviews.length > 0 && (
        <section className="stack-sm" aria-labelledby="reviews">
          <h2 id="reviews" className="field-label">
            Review history
          </h2>
          {reviews.map((r, i) => (
            <div key={i} className="stack-sm" data-testid="lite-admin-review">
              <p className="small" style={{ margin: 0 }}>
                <strong>{DECISION_LABEL[r.decision]}</strong> by {r.by} · {fmt(r.at)}
              </p>
              {r.message && <p className="small" style={{ whiteSpace: "pre-wrap", margin: 0 }}>to them: {r.message}</p>}
              {r.justification && <p className="small muted" style={{ whiteSpace: "pre-wrap", margin: 0 }}>internal: {r.justification}</p>}
            </div>
          ))}
        </section>
      )}

      {reviewing && (
        <section className="stack-sm" aria-labelledby="decide">
          <h2 id="decide" className="field-label">
            Decide
          </h2>
          <LiteDecisionForm shipId={s.id} />
        </section>
      )}
    </div>
  );
}
