import Link from "next/link";
import { redirect } from "next/navigation";
import { LeaveProgramForm } from "@/components/submissions/LeaveProgramForm";
import { requireUser } from "@/lib/auth/guards";
import { portalProgram } from "@/lib/program/team";

export const metadata = { title: "Leave the program — Hack Club Fellows Fund™" };

/** Founder only: takes the whole team out of the program. */
export default async function LeaveProgramPage() {
  const user = await requireUser("/submissions/leave");
  const program = await portalProgram(user.id);
  if (!program || program.role !== "founder" || program.left) redirect("/submissions");
  return (
    <main className="container narrow page stack" style={{ gap: 24 }}>
      <Link href="/submissions" className="text-link small">
        ← Back to your portal
      </Link>
      <h1 style={{ fontSize: "2rem" }}>Leave the program</h1>
      <div className="stack-sm">
        <p>this takes your whole team out of the program, not just you. it can&apos;t be undone.</p>
        <ul className="bullets">
          <li>your requests close and nobody on the team can open new ones.</li>
          <li>your milestones stop where they are.</li>
          <li>you can&apos;t unship your project, and you can&apos;t ship it anywhere else.</li>
        </ul>
      </div>
      <LeaveProgramForm />
    </main>
  );
}
