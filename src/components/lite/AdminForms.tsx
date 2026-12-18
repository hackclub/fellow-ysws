"use client";

import { useActionState, useState } from "react";
import { setRateAction, setTimezoneAction, type RateState } from "@/app/lite/admin/actions";
import { Button, Field } from "@/components/ui";

/** Sets a new hourly rate from now. Days that have already begun keep the old one. */
export function RateForm() {
  const [state, action, pending] = useActionState<RateState, FormData>(setRateAction, null);
  const [rate, setRate] = useState("");
  return (
    <form action={action} className="stack" noValidate>
      <Field label="Alt coins per hour" name="rate" inputMode="decimal" placeholder="10" value={rate} onChange={(e) => setRate(e.target.value)} error={state?.error} />
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Set rate"}
        </Button>
      </div>
    </form>
  );
}

/** Corrects a participant's timezone. Participants can't change it themselves. */
export function TimezoneForm({ userId, timezone }: { userId: string; timezone: string }) {
  const [state, action, pending] = useActionState<RateState, FormData>(setTimezoneAction, null);
  const [zone, setZone] = useState(timezone);
  return (
    <form action={action} className="stack" noValidate>
      <input type="hidden" name="userId" value={userId} />
      <Field label="Timezone" name="timezone" value={zone} onChange={(e) => setZone(e.target.value)} hint="a named timezone, like America/Los_Angeles." error={state?.error} />
      <div>
        <Button type="submit" variant="quiet" disabled={pending}>
          {pending ? "Saving…" : "Change timezone"}
        </Button>
      </div>
    </form>
  );
}
