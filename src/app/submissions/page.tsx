import { screenshotUrl } from "@/lib/screenshots/store";
import Link from "next/link";
import { ClearApplyDraft } from "@/components/apply/ClearApplyDraft";
import { PortalHero } from "@/components/portal/PortalHero";
import { LeaveButton } from "@/components/submissions/LeaveButton";
import { ProgramSection } from "@/components/submissions/ProgramSection";
import { PartnerProjectForm } from "@/components/submissions/PartnerProjectForm";
import { ShipSection } from "@/components/submissions/ShipSection";
import { StatusBox, StatusCard } from "@/components/submissions/StatusCard";
import { TeamMembers } from "@/components/submissions/TeamMembers";
import { interviewBookingUrl } from "@/content/portal";
import { requireUser } from "@/lib/auth/guards";
import { decisionSeen, firstName, getPortalState } from "@/lib/applications/portal";
import { projectsStateFor } from "@/lib/hackatime-projects";
import { getMyPartnerProject, memberProjectsOf, membersOfApplication } from "@/lib/teams/service";
import { isBanned } from "@/lib/applications/service";
import { portalProgram } from "@/lib/program/team";
import { portalShips } from "@/lib/prototypes/service";
import { markShipMessageSeen } from "@/lib/outreach/seen";
import { db } from "@/db";
import { DisconnectHackatime } from "@/components/DisconnectHackatime";
import { hasGrant } from "@/lib/metrics/grants";
import { disconnectHackatimeAction } from "./actions";
import { ensureNewcomerChecked } from "@/lib/unified/newcomers";

export const metadata = { title: "Applicant portal — Hack Club Fellows Fund™" };

export default async function SubmissionsPage({ searchParams }: PageProps<"/submissions">) {
  const user = await requireUser("/submissions");
  await ensureNewcomerChecked(user.id);
  const { app, partner } = await getPortalState(user);
  const q = await searchParams;
  const [members, seen, partnerProject, frozen, banned, program, shipTeam] = await Promise.all([
    app ? membersOfApplication(app.id) : [],
    decisionSeen(app),
    partner ? getMyPartnerProject(user.id) : null,
    partner && app?.feeMode === "each_pays" ? memberProjectsOf(app.id) : [],
    app?.status === "rejected_fraud" ? isBanned(db(), user.id) : false,
    portalProgram(user.id),
    portalShips(user.id),
  ]);
  // Shown once the acceptance letter has been opened, so it never spoils the decision.
  const connected = await hasGrant(user.id);
  const showProgram = !!program && (program.applicationId !== app?.id || seen);
  // A partner sees only their own submitted project, not their teammates'.
  const ownProject = frozen.find((p) => p.userId === user.id) ?? null;
  // While the team is open, a partner on an "everyone pays" team adds their own project here.
  const addsProject = !!partner?.open && partnerProject?.open === true && partnerProject.feeMode === "each_pays";
  const projects = addsProject
    ? await projectsStateFor(user.id, typeof q.hackatime === "string" ? q.hackatime : undefined)
    : null;
  // Same gate as the program: only once the acceptance letter has been opened.
  const showShips = !!shipTeam && (shipTeam.applicationId !== app?.id || seen);
  // For outreach: the founder is looking at a "needs changes" note or a rejection.
  if (showShips && shipTeam.role === "founder") await markShipMessageSeen(user.id, shipTeam.applicationId);
  // Every member adds their own hours while the team can still ship.
  const shipProjects =
    showShips && !shipTeam.exited
      ? await projectsStateFor(user.id, typeof q.hackatime === "string" ? q.hackatime : undefined, { all: true })
      : null;

  return (
    <main>
      <ClearApplyDraft />
      <PortalHero name={firstName(user.name)} kind={app?.kind ?? null} role={partner ? "partner" : "founder"} />

      <div className="container page portal-body">
        {q.submitted && (
          <p className="notice" role="status">
            submitted. you&apos;re in the pile.
          </p>
        )}
        {q.joined && (
          <p className="notice" role="status">
            you joined the team.
          </p>
        )}
        {q.left && (
          <p className="notice" role="status">
            you left the team.
          </p>
        )}
        {q.project === "saved" && (
          <p className="notice" role="status">
            your project is saved. you&apos;re ready.
          </p>
        )}
        {q.ship === "saved" && (
          <p className="notice" role="status">
            your ship draft is saved.
          </p>
        )}
        {q.ship === "hours" && (
          <p className="notice" role="status">
            your hours are added to the ship.
          </p>
        )}
        {q.ship === "submitted" && (
          <p className="notice" role="status">
            your ship is submitted. we&apos;ll review it.
          </p>
        )}
        {q.partner && partner && (
          <p className="notice" role="status">
            you&apos;re a partner on a team, so you can&apos;t apply on your own until its application is decided.
          </p>
        )}
        {q.leave === "refused" && (
          <p className="notice" role="alert">
            your team has already applied, so you can&apos;t leave it now.
          </p>
        )}
        {q.program === "left" && (
          <p className="notice" role="status">
            your team left the program.
          </p>
        )}
        {q.hackatime === "disconnected" && (
          <p className="notice" role="status">
            hackatime is disconnected. we&apos;ve deleted our access to it.
          </p>
        )}
        {q.deleted && (
          <p className="notice" role="status">
            your application was deleted.
          </p>
        )}
        {q.delete === "refused" && (
          <p className="notice" role="alert">
            decided applications can&apos;t be deleted.
          </p>
        )}

        {app ? (
          <StatusCard
            app={app}
            members={members}
            viewer={partner ? "partner" : "founder"}
            decisionSeen={seen}
            ownProject={ownProject}
            banned={banned}
            bookingUrl={
              !partner && app.status === "interview"
                ? interviewBookingUrl({ name: user.name, email: user.email, applicationId: app.id })
                : null
            }
          />
        ) : (
          <section className="stack" aria-labelledby="status-heading">
            <h2 id="status-heading">Application status:</h2>
            <StatusBox title={["Not", "started"]}>
              {partner ? (
                <p className="status-body">
                  your team hasn&apos;t applied yet. the founder submits the application for everyone.
                </p>
              ) : (
                <>
                  <p className="status-body">you haven&apos;t applied yet.</p>
                  <div>
                    <Link href="/apply" className="button">
                      Apply to FELLOWS FUND™
                    </Link>
                  </div>
                </>
              )}
            </StatusBox>
          </section>
        )}

        {showProgram && program && <ProgramSection program={program} />}

        {showShips && shipTeam && <ShipSection team={shipTeam} viewerId={user.id} projects={shipProjects} />}

        {addsProject && partnerProject && projects && (
          <PartnerProjectForm
            key={partnerProject.project?.savedAt.toISOString() ?? partnerProject.teamId}
            founderName={partnerProject.founderName}
            projects={projects}
            saved={partnerProject.project}
            screenshotUrl={screenshotUrl(partnerProject.project?.content.screenshotKey)}
          />
        )}
        {partner?.open && partnerProject?.open && partnerProject.feeMode === "founder_pays" && (
          <p className="notice" role="status" data-testid="founder-covers">
            {partnerProject.founderName} is covering your hours, so you don&apos;t need to add a project.
          </p>
        )}

        {partner?.open && (
          <>
            <TeamMembers members={partner.members} title={app ? "Team right now" : "Team"} />
            <div>
              <LeaveButton />
            </div>
          </>
        )}

        {connected && <DisconnectHackatime action={disconnectHackatimeAction} />}
        <form action="/auth/signout" method="post">
          <button className="text-link" type="submit">
            Sign out
          </button>
        </form>
      </div>
    </main>
  );
}
