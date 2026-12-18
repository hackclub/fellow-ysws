"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { addHackatimeLinksAction, createProjectAction, updateProjectAction, type ProjectState } from "@/app/lite/actions";
import { Button, Field, TextArea } from "@/components/ui";
import { formatHours, MAX_PICKED_PROJECTS } from "@/lib/hackatime-shared";
import { setBoxDraft } from "./garage/draft";

type Choice = { name: string; totalSeconds: number };

/** Hackatime projects to tick: one, or several whose time is counted together. */
function HackatimeChoices({ choices, picked, onChange, room, error }: { choices: Choice[]; picked: string[]; onChange: (names: string[]) => void; /** How many more can be ticked. */ room: number; error?: string }) {
  return (
    <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }} aria-invalid={error ? true : undefined}>
      <legend className="field-label">Hackatime projects</legend>
      <div className="stack-sm project-list" role="group" aria-label="Hackatime projects" tabIndex={0}>
        {choices.map((p) => {
          const checked = picked.includes(p.name);
          const full = !checked && picked.length >= room;
          return (
            <label key={p.name} className="panel check" style={{ alignItems: "center", padding: "10px 12px", opacity: full ? 0.55 : undefined }}>
              <input
                type="checkbox"
                name="hackatimeProject"
                value={p.name}
                checked={checked}
                disabled={full}
                onChange={(e) => onChange(e.target.checked ? [...picked, p.name] : picked.filter((name) => name !== p.name))}
              />
              <span style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                <span>{p.name}</span>
                <span className="muted">{formatHours(p.totalSeconds)} so far</span>
              </span>
            </label>
          );
        })}
      </div>
      {error && (
        <p className="field-error" role="alert" data-testid="hackatime-project-error">
          {error}
        </p>
      )}
    </fieldset>
  );
}

/**
 * Creates a project (with the Hackatime projects it's built in) or edits an existing project's
 * name and description. More Hackatime projects can be linked later; none can be unlinked.
 */
export function ProjectForm(
  props:
    | { mode: "create"; hackatimeProjects: Choice[] }
    | { mode: "edit"; projectId: string; name: string; description: string; hackatimeProject: string; /** Where linking another Hackatime project starts. Left out when no more can be linked. */ linkHref?: string },
) {
  const create = props.mode === "create";
  const [state, action, pending] = useActionState<ProjectState, FormData>(create ? createProjectAction : updateProjectAction, null);
  // Controlled, so a refused submit keeps what was typed.
  const [name, setName] = useState(create ? "" : props.name);
  const [description, setDescription] = useState(create ? "" : props.description);
  const [picked, setPicked] = useState<string[]>([]);
  const errors = state?.errors ?? {};
  // Starting a project is done on a box: the room writes the name on it as it is typed. Decoration only; nothing is sent.
  const hackatimeProject = picked.join(", ");
  useEffect(() => {
    if (create) setBoxDraft({ mode: "start", name, hackatimeProject });
  }, [create, name, hackatimeProject]);
  useEffect(() => () => void (create && setBoxDraft(null)), [create]);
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
        <>
          <HackatimeChoices choices={props.hackatimeProjects} picked={picked} onChange={setPicked} room={MAX_PICKED_PROJECTS} error={errors.hackatimeProject} />
          <p className="field-hint">
            pick every hackatime project you&apos;re building this in: their time is counted together. only time you log from today on counts. you can link more later, but
            never unlink one.
          </p>
        </>
      ) : (
        <p className="small muted" data-testid="linked-hackatime">
          hackatime: {props.hackatimeProject}
          {props.linkHref && (
            <>
              {" · "}
              <Link href={props.linkHref} className="text-link">
                Link another hackatime project
              </Link>
            </>
          )}
        </p>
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

/** Links more Hackatime projects to a project that already exists. `choices` are the ones not linked to anything yet. */
export function LinkHackatimeForm({ projectId, choices, room }: { projectId: string; choices: Choice[]; /** How many more this project can take. */ room: number }) {
  const [state, action, pending] = useActionState<ProjectState, FormData>(addHackatimeLinksAction, null);
  const [picked, setPicked] = useState<string[]>([]);
  const errors = state?.errors ?? {};
  return (
    <form action={action} className="stack" noValidate data-testid="link-hackatime">
      <input type="hidden" name="projectId" value={projectId} />
      <HackatimeChoices choices={choices} picked={picked} onChange={setPicked} room={room} error={errors.hackatimeProject} />
      <p className="field-hint">time on a project you link counts from today on, together with the rest. a link can&apos;t be removed later.</p>
      {errors.form && (
        <p className="field-error" role="alert">
          {errors.form}
        </p>
      )}
      <div>
        <Button type="submit" disabled={pending || picked.length === 0}>
          {pending ? "Linking…" : picked.length > 1 ? `Link ${picked.length} hackatime projects` : "Link hackatime project"}
        </Button>
      </div>
    </form>
  );
}
