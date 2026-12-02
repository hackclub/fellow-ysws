import Link from "next/link";
import { notFound } from "next/navigation";
import { MilestoneForm } from "@/components/admin/program/MilestoneForm";
import { NoteForm } from "@/components/admin/program/NoteForm";
import { PaidForm } from "@/components/admin/program/PaidForm";
import { StepButton } from "@/components/admin/program/StepButton";
import { milestoneStepAction } from "@/app/admin/program/actions";
import { requireAdmin } from "@/lib/auth/guards";
import { getProgram } from "@/lib/program/admin";
import { formatDollars, MILESTONE_STATE_LABEL, THREAD_KIND_LABEL, THREAD_STATE_LABEL } from "@/lib/program/shared";

const fmt = (d: Date) => d.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
const day = (d: Date) => d.toLocaleDateString("en-US", { dateStyle: "medium" });

export default async function ProgramPage({ params }: PageProps<"/admin/program/[applicationId]">) {
  const { applicationId } = await params;
  await requireAdmin(`/admin/program/${applicationId}`);
  if (!/^[0-9a-f-]{36}$/i.test(applicationId)) notFound();
  const detail = await getProgram(applicationId);
  if (!detail) notFound();
  const { program, exit, milestones, notes, threads } = detail;
  const founder = program.members.find((m) => m.role === "founder");
  const left = !!exit;
  const step = (milestoneId: string) => ({ applicationId, milestoneId });

  return (
    <div className="stack" style={{ gap: 32, maxWidth: 720 }}>
      <Link href="/admin/program" className="text-link small">← All teams</Link>
      <div className="stack-sm">
        <h1 style={{ fontSize: "2rem" }}>{founder?.name ?? "(no name)"}&apos;s team</h1>
        <p className="small muted">
          {program.selectedAt && <>accepted {day(program.selectedAt)} · </>}
          <Link href={`/admin/applications/${applicationId}`} className="text-link">application</Link>
        </p>
      </div>

      {exit && (
        <div className="notice stack-sm" role="status" data-testid="program-exit">
          <strong>{exit.founderName} took the team out of the program on {fmt(exit.at)}.</strong>
          <p style={{ whiteSpace: "pre-wrap" }}>reason: {exit.reason}</p>
          <p className="small">threads are closed and milestones are frozen. you can still record owed payouts.</p>
        </div>
      )}

      <section className="stack-sm" aria-labelledby="members">
        <h2 id="members">Members</h2>
        <ul className="team-list">
          {program.members.map((m) => (
            <li key={m.userId} className="panel-row">
              <span>{m.name}</span>
              <span className="small muted">
                {m.role} · {m.slackId ? "on slack" : "no slack id"}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="stack" aria-labelledby="milestones">
        <h2 id="milestones">Milestones</h2>
        {milestones.length === 0 && <p className="muted small">no milestones yet.</p>}
        {milestones.map((m) => (
          <article key={m.id} className="panel stack-sm" data-testid="milestone">
            <div className="panel-row" style={{ padding: 0, border: 0 }}>
              <strong>{m.title}</strong>
              <span>
                <span className="small">{m.amountCents === null ? "unpaid" : formatDollars(m.amountCents)}</span>{" "}
                <span className="status" data-status={m.owed ? "owed" : `ms-${m.state}`}>
                  {m.owed ? "hit · owed" : MILESTONE_STATE_LABEL[m.state]}
                </span>
              </span>
            </div>
            <p style={{ whiteSpace: "pre-wrap" }}>{m.goal}</p>
            {m.hitAt && (
              <p className="small muted">
                hit {day(m.hitAt)} (confirmed by {m.hitBy ?? "unknown"})
              </p>
            )}
            {m.paidAt && m.paidAmountCents !== null && (
              <p className="small muted">
                paid {formatDollars(m.paidAmountCents)} on {day(m.paidAt)} by {m.paidBy ?? "unknown"}
                {m.paidNote && <> · note: {m.paidNote}</>}
              </p>
            )}
            <div className="row-actions">
              {!left && m.state === "open" && <StepButton action={milestoneStepAction} fields={{ ...step(m.id), step: "hit" }} label="Mark hit" />}
              {m.state === "hit" && m.amountCents !== null && <PaidForm applicationId={applicationId} milestoneId={m.id} amountCents={m.amountCents} />}
              {!left && m.state === "hit" && <StepButton action={milestoneStepAction} fields={{ ...step(m.id), step: "undo_hit" }} label="Undo hit" quiet />}
              {!left && m.state === "paid" && <StepButton action={milestoneStepAction} fields={{ ...step(m.id), step: "undo_paid" }} label="Undo paid" quiet />}
              {!left && m.state !== "paid" && <MilestoneForm applicationId={applicationId} milestone={m} />}
              {!left && m.state === "open" && <StepButton action={milestoneStepAction} fields={{ ...step(m.id), step: "delete" }} label="Delete" danger />}
            </div>
          </article>
        ))}
        {!left && <MilestoneForm applicationId={applicationId} />}
      </section>

      <section className="stack-sm" aria-labelledby="requests">
        <h2 id="requests">Requests</h2>
        {threads.length === 0 && <p className="muted small">the team hasn&apos;t asked for anything yet.</p>}
        <ul className="team-list">
          {threads.map((t) => (
            <li key={t.id} className="panel-row" data-testid="admin-thread">
              <span>
                {t.adminUnread && <span className="unread-dot" aria-label="unread" />}
                <Link href={`/admin/program/${applicationId}/threads/${t.id}`}>{THREAD_KIND_LABEL[t.kind]}</Link>
                <span className="small muted"> · {t.openedBy} · {fmt(t.lastActivityAt)}</span>
              </span>
              <span className="status" data-status={`thread-${t.state}`}>{THREAD_STATE_LABEL[t.state]}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="stack" aria-labelledby="notes">
        <h2 id="notes">Notes</h2>
        <NoteForm applicationId={applicationId} />
        {notes.map((n) => (
          <article key={n.id} className="panel stack-sm" data-testid="note">
            <p style={{ whiteSpace: "pre-wrap" }}>{n.body}</p>
            <p className="small muted">
              {n.author} · {fmt(n.createdAt)}
            </p>
          </article>
        ))}
      </section>
    </div>
  );
}
