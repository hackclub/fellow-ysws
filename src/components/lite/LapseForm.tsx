"use client";

import { useActionState, useState } from "react";
import { addLapseAction, type LapseState } from "@/app/lite/actions";
import { Button, Field, TextArea } from "@/components/ui";

const JOURNAL_MIN = 100;

/** Logs business work for today: a Lapse recording, how long it is, and what you learned. */
export function LapseForm({ projectId }: { projectId: string }) {
  const [state, action, pending] = useActionState<LapseState, FormData>(addLapseAction, null);
  // Controlled, so a refused submit keeps what was typed.
  const [url, setUrl] = useState("");
  const [minutes, setMinutes] = useState("");
  const [journal, setJournal] = useState("");
  const errors = state?.errors ?? {};
  const short = journal.trim().length < JOURNAL_MIN;
  return (
    <form action={action} className="stack" noValidate>
      <input type="hidden" name="projectId" value={projectId} />
      <Field
        label="Lapse link"
        name="url"
        inputMode="url"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="https://lapse.hackclub.com/…"
        hint="record the business work (talking to users, pricing, outreach) with lapse, then paste its link."
        error={errors.url}
      />
      <Field label="How long is it? (minutes)" name="minutes" type="number" inputMode="numeric" min={1} max={480} value={minutes} onChange={(e) => setMinutes(e.target.value)} error={errors.minutes} />
      <TextArea
        label="What did you learn about the business?"
        name="journal"
        maxLength={4000}
        value={journal}
        onChange={(e) => setJournal(e.target.value)}
        hint={short ? `${journal.trim().length} of ${JOURNAL_MIN} characters. what you tried, what went wrong, what you'd change.` : "this shows on your public page once the ship that covers it is approved."}
        error={errors.journal}
      />
      {errors.form && (
        <p className="field-error" role="alert">
          {errors.form}
        </p>
      )}
      <div>
        <Button type="submit" disabled={pending || short}>
          {pending ? "Adding…" : "Add to today"}
        </Button>
      </div>
    </form>
  );
}
