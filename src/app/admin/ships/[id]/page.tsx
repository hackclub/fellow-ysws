import Link from "next/link";
import { notFound } from "next/navigation";
import { ProjectScreenshot } from "@/components/admin/ProjectScreenshot";
import { ShipDecisionForm } from "@/components/admin/ShipDecisionForm";
import { airtableRecordUrl } from "@/lib/airtable/sync";
import { SHIP_ADMIN_LABEL } from "@/lib/applications/shared";
import { requireAdmin } from "@/lib/auth/guards";
import { formatHours } from "@/lib/hackatime-shared";
import { getShipDetail } from "@/lib/prototypes/admin";

const fmt = (d: Date) => d.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
const DECISION_LABEL = { approve: "Approved", needs_changes: "Needs changes", reject: "Rejected" } as const;

export default async function AdminShip({ params }: PageProps<"/admin/ships/[id]">) {
  const { id } = await params;
  await requireAdmin(`/admin/ships/${id}`);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const detail = await getShipDetail(id);
  if (!detail) notFound();
  const { ship: s, founder, applicationKind, justification, reviews, otherShips, minimumSeconds, teamSize } = detail;

  return (
    <div className="stack" style={{ gap: 32, maxWidth: 760 }}>
      <Link href="/admin?kind=ship" className="text-link small">← All ships</Link>
      <div className="stack-sm">
        <p className="caps small muted">Ship #{s.number}</p>
        <h1 style={{ fontSize: "2rem" }}>{founder.name ?? "(no name)"}</h1>
        <p className="small muted">
          {founder.email ?? "no email"} ·{" "}
          <Link href={`/admin/applications/${s.applicationId}`} className="text-link" data-testid="ship-application-link">
            {applicationKind} application
          </Link>
          {otherShips.length > 0 && (
            <>
              {" · other ships: "}
              {otherShips.map((o, i) => (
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

      <div className="panel-row">
        <span>Status</span>
        <span className="status" data-status={`ship-${s.status}`} data-testid="ship-admin-status">
          {SHIP_ADMIN_LABEL[s.status]}
        </span>
      </div>

      <section className="stack-sm" aria-labelledby="hours" data-testid="ship-admin-hours">
        <h2 id="hours" className="field-label">Hours (each from that person&apos;s own hackatime)</h2>
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th>Member</th>
                <th>Project</th>
                <th>Logged</th>
                <th>Claimed before</th>
                <th>Available</th>
                <th>In this ship</th>
                <th>Airtable</th>
              </tr>
            </thead>
            <tbody>
              {s.contributions.map((c) => {
                const url = c.airtable ? airtableRecordUrl(c.airtable.recordId) : null;
                return (
                  <tr key={c.userId} data-testid="ship-admin-member">
                    <td>{c.name}</td>
                    <td>
                      {c.project} <span className="small muted">({c.hackatimeId})</span>
                      {c.projects.length > 1 && (
                        <ul className="small muted" style={{ margin: "4px 0 0", paddingLeft: 16 }} data-testid="ship-admin-projects">
                          {c.projects.map((p) => (
                            <li key={p.name}>
                              {p.name}: {formatHours(p.loggedSeconds)} logged, {formatHours(p.claimedSeconds)} claimed before, {formatHours(p.putInSeconds)} in this ship
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td>{formatHours(c.loggedSeconds)}</td>
                    <td>{formatHours(c.claimedSeconds)}</td>
                    <td>{formatHours(c.availableSeconds)}</td>
                    <td>
                      <strong>{formatHours(c.putInSeconds)}</strong>
                    </td>
                    <td className="small">
                      {c.airtable ? (url ? <a href={url} target="_blank" rel="noopener noreferrer">record</a> : "synced") : c.putInSeconds > 0 && s.status === "approved" ? "waiting" : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="small" data-testid="ship-admin-total">
          <strong>{formatHours(s.totalSeconds)}</strong> of {formatHours(minimumSeconds)} needed ({teamSize} {teamSize === 1 ? "person" : "people"}).
        </p>
      </section>

      <dl className="stack-sm">
        <div>
          <dt className="field-label">Code URL</dt>
          <dd><a href={s.content.codeUrl} target="_blank" rel="noopener noreferrer" className="text-link">{s.content.codeUrl}</a></dd>
        </div>
        <div>
          <dt className="field-label">Playable URL</dt>
          <dd><a href={s.content.playableUrl} target="_blank" rel="noopener noreferrer" className="text-link">{s.content.playableUrl}</a></dd>
        </div>
        <div>
          <dt className="field-label">Description</dt>
          <dd style={{ whiteSpace: "pre-wrap" }} data-testid="ship-admin-description">{s.content.description}</dd>
        </div>
      </dl>
      <ProjectScreenshot storageKey={s.content.screenshotKey} />
      {s.submittedAt && <p className="small muted">submitted {fmt(s.submittedAt)}</p>}

      {justification && s.status === "approved" && (
        <div className="panel stack-sm">
          <span className="field-label">Justification (internal, synced)</span>
          <p style={{ whiteSpace: "pre-wrap" }}>{justification}</p>
        </div>
      )}
      {s.status === "submitted" && <ShipDecisionForm id={s.id} />}
      {s.status === "needs_changes" && <p className="notice" role="status">waiting for the founder to fix it and resubmit.</p>}

      {reviews.length > 0 && (
        <section className="stack-sm" aria-labelledby="reviews" data-testid="ship-reviews">
          <h2 id="reviews">Review history</h2>
          {reviews.map((r, i) => (
            <div key={i} className="panel stack-sm">
              <span className="small">
                <span className="caps">{DECISION_LABEL[r.decision]}</span> by {r.decidedBy} on {fmt(r.decidedAt)}
              </span>
              {r.message && <p style={{ whiteSpace: "pre-wrap", margin: 0 }}>to the team: {r.message}</p>}
              {r.justification && <p className="small muted" style={{ whiteSpace: "pre-wrap", margin: 0 }}>justification: {r.justification}</p>}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
