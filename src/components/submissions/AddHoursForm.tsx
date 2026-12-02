"use client";

import { useActionState, useState } from "react";
import { addMyHoursAction, type ShipState } from "@/app/submissions/ship-actions";
import { ProjectPicker, type ProjectsState } from "@/components/apply/ProjectPicker";
import { Button } from "@/components/ui";
import { formatHours } from "@/lib/hackatime-shared";

export type MyHours = { project: string; availableSeconds: number; putInSeconds: number; readAt: Date } | null;

/** Any member adds (or refreshes) their own Hackatime hours on the team's ship. */
export function AddHoursForm({ projects, mine, isFounder }: { projects: ProjectsState; mine: MyHours; isFounder: boolean }) {
  const [state, action, pending] = useActionState<ShipState, FormData>(addMyHoursAction, null);
  const [project, setProject] = useState(mine?.project ?? "");
  return (
    <form action={action} className="panel stack-sm" data-testid="add-hours">
      <span className="field-label">Your hours</span>
      {mine ? (
        <p className="small" data-testid="my-hours" style={{ margin: 0 }}>
          {mine.project}: {formatHours(mine.availableSeconds)} available, {formatHours(mine.putInSeconds)} in this ship
          {isFounder ? "" : " (your founder decides how much goes in)"}.
        </p>
      ) : (
        <p className="small muted" style={{ margin: 0 }}>
          pick the hackatime project you worked on. hours already counted before (when you applied or in an approved ship) don&apos;t count again.
        </p>
      )}
      <ProjectPicker
        state={projects}
        value={project}
        onChange={setProject}
        error={state?.errors.hackatimeProject ?? state?.errors.form}
        returnTo="/submissions"
        purpose="prototype"
      />
      <div>
        <Button type="submit" variant="quiet" disabled={!project || pending}>
          {pending ? "Checking hackatime…" : mine ? "Refresh my hours" : "Add my hours"}
        </Button>
      </div>
    </form>
  );
}
