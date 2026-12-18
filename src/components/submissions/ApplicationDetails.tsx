import type { ApplicationView } from "@/lib/applications/service";
import { hackatimePicks, type AidContent, type HackatimePick, type PartnerProjectContent, type ProjectContent } from "@/lib/applications/shared";
import type { ReactNode } from "react";
import { formatHours } from "@/lib/hackatime-shared";

const fmt = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

/** The Hackatime project picked, or each of several with its own time. */
function PickedProjects({ picks }: { picks: HackatimePick[] }) {
  if (picks.length < 2) return <>{picks[0]?.name}</>;
  return (
    <span data-testid="picked-projects">
      {picks.map((p, i) => (
        <span key={p.name}>
          {i > 0 && ", "}
          {p.name} <span className="muted">({formatHours(p.seconds)})</span>
        </span>
      ))}
    </span>
  );
}

export const FEE_MODE_LABEL = {
  founder_pays: "the founder paid for everyone",
  each_pays: "everyone paid for themselves",
} as const;

/** A partner's own project on an "each pays" application (no video: the founder's covers the team). */
export function PartnerProjectDetails({
  content,
  snapshotSeconds,
  creditedSeconds,
  extra,
}: {
  content: PartnerProjectContent;
  snapshotSeconds: number;
  creditedSeconds: number;
  /** Rendered after the hours, e.g. an admin Telescreen link. */
  extra?: ReactNode;
}) {
  return (
    <dl className="dl">
      <dt>{content.hackatimeProjects?.length ? "Hackatime projects" : "Hackatime project"}</dt>
      <dd>
        <PickedProjects picks={hackatimePicks(content, snapshotSeconds)} />
        <span className="muted">
          {" "}
          — {formatHours(snapshotSeconds)} logged{content.hackatimeProjects?.length ? " in total" : ""}, {formatHours(creditedSeconds)} credited
        </span>
        {extra}
      </dd>
      <dt>Code</dt>
      <dd>
        <a href={content.codeUrl} rel="noopener noreferrer" target="_blank">{content.codeUrl}</a>
      </dd>
      <dt>Playable</dt>
      <dd>
        <a href={content.playableUrl} rel="noopener noreferrer nofollow" target="_blank">{content.playableUrl}</a>
      </dd>
      <dt>Description</dt>
      <dd>{content.description}</dd>
      <dt>Heard from</dt>
      <dd>{content.heardFrom}</dd>
    </dl>
  );
}

export const AID_BASIS_LABEL = {
  automatic: "automatic: someone on the team is new to hack club",
  self_reported: "self-reported: the founder asked for it",
} as const;

/**
 * Read-only view of an application's contents (applicant and admin).
 * `newcomers` is for reviewers only: the names of the members who were new to Hack Club at submission.
 */
export function ApplicationDetails({ app, newcomers }: { app: ApplicationView; newcomers?: string[] }) {
  if (app.kind === "project") {
    const c = app.content as ProjectContent;
    return (
      <dl className="dl">
        <dt>Type</dt>
        <dd>project</dd>
        <dt>{c.hackatimeProjects?.length ? "Hackatime projects" : "Hackatime project"}</dt>
        <dd>
          <PickedProjects picks={hackatimePicks(c, app.hackatimeSecondsSnapshot ?? 0)} />
          {app.hackatimeSecondsSnapshot != null && (
            <span className="muted">
              {" "}
              — {formatHours(app.hackatimeSecondsSnapshot)} logged{c.hackatimeProjects?.length ? " in total" : ""}
              {app.creditedSeconds != null && `, ${formatHours(app.creditedSeconds)} credited`}
            </span>
          )}
        </dd>
        <dt>Code</dt>
        <dd>
          <a href={c.codeUrl} rel="noopener noreferrer" target="_blank">{c.codeUrl}</a>
        </dd>
        <dt>Playable</dt>
        <dd>
          <a href={c.playableUrl} rel="noopener noreferrer nofollow" target="_blank">{c.playableUrl}</a>
        </dd>
        <dt>Description</dt>
        <dd>{c.description}</dd>
        {c.videoUrl && (
          <>
            <dt>Video</dt>
            <dd>
              <a href={c.videoUrl} rel="noopener noreferrer" target="_blank">{c.videoUrl}</a>
            </dd>
          </>
        )}
        <dt>Heard from</dt>
        <dd>{c.heardFrom}</dd>
        <dt>Submitted</dt>
        <dd>{fmt(app.createdAt)}</dd>
      </dl>
    );
  }
  const c = app.content as AidContent;
  return (
    <dl className="dl">
      <dt>Type</dt>
      <dd>financial aid</dd>
      <dt>Video</dt>
      <dd>
        <a href={c.videoUrl} rel="noopener noreferrer" target="_blank">{c.videoUrl}</a>
      </dd>
      {app.aidBasis && (
        <>
          <dt>Aid</dt>
          <dd data-testid="aid-basis">{AID_BASIS_LABEL[app.aidBasis]}</dd>
        </>
      )}
      {newcomers && app.aidBasis === "automatic" && (
        <>
          <dt>New to Hack Club</dt>
          <dd data-testid="aid-newcomers">{newcomers.length ? newcomers.join(", ") : "nobody recorded"}</dd>
        </>
      )}
      {c.aidReason && (
        <>
          <dt>Why aid</dt>
          <dd>{c.aidReason}</dd>
        </>
      )}
      <dt>Heard from</dt>
      <dd>{c.heardFrom}</dd>
      <dt>Acknowledged</dt>
      <dd>
        {[
          c.acknowledgements.newToHackClub && "new to hack club ✓",
          c.acknowledgements.onceOnly && "aid is once only ✓",
          "video covers team + startup ✓",
        ]
          .filter(Boolean)
          .join(" · ")}
      </dd>
      <dt>Submitted</dt>
      <dd>{fmt(app.createdAt)}</dd>
    </dl>
  );
}
