"use client";

import { HackatimeNotice } from "@/components/HackatimeNotice";
import {
  feeSeconds,
  formatHours,
  MAX_PICKED_PROJECTS,
  pickedSeconds,
  type HackatimeProject,
} from "@/lib/hackatime-shared";

export type ProjectsState =
  | { status: "not_connected"; denied?: boolean; failed?: boolean }
  | { status: "error"; message: string; reconnect: boolean }
  | { status: "ok"; projects: HackatimeProject[] };

/** One or more of the person's Hackatime projects. The time on the ones picked is added together. */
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
  /** The picked project names, in the order they were picked. */
  value: string[];
  onChange: (names: string[]) => void;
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
  const fee = feeSeconds(teamSize);
  const feeHours = fee / 3600;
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
        <HackatimeNotice />
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div className="stack-sm" role="alert">
        <p className="notice">{state.message.toLowerCase()}.</p>
        <p>
          {state.reconnect ? (
            <>
              <a className="text-link" href={connectHref}>
                Reconnect Hackatime
              </a>
              <HackatimeNotice />
            </>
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

  // Only what is still listed counts: a project that has gone from Hackatime is dropped.
  const picked = value.filter((name) => state.projects.some((p) => p.name === name));
  const total = pickedSeconds(state.projects, picked);
  const everything = state.projects.reduce((sum, p) => sum + p.totalSeconds, 0);
  const cantCover = !prototype && everything < fee;
  const full = picked.length >= MAX_PICKED_PROJECTS;
  const short = !prototype && picked.length > 0 && total < fee;

  return (
    <fieldset
      className="stack-sm"
      style={{ border: 0, padding: 0, margin: 0 }}
      aria-describedby={error ? "project-hint project-error" : "project-hint"}
    >
      <legend className="field-label" style={{ marginBottom: 6 }}>
        Hackatime projects
      </legend>
      <p className="small muted" id="project-hint" style={{ margin: 0 }}>
        pick one, or several if your work is spread across them. their time is
        added together.
      </p>
      {cantCover && (
        <p className="notice" role="status">
          all your projects together have {formatHours(everything)}, not the{" "}
          {feeHours}h you need yet. keep building, or remove a partner.
        </p>
      )}
      <div
        className="stack-sm project-list"
        role="group"
        aria-label="Hackatime projects"
        tabIndex={0}
      >
        {state.projects.map((p) => {
          const checked = picked.includes(p.name);
          return (
            <label
              key={p.name}
              className="panel check"
              style={{
                alignItems: "center",
                padding: "10px 12px",
                opacity: full && !checked ? 0.55 : undefined,
              }}
            >
              <input
                type="checkbox"
                name="hackatimeProject"
                value={p.name}
                checked={checked}
                disabled={full && !checked}
                onChange={(e) =>
                  onChange(
                    e.target.checked
                      ? [...picked, p.name]
                      : picked.filter((name) => name !== p.name),
                  )
                }
              />
              <span
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: 12,
                }}
              >
                <span>{p.name}</span>
                <span className="muted">
                  {formatHours(p.totalSeconds)} logged
                </span>
              </span>
            </label>
          );
        })}
      </div>
      {picked.length > 0 && (
        <p
          className={short ? "small field-error" : "small"}
          style={{ margin: 0 }}
          data-testid="project-total"
        >
          {picked.length === 1 ? "1 project" : `${picked.length} projects`}{" "}
          picked: {formatHours(total)}
          {prototype
            ? " logged."
            : ` of the ${feeHours}h ${teamSize > 1 ? `a team of ${teamSize} needs` : "you need"}.`}
        </p>
      )}
      {error && (
        <p className="field-error" id="project-error" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}
