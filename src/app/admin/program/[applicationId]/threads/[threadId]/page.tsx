import Link from "next/link";
import { notFound } from "next/navigation";
import { adminReplyAction, threadStepAction } from "@/app/admin/program/actions";
import { StepButton } from "@/components/admin/program/StepButton";
import { ReplyForm } from "@/components/program/ReplyForm";
import { requireAdmin } from "@/lib/auth/guards";
import { getThread } from "@/lib/program/admin";
import { slackStatusText, THREAD_KIND_LABEL, THREAD_STATE_LABEL } from "@/lib/program/shared";

const fmt = (d: Date) => d.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });

export default async function AdminThreadPage({ params }: PageProps<"/admin/program/[applicationId]/threads/[threadId]">) {
  const { applicationId, threadId } = await params;
  await requireAdmin(`/admin/program/${applicationId}/threads/${threadId}`);
  if (!/^[0-9a-f-]{36}$/i.test(applicationId) || !/^[0-9a-f-]{36}$/i.test(threadId)) notFound();
  const found = await getThread(applicationId, threadId);
  if (!found) notFound();
  const { program, thread, messages } = found;
  const founder = program.members.find((m) => m.role === "founder");
  const fields = { applicationId, threadId };

  return (
    <div className="stack" style={{ gap: 28, maxWidth: 680 }}>
      <Link href={`/admin/program/${applicationId}`} className="text-link small">
        ← {founder?.name ?? "(no name)"}&apos;s team
      </Link>
      <div className="stack-sm">
        <h1 style={{ fontSize: "1.8rem" }}>{THREAD_KIND_LABEL[thread.kind]}</h1>
        <p className="small muted">
          opened by {thread.openedBy} on {fmt(thread.createdAt)} ·{" "}
          <span className="status" data-status={`thread-${thread.state}`} data-testid="thread-state">
            {THREAD_STATE_LABEL[thread.state]}
          </span>
        </p>
      </div>

      <ol className="messages">
        {messages.map((m) => {
          const slack = slackStatusText(m.slackStatus, m.slackDetail);
          return (
            <li key={m.id} className={`message ${m.authorRole === "admin" ? "from-admin" : "from-team"}`} data-testid="message">
              <p className="small muted">
                {m.authorName}
                {m.authorRole === "admin" && " (admin)"} · {fmt(m.createdAt)}
              </p>
              <p style={{ whiteSpace: "pre-wrap" }}>{m.body}</p>
              {slack && (
                <div className="small muted row-actions" data-testid="slack-status">
                  <span>{slack}</span>
                  {m.slackStatus === "failed" && (
                    <StepButton action={threadStepAction} fields={{ ...fields, step: "retry_slack", messageId: m.id }} label="Retry" quiet />
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>

      {thread.state === "closed" ? (
        <p className="notice">this thread is closed: the team left the program.</p>
      ) : (
        <>
          <ReplyForm
            action={adminReplyAction}
            fields={fields}
            hint="the team sees this here, and your reply goes to the team's slack group dm if you own the slack token."
          />
          <div className="row-actions">
            {thread.state === "open" ? (
              <StepButton action={threadStepAction} fields={{ ...fields, step: "resolve" }} label="Mark resolved" />
            ) : (
              <StepButton action={threadStepAction} fields={{ ...fields, step: "reopen" }} label="Reopen" />
            )}
          </div>
        </>
      )}
    </div>
  );
}
