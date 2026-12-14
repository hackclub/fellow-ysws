"use client";

import { useActionState, useState } from "react";
import { decideLiteShipAction, type DecideState } from "@/app/lite/admin/actions";
import { Button, TextArea } from "@/components/ui";
import type { LiteDecision } from "@/lib/lite/admin";

const OPTIONS: { value: LiteDecision; label: string }[] = [
  { value: "approve", label: "Approve and pay" },
  { value: "needs_changes", label: "Needs changes" },
  { value: "reject", label: "Reject" },
];

/** The reviewer's decision on a submitted Lite ship. Approving pays the covered days. */
export function LiteDecisionForm({ shipId }: { shipId: string }) {
  const [state, action, pending] = useActionState<DecideState, FormData>(decideLiteShipAction, null);
  const [decision, setDecision] = useState<LiteDecision>("approve");
  const [message, setMessage] = useState("");
  const [justification, setJustification] = useState("");
  const errors = state?.errors ?? {};
  return (
    <form action={action} className="stack" noValidate>
      <input type="hidden" name="shipId" value={shipId} />
      <fieldset className="stack-sm" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="field-label">Decision</legend>
        {OPTIONS.map((o) => (
          <label key={o.value} className="check">
            <input type="radio" name="decision" value={o.value} checked={decision === o.value} onChange={() => setDecision(o.value)} />
            <span>{o.label}</span>
          </label>
        ))}
      </fieldset>
      {decision === "approve" ? (
        <TextArea label="Justification (internal, never shown to them)" name="justification" value={justification} onChange={(e) => setJustification(e.target.value)} error={errors.justification} />
      ) : (
        <TextArea
          label={decision === "reject" ? "Why it's rejected (shown to them)" : "What to change (shown to them)"}
          name="message"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          error={errors.message}
        />
      )}
      {errors.form && (
        <p className="field-error" role="alert">
          {errors.form}
        </p>
      )}
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Record decision"}
        </Button>
      </div>
    </form>
  );
}
