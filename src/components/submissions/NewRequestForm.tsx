"use client";

import { useState } from "react";
import { openRequestAction } from "@/app/submissions/program-actions";
import { Button, TextArea } from "@/components/ui";
import { ActionForm } from "@/components/program/ActionForm";
import type { ThreadKind } from "@/lib/program/shared";

const COPY: Record<ThreadKind, { button: string; label: string; hint: string }> = {
  meeting: {
    button: "Request a meeting",
    label: "What do you want to meet about?",
    hint: "say what you'd like to cover and when works for you.",
  },
  resource: {
    button: "Request a resource or connection",
    label: "What do you need?",
    hint: "a tool, an intro to someone, advice. say what it's for.",
  },
};

/** The two request buttons; picking one opens its form. */
export function NewRequestForm() {
  const [kind, setKind] = useState<ThreadKind | null>(null);
  if (!kind) {
    return (
      <div className="row-actions">
        <Button type="button" variant="quiet" onClick={() => setKind("meeting")}>
          {COPY.meeting.button}
        </Button>
        <Button type="button" variant="quiet" onClick={() => setKind("resource")}>
          {COPY.resource.button}
        </Button>
      </div>
    );
  }
  return (
    <ActionForm action={openRequestAction} fields={{ kind }} className="panel stack-sm">
      {(pending) => (
        <>
          <TextArea label={COPY[kind].label} name="body" rows={4} required hint={COPY[kind].hint} />
          <div className="row-actions">
            <Button type="submit" disabled={pending}>
              {pending ? "Sending…" : "Send request"}
            </Button>
            <Button type="button" variant="quiet" onClick={() => setKind(null)}>
              Cancel
            </Button>
          </div>
        </>
      )}
    </ActionForm>
  );
}
