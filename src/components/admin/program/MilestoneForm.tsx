"use client";

import { useState } from "react";
import { saveMilestoneAction } from "@/app/admin/program/actions";
import { Button, Field, TextArea, TextLink } from "@/components/ui";
import { ActionForm } from "@/components/program/ActionForm";

type Existing = { id: string; title: string; goal: string; amountCents: number | null };

const dollars = (cents: number | null) => (cents === null ? "" : (cents / 100).toFixed(cents % 100 ? 2 : 0));

/** Adds a milestone, or edits one when `milestone` is given (collapsed behind an "Edit" link). */
export function MilestoneForm({ applicationId, milestone }: { applicationId: string; milestone?: Existing }) {
  const [open, setOpen] = useState(!milestone);
  if (!open) {
    return <TextLink onClick={() => setOpen(true)}>Edit</TextLink>;
  }
  return (
    <ActionForm
      action={saveMilestoneAction}
      fields={{ applicationId, milestoneId: milestone?.id ?? "" }}
      className={milestone ? "stack-sm" : "panel stack-sm"}
      onDone={milestone ? () => setOpen(false) : undefined}
    >
      {(pending) => (
        <>
          {!milestone && <span className="field-label">New milestone</span>}
          <Field label="Title" name="title" required maxLength={120} defaultValue={milestone?.title} />
          <TextArea
            label="Goal"
            name="goal"
            rows={3}
            required
            defaultValue={milestone?.goal}
            hint="describe what counts as hitting it, in words. the team sees this."
          />
          <Field
            label="Funding (USD, optional)"
            name="amount"
            inputMode="decimal"
            placeholder="e.g. 200"
            defaultValue={dollars(milestone?.amountCents ?? null)}
            hint="leave blank for an unpaid milestone."
          />
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : milestone ? "Save" : "Add milestone"}
            </Button>
            {milestone && (
              <Button type="button" variant="quiet" onClick={() => setOpen(false)}>
                Cancel
              </Button>
            )}
          </div>
        </>
      )}
    </ActionForm>
  );
}
