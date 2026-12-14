"use client";

import { startTransition, useActionState, useState } from "react";
import { saveLiteShipAction, type LiteShipState } from "@/app/lite/actions";
import { ScreenshotField, screenshotSelectionError } from "@/components/apply/ScreenshotField";
import { Button, Field, TextArea } from "@/components/ui";
import { formatCoins } from "@/lib/lite/coins";
import type { ShipFormView } from "@/lib/lite/ships";
import { formatHours } from "@/lib/hackatime-shared";

type Values = { codeUrl: string; playableUrl: string; description: string };

/** The owner's next ship. "Save draft" keeps it editable; "Submit" sends it for review and locks the days it covers. */
export function LiteShipForm({ projectId, form, hackatimeConnected }: { projectId: string; form: ShipFormView; hackatimeConnected: boolean }) {
  const [state, action, pending] = useActionState<LiteShipState, FormData>(saveLiteShipAction, null);
  const [v, setV] = useState<Values>({ codeUrl: form.content.codeUrl, playableUrl: form.content.playableUrl, description: form.content.description });
  const [screenshot, setScreenshot] = useState<File | null>(null);
  const [intent, setIntent] = useState<"save" | "submit">("save");
  const screenshotError = screenshotSelectionError(screenshot);
  const hasScreenshot = !!form.content.screenshotKey;
  const errors = state?.errors ?? {};
  const missing = (["codeUrl", "playableUrl", "description"] as const).filter((k) => v[k].trim() === "");
  const incomplete = missing.length > 0 || (!hasScreenshot && !screenshot) || !!screenshotError;
  const nothing = form.covers.seconds <= 0;
  const text = (key: keyof Values) => ({
    name: key,
    value: v[key],
    onChange: (e: { target: { value: string } }) => setV((prev) => ({ ...prev, [key]: e.target.value })),
    error: errors[key],
  });

  return (
    <div className="stack">
      {form.message && (
        <div className="notice stack-sm" role="status" data-testid="lite-ship-note">
          <strong>ship #{form.number} needs changes.</strong>
          <p style={{ whiteSpace: "pre-wrap", margin: 0 }}>{form.message}</p>
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (screenshotError) return;
          const data = new FormData(e.currentTarget);
          const submitter = (e.nativeEvent as SubmitEvent).submitter;
          const chosen = submitter instanceof HTMLButtonElement && submitter.value === "submit" ? "submit" : "save";
          setIntent(chosen);
          data.set("intent", chosen);
          startTransition(() => action(data));
        }}
        className="stack"
        noValidate
      >
        <input type="hidden" name="projectId" value={projectId} />
        <Field label="Code URL" placeholder="https://github.com/you/project" inputMode="url" {...text("codeUrl")} />
        <Field label="Playable URL" placeholder="https://… somewhere we can try it" inputMode="url" {...text("playableUrl")} />
        <ScreenshotField currentUrl={form.screenshotUrl} keeping={hasScreenshot} onChange={setScreenshot} error={screenshotError ?? errors.screenshot} />
        <TextArea label="Description" placeholder="what it is, and what changed since your last ship" {...text("description")} />

        <p className="small" data-testid="lite-ship-covers">
          {nothing
            ? "there are no complete days to pay yet. today's work goes into your next ship."
            : `this ship covers ${form.covers.days} day${form.covers.days === 1 ? "" : "s"} (${form.covers.from} to ${form.covers.to}): ${formatHours(form.covers.seconds)}, ${formatCoins(form.covers.coins)} coins if approved. today isn't included.`}
        </p>
        {form.inReview && (
          <p className="notice small" role="status">
            a ship of this project is still under review. save this one now and submit it once that&apos;s decided.
          </p>
        )}
        {!hackatimeConnected && !nothing && (
          <p className="notice small" role="status">
            connect hackatime before you submit: we re-read your days for every ship.
          </p>
        )}
        {errors.form && (
          <p className="field-error" role="alert">
            {errors.form}
          </p>
        )}
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <Button type="submit" name="intent" value="submit" disabled={pending || incomplete || nothing || form.inReview}>
            {pending && intent === "submit" ? "Submitting…" : `Submit ship #${form.number}`}
          </Button>
          <Button type="submit" name="intent" value="save" variant="quiet" disabled={pending || incomplete}>
            {pending && intent === "save" ? "Saving…" : "Save draft"}
          </Button>
        </div>
        <p className="small muted">once you submit, a ship is permanent: it can&apos;t be changed or deleted.</p>
      </form>
    </div>
  );
}
