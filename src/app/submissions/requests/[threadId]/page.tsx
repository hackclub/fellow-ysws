import Link from "next/link";
import { notFound } from "next/navigation";
import { teamReplyAction } from "@/app/submissions/program-actions";
import { ReplyForm } from "@/components/program/ReplyForm";
import { requireUser } from "@/lib/auth/guards";
import { teamThread } from "@/lib/program/team";
import { THREAD_KIND_LABEL, THREAD_STATE_LABEL } from "@/lib/program/shared";

export const metadata = { title: "Request — Hack Club Fellows Fund™" };

const fmt = (d: Date) => d.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });

export default async function TeamThreadPage({ params }: PageProps<"/submissions/requests/[threadId]">) {
  const { threadId } = await params;
  const user = await requireUser(`/submissions/requests/${threadId}`);
  if (!/^[0-9a-f-]{36}$/i.test(threadId)) notFound();
  const found = await teamThread(user.id, threadId);
  if (!found) notFound();
  const { thread, messages } = found;

  return (
    <main className="container page" style={{ gap: 28 }}>
      <Link href="/submissions" className="text-link small">
        ← Back to your portal
      </Link>
      <div className="stack-sm">
        <h1 style={{ fontSize: "1.8rem" }}>{THREAD_KIND_LABEL[thread.kind]}</h1>
        <p className="small muted">
          opened by {thread.openedBy} on {fmt(thread.createdAt)} ·{" "}
          <span className="status" data-status={`thread-${thread.state}`}>
            {THREAD_STATE_LABEL[thread.state]}
          </span>
        </p>
      </div>
      <ol className="messages">
        {messages.map((m) => (
          <li key={m.id} className={`message ${m.fromTeam ? "from-team" : "from-admin"}`} data-testid="message">
            <p className="small muted">
              {m.authorName} · {fmt(m.createdAt)}
            </p>
            <p style={{ whiteSpace: "pre-wrap" }}>{m.body}</p>
          </li>
        ))}
      </ol>
      {thread.state === "closed" ? (
        <p className="notice">this request is closed because your team left the program.</p>
      ) : (
        <ReplyForm action={teamReplyAction} fields={{ threadId }} hint="everyone on your team can see this thread." />
      )}
    </main>
  );
}
