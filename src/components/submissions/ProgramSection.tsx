import Link from "next/link";
import type { PortalProgram } from "@/lib/program/team";
import { formatDollars, MILESTONE_STATE_LABEL, THREAD_KIND_LABEL, THREAD_STATE_LABEL } from "@/lib/program/shared";
import { NewRequestForm } from "./NewRequestForm";

const day = (d: Date) => d.toLocaleDateString("en-US", { dateStyle: "medium" });

/** What an accepted team sees in the portal: milestones, requests, and (founder) the way out. */
export function ProgramSection({ program }: { program: PortalProgram }) {
  const left = !!program.left;
  return (
    <section className="stack" aria-labelledby="program-heading" data-testid="program-section">
      <h2 id="program-heading">Your program</h2>
      {program.left && (
        <p className="notice" role="status" data-testid="program-left">
          your team left the program on {day(program.left.at)}. everything below is read-only.
        </p>
      )}

      <div className="stack-sm">
        <span className="field-label">Milestones</span>
        {program.milestones.length === 0 ? (
          <p className="small muted">no milestones yet. we&apos;ll add them here.</p>
        ) : (
          <ul className="team-list">
            {program.milestones.map((m) => (
              <li key={m.id} className="panel stack-sm" data-testid="team-milestone">
                <div className="panel-row" style={{ padding: 0, border: 0 }}>
                  <strong>{m.title}</strong>
                  <span>
                    <span className="small">{m.amountCents === null ? "unpaid" : formatDollars(m.amountCents)}</span>{" "}
                    <span className="status" data-status={`ms-${m.state}`}>
                      {MILESTONE_STATE_LABEL[m.state]}
                    </span>
                  </span>
                </div>
                <p className="small" style={{ whiteSpace: "pre-wrap" }}>
                  {m.goal}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="stack-sm">
        <span className="field-label">Requests</span>
        {program.threads.length > 0 && (
          <ul className="team-list">
            {program.threads.map((t) => (
              <li key={t.id} className="panel-row" data-testid="team-thread">
                <span>
                  {t.teamUnread && <span className="unread-dot" aria-label="new reply" />}
                  <Link href={`/submissions/requests/${t.id}`} className="text-link">
                    {THREAD_KIND_LABEL[t.kind]}
                  </Link>
                  <span className="small muted"> · {day(t.lastActivityAt)}</span>
                </span>
                <span className="status" data-status={`thread-${t.state}`}>
                  {THREAD_STATE_LABEL[t.state]}
                </span>
              </li>
            ))}
          </ul>
        )}
        {!left && <NewRequestForm />}
      </div>

      {!left && program.role === "founder" && (
        <div>
          <Link href="/submissions/leave" className="text-link danger">
            Leave the program
          </Link>
        </div>
      )}
    </section>
  );
}
