"use client";

import { Button, TextLink } from "@/components/ui";
import { ActionForm, type FormAction } from "@/components/program/ActionForm";

/** A one-click admin action (mark hit, resolve, retry…) that shows its error inline. */
export function StepButton({
  action,
  fields,
  label,
  quiet = false,
  danger = false,
}: {
  action: FormAction;
  fields: Record<string, string>;
  label: string;
  quiet?: boolean;
  danger?: boolean;
}) {
  return (
    <ActionForm action={action} fields={fields} className="step-button">
      {(pending) =>
        quiet || danger ? (
          <TextLink type="submit" tone={danger ? "danger" : undefined} disabled={pending}>
            {label}
          </TextLink>
        ) : (
          <Button type="submit" variant="quiet" disabled={pending}>
            {label}
          </Button>
        )
      }
    </ActionForm>
  );
}
