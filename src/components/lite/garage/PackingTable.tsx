"use client";

import { startTransition, useActionState, useEffect, useMemo, useState } from "react";
import { saveLiteShipAction, type LiteShipState } from "@/app/lite/actions";
import { ScreenshotField, screenshotSelectionError } from "@/components/apply/ScreenshotField";
import { Button, Field, TextArea } from "@/components/ui";
import { formatHours } from "@/lib/hackatime-shared";
import { formatCoins } from "@/lib/lite/coins";
import type { LiteShipErrors, ShipFormView } from "@/lib/lite/ships";
import { SCREENSHOT_CONFIRM_ERROR, SCREENSHOT_CONFIRM_MISSING } from "@/lib/screenshots/upload";
import { setBoxDraft } from "./draft";

// The packing table: the owner's next ship, packed in four stages instead of one stacked form.
// Underneath it is still one form posted to the same action with the same fields, so what a ship
// is and how it is checked haven't changed. See openspec/changes/lite-hq-garage/design.md decision 9.

type Values = { codeUrl: string; playableUrl: string; description: string };
type FieldKey = keyof Values | "screenshot" | "ackScreenshot";

export const STAGES = [
  { id: "links", title: "The links", fields: ["codeUrl", "playableUrl"] },
  { id: "photo", title: "The photo", fields: ["screenshot", "ackScreenshot"] },
  { id: "label", title: "The label", fields: ["description"] },
  { id: "seal", title: "Seal and send", fields: [] },
] as const satisfies readonly { id: string; title: string; fields: readonly FieldKey[] }[];
const SEAL = STAGES.length - 1;

const MISSING: Record<FieldKey, string> = {
  codeUrl: "add the link to your code",
  playableUrl: "add a link where we can try it",
  screenshot: "add a screenshot of your project",
  ackScreenshot: SCREENSHOT_CONFIRM_ERROR,
  description: "say what it is and what changed",
};

/** The first stage holding a field the server refused, or the seal for anything else. */
const stageOf = (errors: LiteShipErrors) => {
  const n = STAGES.findIndex((s) => (s.fields as readonly string[]).some((f) => errors[f as FieldKey]));
  return n === -1 ? SEAL : n;
};

