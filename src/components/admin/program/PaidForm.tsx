"use client";

import { useState } from "react";
import { markPaidAction } from "@/app/admin/program/actions";
import { Button, Field } from "@/components/ui";
import { ActionForm } from "@/components/program/ActionForm";

/** Records a payout for a hit milestone. Only a record: nothing is paid from here. */
export function PaidForm({ applicationId, milestoneId, amountCents }: { applicationId: string; milestoneId: string; amountCents: number }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <Button type="button" variant="quiet" onClick={() => setOpen(true)}>
        Record payout
      </Button>
    );
  }
  return (
    <ActionForm action={markPaidAction} fields={{ applicationId, milestoneId }} className="panel stack-sm" onDone={() => setOpen(false)}>
      {(pending) => (
        <>
          <Field
            label="Amount paid (USD)"
            name="amount"
            inputMode="decimal"
            defaultValue={(amountCents / 100).toFixed(amountCents % 100 ? 2 : 0)}
          />
          <Field label="Internal note (optional)" name="note" maxLength={1000} hint="admins only, e.g. how and where you paid." />
          <p className="small muted">this only records that you paid. no money moves from here.</p>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Mark paid"}
            </Button>
            <Button type="button" variant="quiet" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </>
      )}
    </ActionForm>
  );
}
