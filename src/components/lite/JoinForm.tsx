"use client";

import { useActionState, useState, useSyncExternalStore } from "react";
import { joinAction, type JoinState } from "@/app/lite/actions";
import { Button } from "@/components/ui";

/** The only step to join: confirm the timezone your days are measured in. It can't be changed later. */
export function JoinForm({ zones, next }: { zones: string[]; next: string }) {
  const [state, action, pending] = useActionState<JoinState, FormData>(joinAction, null);
  // The browser's own timezone, known only after hydration; the server renders "UTC" first.
  const browser = useSyncExternalStore(
    () => () => {},
    () => Intl.DateTimeFormat().resolvedOptions().timeZone || null,
    () => null,
  );
  const [picked, setPicked] = useState<string | null>(null);
  const timezone = picked ?? browser ?? "UTC";
  const extra = browser && !zones.includes(browser) ? browser : null;

  return (
    <form action={action} className="stack" noValidate>
      <input type="hidden" name="next" value={next} />
      <div className="field">
        <label className="field-label" htmlFor="timezone">
          Your timezone
        </label>
        <select id="timezone" name="timezone" className="select" value={timezone} onChange={(e) => setPicked(e.target.value)}>
          {extra && <option value={extra}>{extra}</option>}
          {zones.map((z) => (
            <option key={z} value={z}>
              {z}
            </option>
          ))}
        </select>
        <p className="field-hint">your days start and end at midnight here. this is set once and can&apos;t be changed later.</p>
      </div>
      {state?.error && (
        <p className="field-error" role="alert">
          {state.error}
        </p>
      )}
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Joining…" : "Join Fellows Lite"}
        </Button>
      </div>
    </form>
  );
}
