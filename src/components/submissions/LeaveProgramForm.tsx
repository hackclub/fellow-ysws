"use client";

import { useState } from "react";
import { leaveProgramAction } from "@/app/submissions/program-actions";
import { Button, Checkbox, TextArea } from "@/components/ui";
import { ActionForm } from "@/components/program/ActionForm";
import { EXIT_ACKNOWLEDGEMENT } from "@/lib/program/shared";

export function LeaveProgramForm() {
  const [reason, setReason] = useState("");
  const [ack, setAck] = useState(false);
  return (
    <ActionForm action={leaveProgramAction} className="panel stack">
      {(pending) => (
        <>
          <TextArea
            label="Why are you leaving?"
            name="reason"
            rows={4}
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            hint="the program team reads this."
          />
          <Checkbox name="acknowledge" value="yes" checked={ack} onChange={(e) => setAck(e.target.checked)}>
            {EXIT_ACKNOWLEDGEMENT}
          </Checkbox>
          <div>
            <Button type="submit" disabled={pending || !ack || reason.trim() === ""}>
              {pending ? "Leaving…" : "Leave the program"}
            </Button>
          </div>
        </>
      )}
    </ActionForm>
  );
}
