"use client";

import { startTransition, useActionState, useState } from "react";
import { saveShipAction, type ShipState } from "@/app/submissions/ship-actions";
import { ScreenshotField, screenshotSelectionError } from "@/components/apply/ScreenshotField";
import { Button, Field, TextArea } from "@/components/ui";
import type { ShipContent } from "@/lib/applications/shared";
import { formatHours } from "@/lib/hackatime-shared";
import { SCREENSHOT_CONFIRM_MISSING } from "@/lib/screenshots/upload";

type Values = Omit<ShipContent, "screenshotKey">;

const MISSING: [keyof Values, string][] = [
  ["codeUrl", "a code url"],
  ["playableUrl", "a playable url"],
  ["description", "a description"],
];

export type SplitRow = { userId: string; name: string; project: string | null; availableSeconds: number; putInSeconds: number };

/** Hours shown and typed with 2 decimals, rounded down so the default never exceeds what's available. */
const toHours = (seconds: number) => String(Math.floor((seconds / 3600) * 100) / 100);

/**
 * The founder's ship: the shipped-project fields and how many of each member's available hours go in.
 * "Save draft" keeps it editable; "Submit ship #N" sends it for review.
 */
export function ShipForm({
  number,
  content,
  screenshotUrl,
  rows,
  minimumSeconds,
  teamSize,
  inReview,
  message,
}: {
  number: number;
  content: ShipContent;
  screenshotUrl?: string | null;
  rows: SplitRow[];
  minimumSeconds: number;
  teamSize: number;
  /** Another ship is waiting for review: this one can be saved but not submitted. */
  inReview: boolean;
  /** The reviewer's note when this ship needs changes. */
  message: string | null;
}) {
  const [state, action, pending] = useActionState<ShipState, FormData>(saveShipAction, null);
  const [v, setV] = useState<Values>({ codeUrl: content.codeUrl, playableUrl: content.playableUrl, description: content.description });
  const [split, setSplit] = useState<Record<string, string>>(
    Object.fromEntries(rows.filter((r) => r.project).map((r) => [r.userId, toHours(r.putInSeconds)])),
  );
  const [screenshot, setScreenshot] = useState<File | null>(null);
  const [intent, setIntent] = useState<"save" | "submit">("save");
  const screenshotError = screenshotSelectionError(screenshot);
  const hasScreenshot = !!content.screenshotKey;
  // Needed to submit, not to save a draft. Ticked again for every ship, even when the screenshot is kept.
  const [confirmed, setConfirmed] = useState(false);
  const errors = state?.errors ?? {};
  const missing = MISSING.filter(([k]) => v[k].trim() === "").map(([, label]) => label);
  if (!hasScreenshot && !screenshot) missing.push("a screenshot of your prototype");

  const seconds = (userId: string) => {
    const n = Number(split[userId] ?? "0");
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 3600) : NaN;
  };
  const over = rows.filter((r) => r.project && !(seconds(r.userId) <= r.availableSeconds)).map((r) => r.userId);
  const total = rows.reduce((sum, r) => sum + (r.project && Number.isFinite(seconds(r.userId)) ? seconds(r.userId) : 0), 0);
  const short = total < minimumSeconds;
  const text = (key: keyof Values) => ({
    name: key,
    value: v[key],
    onChange: (e: { target: { value: string } }) => setV((prev) => ({ ...prev, [key]: e.target.value })),
    error: errors[key],
  });
  const cantSave = missing.length > 0 || !!screenshotError || over.length > 0 || pending;

  return (
    <div className="stack">
      {message && (
        <div className="notice stack-sm" role="status" data-testid="ship-changes-note">
          <strong>ship #{number} needs changes.</strong>
          <p style={{ whiteSpace: "pre-wrap", margin: 0 }}>{message}</p>
          <p className="small" style={{ margin: 0 }}>fix it below, then submit again.</p>
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (screenshotError) return;
          const data = new FormData(e.currentTarget);
          // Which button was pressed; state set in its onClick isn't visible yet in this handler.
          const submitter = (e.nativeEvent as SubmitEvent).submitter;
          const chosen = submitter instanceof HTMLButtonElement && submitter.value === "submit" ? "submit" : "save";
          setIntent(chosen);
          data.set("intent", chosen);
          startTransition(() => action(data));
        }}
        className="stack"
        noValidate
      >
        <Field label="Code URL" placeholder="https://github.com/you/prototype" inputMode="url" {...text("codeUrl")} />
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
        <TextArea label="Description" placeholder="what it is, what changed since your last ship" {...text("description")} />

        <fieldset className="stack-sm" style={{ border: 0, padding: 0, margin: 0 }} data-testid="ship-split">
          <legend className="field-label" style={{ marginBottom: 6 }}>
            Hours in this ship
          </legend>
          <p className="small muted" style={{ margin: 0 }}>
            everyone adds their own hours. choose how many of each person&apos;s available hours go in; the rest stay for a later ship.
          </p>
          {rows.map((r) => (
            <div key={r.userId} className="panel-row" style={{ alignItems: "center", gap: 12 }}>
              <span>
                {r.name}
                <span className="small muted">
                  {r.project ? ` · ${r.project} · ${formatHours(r.availableSeconds)} available` : " · hasn't added hours yet"}
                </span>
              </span>
              {r.project ? (
                <label className="small" style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step={0.01}
                    max={Number(toHours(r.availableSeconds))}
                    name={`split:${r.userId}`}
                    aria-label={`Hours from ${r.name}`}
                    className="input"
                    style={{ width: 90 }}
                    value={split[r.userId] ?? "0"}
                    onChange={(e) => setSplit((prev) => ({ ...prev, [r.userId]: e.target.value }))}
                  />
                  h
                </label>
              ) : null}
              {(over.includes(r.userId) || errors.splitFor?.[r.userId]) && (
                <span className="field-error" role="alert" data-testid="split-error">
                  {errors.splitFor?.[r.userId] ?? `more than ${r.name}'s available hours`}
                </span>
              )}
            </div>
          ))}
          <p className={short ? "small field-error" : "small"} data-testid="ship-total">
            {formatHours(total)} of {formatHours(minimumSeconds)} needed (10h for each of the {teamSize} people on your team).
          </p>
          {errors.split && (
            <p className="field-error" role="alert">
              {errors.split}
            </p>
          )}
        </fieldset>

        {errors.form && (
          <p className="field-error" role="alert">
            {errors.form}
          </p>
        )}
        {inReview && (
          <p className="notice small" role="status" data-testid="ship-in-review">
            a ship is still under review. save this one now, and submit it once that review is done.
          </p>
        )}
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <Button type="submit" name="intent" value="submit" disabled={cantSave || short || inReview || !confirmed}>
            {pending && intent === "submit" ? "Submitting…" : `Submit ship #${number}`}
          </Button>
          <Button type="submit" name="intent" value="save" variant="quiet" disabled={cantSave}>
            {pending && intent === "save" ? "Saving…" : "Save draft"}
          </Button>
        </div>
        {missing.length > 0 && (
          <p className="small muted" data-testid="ship-still-missing">
            still missing: {missing.join(", ")}.
          </p>
        )}
        {missing.length === 0 && !confirmed && (
          <p className="small muted" data-testid="ship-needs-confirm">
            to submit, you still need {SCREENSHOT_CONFIRM_MISSING}. a draft saves without it.
          </p>
        )}
        <p className="small muted">once you submit, a ship is permanent: it can&apos;t be changed or deleted.</p>
      </form>
    </div>
  );
}
