"use client";

import { useActionState, useState } from "react";
import { addMyHoursAction, type ShipState } from "@/app/submissions/ship-actions";
import { ProjectPicker, type ProjectsState } from "@/components/apply/ProjectPicker";
import { Button } from "@/components/ui";
import { formatHours } from "@/lib/hackatime-shared";

export type MyHours = {
  /** The Hackatime project, or all of them in a sentence when several were put in. */
  project: string;
  projects: { name: string; availableSeconds: number }[];
  availableSeconds: number;
  putInSeconds: number;
  readAt: Date;
} | null;

/** Any member adds (or refreshes) their own Hackatime hours on the team's ship, from one project or several added together. */
export function AddHoursForm({ projects, mine, isFounder }: { projects: ProjectsState; mine: MyHours; isFounder: boolean }) {
  const [state, action, pending] = useActionState<ShipState, FormData>(addMyHoursAction, null);
  const [picked, setPicked] = useState<string[]>(mine?.projects.map((p) => p.name) ?? []);
  const listed = projects.status === "ok" ? projects.projects : [];
  const chosen = picked.filter((name) => listed.some((p) => p.name === name));
  return (
    <form action={action} className="panel stack-sm" data-testid="add-hours">
      <span className="field-label">Your hours</span>
      {mine ? (
        <p className="small" data-testid="my-hours" style={{ margin: 0 }}>
          {mine.project}: {formatHours(mine.availableSeconds)} available, {formatHours(mine.putInSeconds)} in this ship
          {isFounder ? "" : " (your founder decides how much goes in)"}.
          {mine.projects.length > 1 && (
            <span className="muted" data-testid="my-hours-breakdown">
              {" "}
              {mine.projects.map((p) => `${p.name} ${formatHours(p.availableSeconds)}`).join(" + ")}.
            </span>
          )}
        </p>
      ) : (
        <p className="small muted" style={{ margin: 0 }}>
          pick the hackatime projects you worked on: one, or several added together. hours already counted before (when you applied or in an approved ship) don&apos;t count again.
        </p>
      )}
      <ProjectPicker
        state={projects}
        value={chosen}
        onChange={setPicked}
        error={state?.errors.hackatimeProject ?? state?.errors.form}
        returnTo="/submissions"
        purpose="prototype"
      />
      <div>
        <Button type="submit" variant="quiet" disabled={!chosen.length || pending}>
          {pending ? "Checking hackatime…" : mine ? "Refresh my hours" : "Add my hours"}
        </Button>
      </div>
    </form>
  );
}
