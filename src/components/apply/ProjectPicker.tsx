"use client";

import {
  coversFee,
  feeSeconds,
  formatHours,
  type HackatimeProject,
} from "@/lib/hackatime-shared";

export type ProjectsState =
  | { status: "not_connected"; denied?: boolean; failed?: boolean }
  | { status: "error"; message: string; reconnect: boolean }
  | { status: "ok"; projects: HackatimeProject[] };

export function ProjectPicker({
  state,
  value,
  onChange,
  error,
  teamSize = 1,
  returnTo = "/apply",
  purpose = "fee",
}: {
  state: ProjectsState;
  value: string;
  onChange: (name: string) => void;
  error?: string;
  /** People on the team, founder included. The fee is 2 hours each. */
  teamSize?: number;
  /** Where the Hackatime connect flow comes back to. */
  returnTo?: "/apply" | "/submissions";
  /** "prototype": any project with time logged counts, with no fee to cover. */
  purpose?: "fee" | "prototype";
}) {
  const prototype = purpose === "prototype";
  const connectHref =
    returnTo === "/apply"
      ? "/auth/hackatime/start"
      : `/auth/hackatime/start?next=${encodeURIComponent(returnTo)}`;
  const feeHours = feeSeconds(teamSize) / 3600;
  const shortNote = `needs ${feeHours}h for a team of ${teamSize}`;
  if (state.status === "not_connected") {
    return (
      <div className="stack-sm">
        {state.denied && (
          <p className="notice" role="status">
            hackatime wasn&apos;t connected. the project path needs it so we can
            check your hours.
          </p>
        )}
        {state.failed && (
          <p className="notice" role="status">
            something went wrong connecting hackatime. try again.
          </p>
        )}
        <p className="small">
          {prototype
            ? "connect hackatime so we can list your projects and check your hours."
            : `connect hackatime so we can list projects with at least 2 hours logged${returnTo === "/apply" ? " (2 hours per person on your team)" : ""}.`}
        </p>
        <div>
          <a className="button" href={connectHref}>
            Connect Hackatime
          </a>
        </div>
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div className="stack-sm" role="alert">
        <p className="notice">{state.message.toLowerCase()}.</p>
        <p>
          {state.reconnect ? (
            <a className="text-link" href={connectHref}>
              Reconnect Hackatime
            </a>
          ) : (
            <a className="text-link" href={returnTo}>
              Try again
            </a>
          )}
        </p>
      </div>
    );
  }

  if (state.projects.length === 0 && prototype) {
    return (
      <p className="notice" role="status">
        none of your hackatime projects have time logged yet. log some time on
        your prototype, then come back.
      </p>
    );
  }

  if (state.projects.length === 0) {
    return (
      <p className="notice" role="status">
        none of your hackatime projects have 2 hours logged yet. keep building,
        or if you&apos;re brand new to hack club, check &ldquo;request financial
        aid&rdquo; above to apply without a project.
      </p>
    );
  }

  const noneCover =
    !prototype && !state.projects.some((p) => coversFee(p, teamSize));

  return (
    <fieldset
      className="stack-sm"
      style={{ border: 0, padding: 0, margin: 0 }}
      aria-describedby={error ? "project-error" : undefined}
    >
      <legend className="field-label" style={{ marginBottom: 6 }}>
        Hackatime project
      </legend>
      {noneCover && (
        <p className="notice" role="status">
          none of your projects cover {feeHours}h yet. keep building, or remove
          a partner.
        </p>
      )}
      <div
        className="stack-sm project-list"
        role="group"
        aria-label="Hackatime projects"
        tabIndex={0}
      >
        {state.projects.map((p, i) => {
          const short = !prototype && !coversFee(p, teamSize);
          const noteId = `project-short-${i}`;
          return (
            <label
              key={p.name}
              className="panel check"
              style={{
                alignItems: "center",
                padding: "10px 12px",
                opacity: short ? 0.55 : undefined,
              }}
            >
              <input
                type="radio"
                name="hackatimeProject"
                value={p.name}
                checked={!short && value === p.name}
                disabled={short}
                aria-describedby={short ? noteId : undefined}
                onChange={() => onChange(p.name)}
              />
              <span
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: 12,
                }}
              >
                <span
                  style={{ display: "flex", flexDirection: "column", gap: 2 }}
                >
                  <span>{p.name}</span>
                  {short && (
                    <span className="small muted" id={noteId}>
                      {shortNote}
                    </span>
                  )}
                </span>
                <span className="muted">
                  {formatHours(p.totalSeconds)} logged
                </span>
              </span>
            </label>
          );
        })}
      </div>
      {error && (
        <p className="field-error" id="project-error" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}
