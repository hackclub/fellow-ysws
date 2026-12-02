"use client";

import { Button, TextArea } from "@/components/ui";
import { ActionForm, type FormAction } from "./ActionForm";

/** Reply box for a request thread, on either side. */
export function ReplyForm({
  action,
  fields,
  label = "Reply",
  hint,
}: {
  action: FormAction;
  fields: Record<string, string>;
  label?: string;
  hint?: string;
}) {
  return (
    <ActionForm action={action} fields={fields} className="panel stack-sm">
      {(pending) => (
        <>
          <TextArea label={label} name="body" rows={4} required hint={hint} />
          <div>
            <Button type="submit" disabled={pending}>
              {pending ? "Sending…" : "Send"}
            </Button>
          </div>
        </>
      )}
    </ActionForm>
  );
}
