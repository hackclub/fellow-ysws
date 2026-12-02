import type { ProjectsState } from "@/components/apply/ProjectPicker";
import { SHIP_APPLICANT_LABEL } from "@/lib/applications/shared";
import { formatHours } from "@/lib/hackatime-shared";
import type { PortalShips, ShipView } from "@/lib/prototypes/service";
import { screenshotUrl } from "@/lib/screenshots/store";
import { AddHoursForm } from "./AddHoursForm";
import { ShipForm, type SplitRow } from "./ShipForm";

const day = (d: Date) => d.toLocaleDateString("en-US", { dateStyle: "medium" });

/**
 * "Ship your prototype": the team's working ship (the founder writes it and splits the hours;
 * everyone adds their own hours) and the history of every ship, which is permanent.
 */
export function ShipSection({
  team,
  viewerId,
  projects,
}: {
  team: PortalShips;
  viewerId: string;
  projects: ProjectsState | null;
}) {
  const w = team.working;
  const mine = w?.contributions.find((c) => c.userId === viewerId) ?? null;
  const rows: SplitRow[] = team.members.map((m) => {
    const c = w?.contributions.find((x) => x.userId === m.userId);
    return {
      userId: m.userId,
      name: m.name,
      project: c?.project ?? null,
      availableSeconds: c?.availableSeconds ?? 0,
      putInSeconds: c?.putInSeconds ?? 0,
    };
  });
  return (
    <section
      className="stack"
      aria-labelledby="ship-heading"
      id="ship"
      data-testid="ship-section"
    >
      <h2 id="ship-heading">Ship your prototype</h2>
      <details open className="ship-rules" data-testid="ship-rules">
        <summary className="caps small">How shipping works</summary>
        <ul className="bullets small">
          <li>
            reship your prototype every week, or as often as you like. each ship
            is reviewed on its own.
          </li>
          <li>
            every ship needs at least {formatHours(team.minimumSeconds)} of new
            hackatime time from the team
            {team.teamSize === 1
              ? "."
              : `: 10h for each of the ${team.teamSize} people on it.`}
          </li>
          <li>
            everyone adds their own hours.{" "}
            {team.role === "founder"
              ? "you write"
              : `${team.founderName} writes`}{" "}
            the ship and {team.role === "founder" ? "choose" : "chooses"} how
            many of each person&apos;s hours go in.
          </li>
          <li>
            ships are permanent: once submitted, they can&apos;t be changed or
            deleted.
          </li>
        </ul>
      </details>

      {team.exited ? (
        <p className="notice" role="status" data-testid="ship-exited">
          your team left the program, so it can&apos;t ship anymore. your ships
          are below.
        </p>
      ) : (
        <div className="stack" data-testid="ship-working">
          <h3 style={{ margin: 0 }}>Ship #{team.nextNumber}</h3>
          {projects && (
            <AddHoursForm
              projects={projects}
              mine={mine}
              isFounder={team.role === "founder"}
            />
          )}
          {team.role === "founder" ? (
            <ShipForm
              key={w?.savedAt.toISOString() ?? "new"}
              number={team.nextNumber}
              content={
                w?.content ?? { codeUrl: "", playableUrl: "", description: "" }
              }
              screenshotUrl={screenshotUrl(w?.content.screenshotKey)}
              rows={rows}
              minimumSeconds={team.minimumSeconds}
              teamSize={team.teamSize}
              inReview={team.inReview && w?.status !== "needs_changes"}
              message={w?.status === "needs_changes" ? w.message : null}
            />
          ) : (
            w?.status === "needs_changes" &&
            w.message && (
              <div
                className="notice stack-sm"
                role="status"
                data-testid="ship-changes-note"
              >
                <strong>ship #{w.number} needs changes.</strong>
                <p style={{ whiteSpace: "pre-wrap", margin: 0 }}>{w.message}</p>
              </div>
            )
          )}
        </div>
      )}

      <div className="stack-sm">
        <h3 style={{ margin: 0 }}>Your ships</h3>
        {team.history.length === 0 ? (
          <p className="small muted">no ships yet.</p>
        ) : (
          <ul className="team-list" data-testid="ship-history">
            {team.history.map((s) => (
              <ShipCard key={s.id} ship={s} />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function ShipCard({ ship: s }: { ship: ShipView }) {
  const shot = screenshotUrl(s.content.screenshotKey);
  return (
    <li className="panel stack-sm" data-testid="ship-card">
      <div className="panel-row" style={{ padding: 0, border: 0 }}>
        <strong>Ship #{s.number}</strong>
        <span>
          <span className="small muted">
            {s.submittedAt ? day(s.submittedAt) : ""}
          </span>{" "}
          <span
            className="status"
            data-status={`ship-${s.status}`}
            data-testid="ship-status"
          >
            {SHIP_APPLICANT_LABEL[s.status]}
          </span>
        </span>
      </div>
      {s.message && (
        <p
          className="small"
          style={{ whiteSpace: "pre-wrap", margin: 0 }}
          data-testid="ship-message"
        >
          {s.status === "rejected"
            ? "why it was rejected: "
            : "what to change: "}
          {s.message}
        </p>
      )}
      <p className="small" style={{ margin: 0 }}>
        {formatHours(s.totalSeconds)} ·{" "}
        {s.contributions
          .filter((c) => c.putInSeconds > 0)
          .map((c) => `${c.name} ${formatHours(c.putInSeconds)}`)
          .join(", ") || "no hours"}
      </p>
      <p className="small" style={{ margin: 0 }}>
        <a
          href={s.content.codeUrl}
          className="text-link"
          target="_blank"
          rel="noopener noreferrer"
        >
          code
        </a>{" "}
        ·{" "}
        <a
          href={s.content.playableUrl}
          className="text-link"
          target="_blank"
          rel="noopener noreferrer"
        >
          try it
        </a>
      </p>
      {shot && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={shot}
          alt={`Ship #${s.number} screenshot`}
          width={200}
          loading="lazy"
          style={{ height: "auto", maxWidth: "100%" }}
        />
      )}
    </li>
  );
}
