"use client";

import { useActionState, useState } from "react";
import { createProjectAction, updateProjectAction, type ProjectState } from "@/app/lite/actions";
import { Button, Field, TextArea } from "@/components/ui";
import { formatHours } from "@/lib/hackatime-shared";

type Choice = { name: string; totalSeconds: number };

/**
 * Creates a project (with the Hackatime project it's built in, which can't be changed later) or
 * edits an existing project's name and description.
 */
export function ProjectForm(
  props:
    | { mode: "create"; hackatimeProjects: Choice[] }
    | { mode: "edit"; projectId: string; name: string; description: string; hackatimeProject: string },
) {
  const create = props.mode === "create";
  const [state, action, pending] = useActionState<ProjectState, FormData>(create ? createProjectAction : updateProjectAction, null);
  // Controlled, so a refused submit keeps what was typed.
  const [name, setName] = useState(create ? "" : props.name);
  const [description, setDescription] = useState(create ? "" : props.description);
  const [hackatimeProject, setHackatimeProject] = useState("");
  const errors = state?.errors ?? {};
  return (
    <form action={action} className="stack" noValidate>
      {!create && <input type="hidden" name="projectId" value={props.projectId} />}
      <Field label="Project name" name="name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} error={errors.name} />
      <TextArea
        label="What are you building?"
        name="description"
        maxLength={2000}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        hint="who it's for and what it does. this shows on your public page once a ship is approved."
        error={errors.description}
      />
      {create ? (
        <div className="field">
          <label className="field-label" htmlFor="hackatimeProject">
            Hackatime project
          </label>
          <select id="hackatimeProject" name="hackatimeProject" className="select" value={hackatimeProject} onChange={(e) => setHackatimeProject(e.target.value)} aria-invalid={errors.hackatimeProject ? true : undefined}>
            <option value="" disabled>
              pick the one you&apos;re building this in
            </option>
            {props.hackatimeProjects.map((p) => (
              <option key={p.name} value={p.name}>
                {p.name} ({formatHours(p.totalSeconds)} so far)
              </option>
            ))}
          </select>
          <p className="field-hint">only time you log from today on counts. this can&apos;t be changed later.</p>
          {errors.hackatimeProject && (
            <p className="field-error" role="alert" data-testid="hackatime-project-error">
              {errors.hackatimeProject}
            </p>
          )}
        </div>
      ) : (
        <p className="small muted">hackatime project: {props.hackatimeProject}</p>
      )}
      {errors.form && (
        <p className="field-error" role="alert">
          {errors.form}
        </p>
      )}
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : create ? "Create project" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}
