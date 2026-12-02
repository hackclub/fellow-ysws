import Link from "next/link";
import { requireAdmin } from "@/lib/auth/guards";
import { listPrograms } from "@/lib/program/admin";
import { formatDollars } from "@/lib/program/shared";

const fmt = (d: Date) => d.toLocaleDateString("en-US", { dateStyle: "medium" });

export default async function ProgramList() {
  await requireAdmin("/admin/program");
  const rows = await listPrograms();
  return (
    <div className="stack" style={{ gap: 24 }}>
      <h1>Program.</h1>
      <p className="small muted">accepted teams. flagged teams have unread messages or just left the program.</p>
      <div className="table-scroll">
        <table className="table" data-testid="program-list">
          <thead>
            <tr>
              <th>Team</th>
              <th>Members</th>
              <th>Milestones</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.applicationId} data-flagged={r.flagged || undefined}>
                <td>
                  {r.flagged && <span className="unread-dot" aria-label="needs attention" />}
                  <Link href={`/admin/program/${r.applicationId}`}>{r.founderName}</Link>
                  {r.selectedAt && <span className="muted small"> · since {fmt(r.selectedAt)}</span>}
                </td>
                <td>{r.memberCount}</td>
                <td className="small">
                  {r.milestones.total === 0
                    ? "none yet"
                    : `${r.milestones.hit}/${r.milestones.total} hit · ${r.milestones.paid} paid`}
                  {r.milestones.owed > 0 && (
                    <span className="status" data-status="owed">
                      {" "}
                      owed {formatDollars(r.milestones.owedCents)}
                    </span>
                  )}
                </td>
                <td className="small">
                  {r.left && (
                    <span className="status" data-status="left">
                      left
                    </span>
                  )}{" "}
                  {r.unreadThreads > 0 && `${r.unreadThreads} unread request${r.unreadThreads === 1 ? "" : "s"}`}
                  {r.exitUnseen && " · founder left"}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={4} className="muted">
                  no accepted teams yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