export function PackingTable({ projectId, projectName = "", form, hackatimeConnected }: { projectId: string; /** Written on the box in the room. */ projectName?: string; form: ShipFormView; hackatimeConnected: boolean }) {
  const [state, action, pending] = useActionState<LiteShipState, FormData>(saveLiteShipAction, null);
  const [v, setV] = useState<Values>({ codeUrl: form.content.codeUrl, playableUrl: form.content.playableUrl, description: form.content.description });
  const [screenshot, setScreenshot] = useState<File | null>(null);
  // Needed to send, not to keep a draft, so it never holds up a stage. Ticked again for every ship.
  const [confirmed, setConfirmed] = useState(false);
  const [stage, setStage] = useState(0);
  /** Stages the owner has tried to leave: their empty fields now say so. */
  const [tried, setTried] = useState<number[]>([]);
  const [intent, setIntent] = useState<"save" | "submit">("save");

  // A refused save goes back to the stage at fault, with everything else as it was.
  const [answered, setAnswered] = useState(state);
  if (state !== answered) {
    setAnswered(state);
    if (state?.errors) setStage(stageOf(state.errors));
  }

  // Packing is done on the box in the room: each stage puts something on it, and going back takes it off again.
  // What a previous ship left (its photo and description) is on the box from the start. Decoration only; nothing is sent.
  const chosen = useMemo(() => (screenshot && !screenshotSelectionError(screenshot) && typeof URL.createObjectURL === "function" ? URL.createObjectURL(screenshot) : null), [screenshot]);
  useEffect(() => () => void (chosen && URL.revokeObjectURL(chosen)), [chosen]);
  useEffect(() => {
    setBoxDraft({
      mode: "pack",
      name: projectName,
      codeUrl: v.codeUrl.trim(),
      playableUrl: v.playableUrl.trim(),
      photoUrl: stage >= 1 ? (chosen ?? form.screenshotUrl) : form.screenshotUrl,
      description: stage >= 2 ? v.description : form.content.description,
      sealed: stage === SEAL,
    });
  }, [projectName, v, stage, chosen, form.screenshotUrl, form.content.description]);
  useEffect(() => () => setBoxDraft(null), []);

  const server = state?.errors ?? {};
  const hasScreenshot = !!form.content.screenshotKey;
  const local: Partial<Record<FieldKey, string>> = {
    codeUrl: v.codeUrl.trim() ? undefined : MISSING.codeUrl,
    playableUrl: v.playableUrl.trim() ? undefined : MISSING.playableUrl,
    description: v.description.trim() ? undefined : MISSING.description,
    screenshot: screenshotSelectionError(screenshot) ?? (hasScreenshot || screenshot ? undefined : MISSING.screenshot),
  };
  const blocked = (n: number) => STAGES[n].fields.some((f) => local[f]);
  const incomplete = STAGES.some((_, n) => blocked(n));
  // What the browser can see is wrong shows once the owner has tried to move on; what the server refused shows until it is retyped.
  const error = (key: FieldKey, at: number) => (tried.includes(at) ? local[key] : undefined) ?? server[key];
  const text = (key: keyof Values, at: number) => ({
    name: key,
    value: v[key],
    onChange: (e: { target: { value: string } }) => setV((prev) => ({ ...prev, [key]: e.target.value })),
    error: error(key, at),
  });

  const nothing = form.covers.seconds <= 0;
  const cantSend = nothing || form.inReview || !hackatimeConnected;
  const next = () => {
    if (blocked(stage)) return setTried((t) => (t.includes(stage) ? t : [...t, stage]));
    setStage(stage + 1);
  };

  return (
    <div className="stack pack" data-testid="packing-table">
      {form.message && (
        <div className="notice stack-sm" role="status" data-testid="lite-ship-note">
          <strong>ship #{form.number} needs changes.</strong>
          <p style={{ whiteSpace: "pre-wrap", margin: 0 }}>{form.message}</p>
        </div>
      )}
      <ol className="pack-steps" aria-label="Stages">
        {STAGES.map((s, n) => (
          <li key={s.id} className={n === stage ? "current" : n < stage ? "done" : undefined} aria-current={n === stage ? "step" : undefined}>
            {s.title}
          </li>
        ))}
      </ol>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          // Enter in a field, or Next: on to the following stage. Only the seal sends anything.
          if (stage < SEAL) return next();
          if (incomplete) return;
          const data = new FormData(e.currentTarget);
          const submitter = (e.nativeEvent as SubmitEvent).submitter;
          const chosen = submitter instanceof HTMLButtonElement && submitter.value === "submit" && !cantSend ? "submit" : "save";
          setIntent(chosen);
          data.set("intent", chosen);
          startTransition(() => action(data));
        }}
        className="stack"
        noValidate
      >
        <input type="hidden" name="projectId" value={projectId} />
        <p className="caps small muted" data-testid="pack-stage">
          {stage + 1} of {STAGES.length} · ship #{form.number}
        </p>

        <fieldset className="pack-stage stack" hidden={stage !== 0}>
          <legend>{STAGES[0].title}</legend>
          <p className="small muted">{form.status === "new" && form.number > 1 ? "the same as your last ship unless you change them." : "where your code lives, and where we can try what you built."}</p>
          <Field label="Code URL" placeholder="https://github.com/you/project" inputMode="url" {...text("codeUrl", 0)} />
          <Field label="Playable URL" placeholder="https://… somewhere we can try it" inputMode="url" {...text("playableUrl", 0)} />
        </fieldset>

        <fieldset className="pack-stage stack" hidden={stage !== 1}>
          <legend>{STAGES[1].title}</legend>
          <p className="small muted">one picture of the project as it is now.</p>
          <ScreenshotField
            currentUrl={form.screenshotUrl}
            keeping={hasScreenshot}
            onChange={setScreenshot}
            error={error("screenshot", 1)}
            confirmed={confirmed}
            onConfirm={setConfirmed}
            confirmError={confirmed ? undefined : server.ackScreenshot}
          />
        </fieldset>

        <fieldset className="pack-stage stack" hidden={stage !== 2}>
          <legend>{STAGES[2].title}</legend>
          <TextArea label="Description" placeholder="what it is, and what changed since your last ship" maxLength={2000} {...text("description", 2)} />
        </fieldset>

        <fieldset className="pack-stage stack" hidden={stage !== SEAL}>
          <legend>{STAGES[SEAL].title}</legend>
          <dl className="pack-contents">
            <dt>Code</dt>
            <dd>{v.codeUrl || "—"}</dd>
            <dt>Playable</dt>
            <dd>{v.playableUrl || "—"}</dd>
            <dt>Photo</dt>
            <dd>{screenshot ? screenshot.name : hasScreenshot ? "the one from last time" : "—"}</dd>
            <dt>Label</dt>
            <dd style={{ whiteSpace: "pre-wrap" }}>{v.description || "—"}</dd>
          </dl>
          <p className="small" data-testid="lite-ship-covers">
            {nothing
              ? "there are no complete days to pay yet. today's work goes into your next ship."
              : `this ship covers ${form.covers.days} day${form.covers.days === 1 ? "" : "s"} (${form.covers.from} to ${form.covers.to}): ${formatHours(form.covers.seconds)}, ${formatCoins(form.covers.coins)} alt coins if approved. today isn't included.`}
          </p>
          {form.inReview && (
            <p className="notice small" role="status">
              another ship of this project is still with the reviewer. keep this one as a draft and send it once that&apos;s decided.
            </p>
          )}
          {!hackatimeConnected && !nothing && (
            <p className="notice small" role="status">
              connect hackatime at the fuse box before you send: we re-read your days for every ship.
            </p>
          )}
          {!cantSend && !confirmed && (
            <p className="notice small" role="status" data-testid="pack-needs-confirm">
              to send it, go back to the photo and tick {SCREENSHOT_CONFIRM_MISSING}. a draft keeps without it.
            </p>
          )}
          {server.form && (
            <p className="field-error" role="alert">
              {server.form}
            </p>
          )}
          {!cantSend && <p className="small muted">once you send it, a ship is permanent: it can&apos;t be changed or deleted.</p>}
        </fieldset>

        <div className="pack-actions">
          {stage > 0 && (
            <Button type="button" variant="quiet" onClick={() => setStage(stage - 1)} disabled={pending}>
              Back
            </Button>
          )}
          {stage < SEAL ? (
            <Button type="submit">Next</Button>
          ) : (
            <>
              {!cantSend && (
                <Button type="submit" name="intent" value="submit" disabled={pending || incomplete || !confirmed}>
                  {pending && intent === "submit" ? "Sending…" : `Send ship #${form.number}`}
                </Button>
              )}
              <Button type="submit" name="intent" value="save" variant={cantSend ? "primary" : "quiet"} disabled={pending || incomplete}>
                {pending && intent === "save" ? "Saving…" : "Keep as a draft"}
              </Button>
            </>
          )}
        </div>
      </form>
    </div>
  );
}
