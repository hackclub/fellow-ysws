import Link from "next/link";
import { redirect } from "next/navigation";
import { ApplyForm } from "@/components/apply/ApplyForm";
import { requireUser } from "@/lib/auth/guards";
import { getApplicantState } from "@/lib/applications/service";
import { screenshotUrl } from "@/lib/screenshots/store";
import { env } from "@/lib/env";
import { projectsStateFor } from "@/lib/hackatime-projects";
import { getMyTeam } from "@/lib/teams/service";
import { ensureNewcomerChecked } from "@/lib/unified/newcomers";

export const metadata = { title: "Apply — Hack Club Fellows Fund™" };


export default async function ApplyPage({ searchParams }: PageProps<"/apply">) {
  const user = await requireUser("/apply");
  // Retries a newcomer lookup that failed at sign-in, before the form decides which aid path to show.
  await ensureNewcomerChecked(user.id);
  const mine = await getMyTeam(user.id);
  // Partners on an active team can't apply on their own; their team's page is on /submissions.
  if (mine?.role === "partner") redirect("/submissions?partner=1");
  const state = await getApplicantState(user);
  if (!state.canSubmit) redirect("/submissions");
  const { hackatime } = await searchParams;
  const projects = await projectsStateFor(user.id, typeof hackatime === "string" ? hackatime : undefined);
  const resubmitting = state.live?.status === "rejected_malformed";
  const reapplying = state.live?.status === "rejected_cut" || state.live?.status === "rejected_fraud";

  const content = state.live?.content;
  const screenshotKey = content && "screenshotKey" in content ? content.screenshotKey : undefined;

  return (
    <main className="container page">
      <div className="stack narrow">
        <h1>Apply to Fellows Fund™.</h1>
        <p className="lede">ten weeks. nine online, one in san francisco. three steps to get in the pile.</p>
        {resubmitting && (
          <p className="notice" role="status">
            your last application needs changes. read the note on{" "}
            <Link href="/submissions" className="text-link accent">
              your submission
            </Link>
            , then submit a fixed version here.
          </p>
        )}
        {reapplying && (
          <p className="notice" role="status">
            welcome back.
            {!state.aidAvailable && !state.autoAid && " financial aid can only be requested once, so apply with a hackatime project."}
          </p>
        )}
      </div>
      <ApplyForm
        projects={projects}
        screenshotUrl={screenshotUrl(screenshotKey)}
        hasScreenshot={!!screenshotKey}
        aidAvailable={state.aidAvailable}
        autoAidAlone={state.newcomer}
        defaultAid={resubmitting && state.live?.kind === "aid"}
        team={mine?.team ?? null}
        appUrl={env().APP_URL.replace(/\/$/, "")}
      />
    </main>
  );
}
