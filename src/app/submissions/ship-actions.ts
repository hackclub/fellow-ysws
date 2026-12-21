"use server";

import { redirect } from "next/navigation";
import { ForbiddenError, requireUserForAction } from "@/lib/auth/guards";
import type { ShipErrors, ShipInput } from "@/lib/applications/shared";
import { readHackatimeToken } from "@/lib/hackatime";
import { addMyHours, saveShip } from "@/lib/prototypes/service";
import { screenshotFromForm } from "@/lib/screenshots/upload";

export type ShipState = { errors: ShipErrors } | null;

const expired = { errors: { form: "your session expired. sign in again, then try again" } };

async function currentUser() {
  try {
    return await requireUserForAction();
  } catch (e) {
    if (e instanceof ForbiddenError) return null;
    throw e;
  }
}

/** Adds (or refreshes) the signed-in member's own hours on the team's ship. */
export async function addMyHoursAction(_prev: ShipState, form: FormData): Promise<ShipState> {
  const user = await currentUser();
  if (!user) return expired;
  // Every project ticked: their hours are added together.
  const picked = form.getAll("hackatimeProject").filter((v): v is string => typeof v === "string");
  const r = await addMyHours(user, picked, await readHackatimeToken(user.id));
  if (!r.ok) return { errors: r.errors };
  redirect("/submissions?ship=hours#ship");
}

/** Hours typed per member (`split:<userId>`), as whole seconds. */
function splitFrom(form: FormData): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of form.entries()) {
    if (!k.startsWith("split:") || typeof v !== "string") continue;
    const hours = Number(v.trim() === "" ? "0" : v);
    out[k.slice("split:".length)] = Number.isFinite(hours) ? Math.round(hours * 3600) : NaN;
  }
  return out;
}

/** Saves the founder's ship, or submits it for review when the form's `intent` is "submit". */
export async function saveShipAction(_prev: ShipState, form: FormData): Promise<ShipState> {
  const user = await currentUser();
  if (!user) return expired;
  const s = (k: keyof ShipInput) => {
    const v = form.get(k);
    return typeof v === "string" ? v : undefined;
  };
  const submit = form.get("intent") === "submit";
  const r = await saveShip(
    user,
    { codeUrl: s("codeUrl"), playableUrl: s("playableUrl"), description: s("description"), ackScreenshot: form.get("ackScreenshot") === "on" },
    screenshotFromForm(form),
    splitFrom(form),
    { submit, hackatimeToken: submit ? await readHackatimeToken(user.id) : null },
  );
  if (!r.ok) return { errors: r.errors };
  redirect(`/submissions?ship=${submit ? "submitted" : "saved"}#ship`);
}
