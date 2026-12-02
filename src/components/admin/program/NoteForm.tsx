"use client";

import { addNoteAction } from "@/app/admin/program/actions";
import { Button, TextArea } from "@/components/ui";
import { ActionForm } from "@/components/program/ActionForm";

export function NoteForm({ applicationId }: { applicationId: string }) {
  return (
    <ActionForm action={addNoteAction} fields={{ applicationId }} className="stack-sm">
      {(pending) => (
        <>
          <TextArea label="Add a note" name="body" rows={3} required hint="admins only. the team never sees notes." />
          <div>
            <Button type="submit" variant="quiet" disabled={pending}>
              {pending ? "Saving…" : "Add note"}
            </Button>
          </div>
        </>
      )}
    </ActionForm>
  );
}
