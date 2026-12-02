"use client";

import { useActionState, useState } from "react";
import { decideShipAction, type ShipDecideState } from "@/app/admin/actions";
import { Button, TextArea } from "@/components/ui";

type Value = "approve" | "needs_changes" | "reject";

// Mirrors decideShip in src/lib/prototypes/admin.ts, which enforces them.
const OPTIONS: { value: Value; label: string; hint: string }[] = [
  { value: "approve", label: "Approve", hint: "ships it: one airtable record per person with hours, on the next sync." },
  { value: "needs_changes", label: "Needs changes", hint: "returns it with your note; the founder fixes and resubmits the same ship. not synced." },
  { value: "reject", label: "Reject", hint: "final for this ship, with your message to the team. no hours are used up; they can ship again." },
];

export function ShipDecisionForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState<ShipDecideState, FormData>(decideShipAction, null);
  const [decision, setDecision] = useState<Value | "">("");
  const [message, setMessage] = useState("");
  const [justification, setJustification] = useState("");
  const ready =
    (decision === "approve" && justification.trim() !== "") || ((decision === "needs_changes" || decision === "reject") && message.trim() !== "");

  return (
    <form action={action} className="panel stack" data-testid="ship-decision-form">
      <input type="hidden" name="id" value={id} />
      <fieldset className="stack-sm" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="field-label" style={{ marginBottom: 6 }}>
          Review
        </legend>
        {OPTIONS.map((o) => (
          <label key={o.value} className="check">
            <input type="radio" name="decision" value={o.value} checked={decision === o.value} onChange={() => setDecision(o.value)} />
            <span>
              <span className="caps">{o.label}</span> <span className="muted small">— {o.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {(decision === "needs_changes" || decision === "reject") && (
        <TextArea
          label={decision === "reject" ? "Why it's rejected (required)" : "Note to the team (required)"}
          name="message"
          rows={4}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          hint="every member of the team sees this on their submissions page."
        />
      )}
      {decision === "approve" && (
        <TextArea
          label="Justification (required)"
          name="justification"
          rows={4}
          value={justification}
          onChange={(e) => setJustification(e.target.value)}
          hint="internal. goes to airtable with each person's record: what they built and why the hours hold up."
        />
      )}
      {state?.error && <p className="field-error" role="alert">{state.error}</p>}
      <div>
        <Button type="submit" disabled={!ready || pending}>
          {pending ? "Saving…" : "Record review"}
        </Button>
      </div>
      <p className="small muted">approve and reject are final for this ship. needs changes lets them resubmit it.</p>
    </form>
  );
}
