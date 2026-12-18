import Link from "next/link";
import { notFound } from "next/navigation";
import { markBusinessReviewedAction, resendToAriAction, strikeLapseAction } from "@/app/lite/admin/actions";
import { Journal } from "@/components/lite/Journal";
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
  const { ship: s, project, owner, days, total, reviews, ari, technical, business } = detail;
  const reviewing = s.status === "submitted";
  const deflated = technical.claimedSeconds !== null && technical.approvedSeconds !== null && technical.approvedSeconds < technical.claimedSeconds;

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
          that entry can&apos;t be struck: only business entries can, and only until the ship&apos;s business time is paid.
        </p>
      )}
      {q.business === "refused" && (
        <p className="notice" role="alert">
          this ship&apos;s business time can&apos;t be reviewed: it was sent back, rejected or already paid.
        </p>
      )}
      {q.business === "reviewed" && (
        <p className="notice" role="status">
          {business.paidAt ? "business time reviewed and paid." : "business time reviewed. it is paid the moment ari approves the ship."}
        </p>
      )}
      {typeof q.ari === "string" && (
        <p className="notice" role="status" data-testid="lite-ari-resent">
          {q.ari === "sent" ? "ari has the ship." : q.ari === "skipped" ? "nothing was sent: ari isn't configured here, or the ship isn't under review." : "ari didn't take it. the reason is below."}
        </p>
      )}
      {ari.flag && (
        <p className="notice" role="alert" data-testid="lite-ari-flag">
          ari reported <strong>{ari.flag}</strong>
          {ari.flagAt && ` on ${fmt(ari.flagAt)}`} after deciding this ship. nothing here changed because of it: check the ship in ari and decide what to do.
        </p>
      )}
      {detail.fundClaimedSeconds > 0 && (
        <p className="notice" role="alert" data-testid="lite-fund-claim">
          double-dip warning: this person has claimed {formatHours(detail.fundClaimedSeconds)} in Fellows Fund on the same hackatime{" "}
          {project.hackatimeProjects.length > 1 ? "projects" : "project"} ({project.hackatimeProject}).
        </p>
      )}

      <div className="panel-row">
        <span>Status</span>
        <span className="status" data-testid="lite-admin-status">
          {SHIP_ADMIN_LABEL[s.status]}
        </span>
      </div>

      <section className="stack-sm" aria-labelledby="ari">
        <h2 id="ari" className="field-label">
          Review in Ari
        </h2>
        <p className="small" style={{ margin: 0 }} data-testid="lite-ari-state">
          {ari.sentAt
            ? `ari has this ship${ari.shipId ? ` as ${ari.shipId}` : ""} since ${fmt(ari.sentAt)}.`
            : reviewing
              ? `not sent to ari yet${ari.attempts ? `: ${ari.attempts} ${ari.attempts === 1 ? "try" : "tries"}, last answer ${ari.error ?? "none"}` : ""}. ${
                  ari.nextAttemptAt ? `next try ${fmt(ari.nextAttemptAt)}.` : ari.attempts ? "it won't be tried again until you resend it." : ""
                }`
              : "decided before ships were sent to ari."}
        </p>
        {technical.claimedSeconds !== null && (
          <p className="small" style={{ margin: 0 }} data-testid="lite-ari-hours">
            {formatHours(technical.claimedSeconds)} of technical time claimed
            {deflated && (
              <>
                , <strong>{formatHours(technical.approvedSeconds!)} approved</strong>
              </>
            )}
            {s.status === "approved" && !deflated && ", approved in full"}.
          </p>
        )}
        <p className="small muted" style={{ margin: 0 }}>
          ari approves, asks for changes or rejects. nobody decides a ship here.
        </p>
        {reviewing && (
          <form action={resendToAriAction}>
            <input type="hidden" name="shipId" value={s.id} />
            <button type="submit" className="text-link small">
              Send to Ari again
            </button>
          </form>
        )}
      </section>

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
          {detail.telescreen.map((t, i) => (
            <span key={t.project}>
              {i > 0 && <br />}
              <a href={t.url} className="text-link" target="_blank" rel="noopener noreferrer">
                Hackatime in Telescreen ({t.project})
              </a>
            </span>
          ))}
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
                  <th>From Lapse</th>
                  <th>Business</th>
                  <th>Technical</th>
                  <th>Struck</th>
                  <th>Productive</th>
                  <th>Multiplier</th>
                  <th>Rate</th>
                  <th>Alt coins</th>
                </tr>
              </thead>
              <tbody>
                {days.map((d) => (
                  <tr key={d.day}>
                    <td>{d.day}</td>
                    <td>{formatHours(d.hackatimeSeconds)}</td>
                    <td>{formatHours(d.lapseSeconds)}</td>
                    <td data-testid="lite-admin-business">{formatHours(d.businessSeconds)}</td>
                    <td data-testid="lite-admin-technical">{formatHours(d.technicalSeconds)}</td>
                    <td>{d.struckSeconds ? formatHours(d.struckSeconds) : "—"}</td>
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
                  <td colSpan={8}>{formatHours(total.seconds)} paid</td>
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
            Journal entries
          </h2>
          <p className="small muted">
            an entry carries the time of the lapse recording it links to. business entries make that time business time, which is reviewed here and never sent to ari.
            striking a business entry means its time pays nothing. technical time is ari&apos;s to review.
          </p>
          {days.flatMap((d) =>
            d.entries.map((e) => (
              <div key={e.id} className="stack-sm" data-testid="lite-admin-entry">
                <p className={e.struck ? "small lite-struck" : "small"} style={{ margin: 0 }}>
                  {e.day} · <strong data-testid="lite-admin-entry-kind">{e.kind}</strong>
                  {e.kindByReviewer && " (set by a reviewer)"} ·{" "}
                  {e.minutes !== null ? `stated ${e.minutes} min` : e.url ? `${formatHours(e.seconds)} from its recording` : "no recording"}
                  {e.url && (
                    <>
                      {" · "}
                      <a href={e.url} className="text-link" target="_blank" rel="noopener noreferrer">
                        open recording
                      </a>
                    </>
                  )}
                </p>
                <Journal text={e.journal} className="lite-journal small" />
                {business.canReview && e.kind === "business" && (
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
                <strong>{DECISION_LABEL[r.decision]}</strong> {r.source === "ari" ? "in ari by" : "by"} {r.by} · {fmt(r.at)}
              </p>
              {r.message && <p className="small" style={{ whiteSpace: "pre-wrap", margin: 0 }}>to them: {r.message}</p>}
              {r.justification && <p className="small muted" style={{ whiteSpace: "pre-wrap", margin: 0 }}>internal: {r.justification}</p>}
            </div>
          ))}
        </section>
      )}

      {(business.seconds > 0 || business.reviewedAt) && (
        <section className="stack-sm" aria-labelledby="business">
          <h2 id="business" className="field-label">
            Business time
          </h2>
          <p className="small" style={{ margin: 0 }} data-testid="lite-business-state">
            {formatHours(business.seconds)} of business time
            {business.paidAt
              ? `, paid ${fmt(business.paidAt)}.`
              : business.reviewedAt
                ? `, reviewed by ${business.reviewedBy ?? "an admin"} on ${fmt(business.reviewedAt)}. ${formatCoins(business.pending)} alt coins are paid ${
                    s.status === "approved" ? "now" : "the moment ari approves the ship"
                  }.`
                : `, worth ${formatCoins(business.pending)} alt coins, not reviewed yet. it is paid only after you mark it reviewed and ari approves the ship.`}
          </p>
          {business.canReview && !business.reviewedAt && (
            <form action={markBusinessReviewedAction}>
              <input type="hidden" name="shipId" value={s.id} />
              <button type="submit" className="button" data-testid="lite-business-reviewed">
                Mark business time reviewed
              </button>
            </form>
          )}
        </section>
      )}
    </div>
  );
}
