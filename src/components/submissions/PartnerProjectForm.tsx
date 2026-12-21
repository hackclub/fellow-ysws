"use client";

import { startTransition, useActionState, useState } from "react";
import { savePartnerProjectAction, type PartnerProjectState } from "@/app/submissions/project-actions";
import { ScreenshotField, screenshotSelectionError } from "@/components/apply/ScreenshotField";
import { ProjectPicker, type ProjectsState } from "@/components/apply/ProjectPicker";
import { Button, Field, TextArea } from "@/components/ui";
import { hackatimeProjectNames, type PartnerProjectContent } from "@/lib/applications/shared";
import { feeSeconds, formatHours, listProjectNames, pickedSeconds } from "@/lib/hackatime-shared";
import { SCREENSHOT_CONFIRM_MISSING } from "@/lib/screenshots/upload";

/** What's typed. The Hackatime projects ticked are kept as a list beside it. */
type Values = Omit<PartnerProjectContent, "screenshotKey" | "hackatimeProject" | "hackatimeProjects">;

const EMPTY: Values = { codeUrl: "", playableUrl: "", description: "", heardFrom: "" };

const MISSING: [keyof Values, string][] = [
  ["codeUrl", "a code url"],
  ["playableUrl", "a playable url"],
  ["description", "a description"],
  ["heardFrom", "how you heard about us"],
];

/**
 * A partner's own shipped project for "everyone pays for themselves": the project fields without
 * a video. Saving re-reads their hours from Hackatime.
 */
export function PartnerProjectForm({
  founderName,
  projects,
  saved,
  screenshotUrl,
}: {
  founderName: string;
  projects: ProjectsState;
  screenshotUrl?: string | null;
  saved: { content: PartnerProjectContent; seconds: number } | null;
}) {
  const [state, action, pending] = useActionState<PartnerProjectState, FormData>(savePartnerProjectAction, null);
  const [v, setV] = useState<Values>(
    saved ? { codeUrl: saved.content.codeUrl, playableUrl: saved.content.playableUrl, description: saved.content.description, heardFrom: saved.content.heardFrom } : EMPTY,
  );
  const [picked, setPicked] = useState<string[]>(saved ? hackatimeProjectNames(saved.content) : []);
  const listed = projects.status === "ok" ? projects.projects : [];
  // Without the list (Hackatime not connected) what's saved still stands, and saving asks to reconnect.
  const chosen = projects.status === "ok" ? picked.filter((name) => listed.some((p) => p.name === name)) : picked;
  const shortBy = projects.status === "ok" && chosen.length ? feeSeconds(1) - pickedSeconds(listed, chosen) : 0;
  const [screenshot, setScreenshot] = useState<File | null>(null);
  const screenshotError = screenshotSelectionError(screenshot);
  const hasScreenshot = !!saved?.content.screenshotKey;
  // Ticked again on every save, even when the screenshot from last time is kept.
  const [confirmed, setConfirmed] = useState(false);
  const errors = state?.errors ?? {};
  const missing = [
    ...(chosen.length ? [] : ["a hackatime project"]),
    ...(shortBy > 0 ? [`${formatHours(shortBy)} more on your hackatime projects`] : []),
    ...MISSING.filter(([k]) => v[k].trim() === "").map(([, label]) => label),
  ];
  if (!hasScreenshot && !screenshot) missing.push("a screenshot of your project");
  if (!confirmed) missing.push(SCREENSHOT_CONFIRM_MISSING);
  const text = (key: keyof Values) => ({
    name: key,
    value: v[key],
    onChange: (e: { target: { value: string } }) => setV((prev) => ({ ...prev, [key]: e.target.value })),
    error: errors[key],
  });

  return (
    <section className="stack" aria-labelledby="partner-project-heading">
      <h2 id="partner-project-heading">Your project.</h2>
      <ul className="bullets small">
        <li>{founderName} chose &ldquo;everyone pays for themselves&rdquo;, so you pay your own 2 hours™.</li>
        <li>pick a project you&apos;ve shipped, with at least 2 hours on your own hackatime. it doesn&apos;t have to be the startup.</li>
        <li>if it&apos;s spread over several hackatime projects, pick them all: their time is added together.</li>
        <li>no video needed. {founderName} handles that.</li>
      </ul>
      {saved && (
        <p className="notice" role="status" data-testid="partner-project-saved">
          saved: {listProjectNames(hackatimeProjectNames(saved.content))} ({formatHours(saved.seconds)} logged).{" "}
          {hasScreenshot ? "you're ready. saving again rechecks your hours." : "re-save your project with a screenshot."}
        </p>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (screenshotError) return;
          const data = new FormData(e.currentTarget);
          startTransition(() => action(data));
        }}
        className="stack"
        noValidate
      >
        <ProjectPicker
          state={projects}
          value={chosen}
          onChange={setPicked}
          error={errors.hackatimeProject}
          returnTo="/submissions"
        />
        <Field label="Code URL" placeholder="https://github.com/you/project" inputMode="url" {...text("codeUrl")} />
        <Field
          label="Playable URL"
          placeholder="https://… somewhere we can try it"
          inputMode="url"
          hint="a live site, a demo, a download page — anything we can actually use."
          {...text("playableUrl")}
        />
        <ScreenshotField
          currentUrl={screenshotUrl}
          keeping={hasScreenshot}
          onChange={setScreenshot}
          error={screenshotError ?? errors.screenshot}
          confirmed={confirmed}
          onConfirm={setConfirmed}
          confirmError={errors.ackScreenshot}
        />
        <TextArea label="Description" placeholder="what it is, who it's for, what you're proud of" {...text("description")} />
        <Field label="How'd you hear about us?" placeholder="slack, a friend, a poster…" {...text("heardFrom")} />
        {errors.form && (
          <p className="field-error" role="alert">
            {errors.form}
          </p>
        )}
        <div>
          <Button type="submit" disabled={missing.length > 0 || !!screenshotError || pending}>
            {pending ? "Saving…" : saved ? "Update my project" : "Save my project"}
          </Button>
        </div>
        {missing.length > 0 && (
          <p className="small muted" data-testid="partner-still-missing">
            still missing: {missing.join(", ")}.
          </p>
        )}
      </form>
    </section>
  );
}
