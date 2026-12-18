"use client";

import { useActionState, useEffect, useState } from "react";
import { addLapseAction, type LapseState } from "@/app/lite/actions";
import { Button, Field, TextArea } from "@/components/ui";
import { ENTRY_KINDS, JOURNAL_MAX, JOURNAL_MIN, type EntryKind } from "@/lib/lite/journal";
import { setMonitorDraft } from "./garage/draft";
import { Journal } from "./Journal";

const KIND_LABEL: Record<EntryKind, string> = { technical: "Technical", business: "Business" };
const KIND_HINT: Record<EntryKind, string> = {
  technical: "building it: code, design, hardware, debugging.",
  business: "everything around it: talking to users, pricing, outreach, selling.",
};

/**
 * The journal at the workbench: what you got done today, what you learned and how you thought
 * about it, marked business or technical. No duration is asked for: time comes from Hackatime.
 * What is typed is mirrored on the monitor in the room while this is on screen.
 */
export function LapseForm({ projectId }: { projectId: string }) {
  const [state, action, pending] = useActionState<LapseState, FormData>(addLapseAction, null);
  // Controlled, so a refused submit keeps what was typed.
  const [kind, setKind] = useState<EntryKind | "">("");
  const [url, setUrl] = useState("");
  const [journal, setJournal] = useState("");
  const [preview, setPreview] = useState(false);
  const errors = state?.errors ?? {};
  const length = journal.trim().length;
  const short = length < JOURNAL_MIN;

  // The monitor in the room shows the entry as it is written. Nothing leaves the browser.
  useEffect(() => {
    setMonitorDraft({ text: journal, kind: kind || null });
  }, [journal, kind]);
  useEffect(() => () => setMonitorDraft(null), []);

  return (
    <form action={action} className="stack journal-form" noValidate data-testid="journal-form">
      <input type="hidden" name="projectId" value={projectId} />
      <p className="notice small" data-testid="journal-rules" data-tour="rules">
        <strong>write this yourself. no AI, at all.</strong> not to draft it, not to tidy it up. an entry that reads like a model wrote it can be struck by the reviewer.
      </p>

      <fieldset className="journal-kind" data-tour="kind" aria-describedby={errors.kind ? "journal-kind-error" : undefined}>
        <legend className="field-label">What kind of work was it?</legend>
        <div className="journal-kind-options">
          {ENTRY_KINDS.map((k) => (
            <label key={k} className="journal-kind-option" data-checked={kind === k || undefined}>
              <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} />
              <span>
                <strong>{KIND_LABEL[k]}</strong>
                <span className="small muted"> {KIND_HINT[k]}</span>
              </span>
            </label>
          ))}
        </div>
        {errors.kind && (
          <p className="field-error" role="alert" id="journal-kind-error">
            {errors.kind}
          </p>
        )}
      </fieldset>

      <div className="stack-sm" data-tour="journal">
        <div className="journal-tabs" role="tablist" aria-label="Write or preview">
          <button type="button" role="tab" aria-selected={!preview} className="journal-tab" onClick={() => setPreview(false)}>
            Write
          </button>
          <button type="button" role="tab" aria-selected={preview} className="journal-tab" onClick={() => setPreview(true)}>
            Preview
          </button>
        </div>
        {/* The field stays mounted under the preview so the form always carries the text. */}
        <div hidden={preview}>
          <TextArea
            label="Journal entry"
            name="journal"
            rows={12}
            maxLength={JOURNAL_MAX}
            value={journal}
            onChange={(e) => setJournal(e.target.value)}
            placeholder={"## what i got done\n\n## what i learned\n\n## how i thought about it"}
            hint={
              short
                ? `${length} of ${JOURNAL_MIN} characters. what you got done, what you learned, and how you thought about it. markdown works: # headings, - lists, **bold**.`
                : "this shows on your public page once the ship that covers it is approved."
            }
            error={errors.journal}
          />
        </div>
        {preview && (
          <div className="journal-preview" data-testid="journal-preview">
            {journal.trim() ? <Journal text={journal} /> : <p className="muted">nothing written yet.</p>}
          </div>
        )}
      </div>

      <div data-tour="lapse">
        <Field
          label="Lapse recording (optional)"
          name="url"
          inputMode="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://lapse.hackclub.com/timelapse/…"
          hint="recorded it with lapse? paste the recording's address. business time only counts when it was recorded with lapse on this project and linked here."
          error={errors.url}
        />
      </div>
      <p className="small muted" data-testid="journal-time">
        you don&apos;t type how long anything took. time is counted automatically through hackatime, including anything you record with lapse.
      </p>

      {errors.form && (
        <p className="field-error" role="alert">
          {errors.form}
        </p>
      )}
      <div>
        <Button type="submit" disabled={pending || short || !kind}>
          {pending ? "Adding…" : "Add to today"}
        </Button>
      </div>
    </form>
  );
}
