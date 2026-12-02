"use client";

import { useActionState, useEffect, useRef, type ReactNode } from "react";

export type FormState = { error?: string; done?: boolean } | null;
export type FormAction = (prev: FormState, form: FormData) => Promise<FormState>;

/**
 * A server-action form that shows the action's error and resets after success.
 * `fields` become hidden inputs; `children` render the visible inputs and the submit button.
 */
export function ActionForm({
  action,
  fields = {},
  className,
  onDone,
  children,
}: {
  action: FormAction;
  fields?: Record<string, string>;
  className?: string;
  onDone?: () => void;
  children: (pending: boolean) => ReactNode;
}) {
  const [state, run, pending] = useActionState<FormState, FormData>(action, null);
  const ref = useRef<HTMLFormElement>(null);
  const handled = useRef<FormState>(null);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  // Once per successful submit, not on every re-render.
  useEffect(() => {
    if (state?.done && handled.current !== state) {
      handled.current = state;
      ref.current?.reset();
      done.current?.();
    }
  }, [state]);
  return (
    <form ref={ref} action={run} className={className}>
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      {children(pending)}
      {state?.error && (
        <p className="field-error" role="alert">
          {state.error}
        </p>
      )}
    </form>
  );
}
