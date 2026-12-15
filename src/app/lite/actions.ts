"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ShipInput } from "@/lib/applications/shared";
import { safeNext } from "@/lib/auth/flow-cookie";
import { readHackatimeToken } from "@/lib/hackatime";
import { liteActionUser } from "@/lib/lite/guards";
import { dismissChecklist, markTourSeen } from "@/lib/lite/onboarding";
import { addLapseEntry, deleteLapseEntry, type LapseErrors } from "@/lib/lite/log";
import { joinLite } from "@/lib/lite/participants";
import { createProject, setProjectHidden, updateProject, type ProjectErrors } from "@/lib/lite/projects";
import { saveLiteShip, type LiteShipErrors } from "@/lib/lite/ships";
import { screenshotFromForm } from "@/lib/screenshots/upload";

// Server actions for Lite participants. Redirect paths are as the Lite host serves them.

const EXPIRED = "your session expired. sign in again, then try again";
const str = (form: FormData, key: string) => {
  const v = form.get(key);
  return typeof v === "string" ? v : undefined;
};

export type JoinState = { error: string } | null;

export async function joinAction(_prev: JoinState, form: FormData): Promise<JoinState> {
  const user = await liteActionUser();
  if (!user) return { error: EXPIRED };
  const r = await joinLite(user, str(form, "timezone"));
  if (!r.ok) return { error: r.error };
  redirect(safeNext(str(form, "next"), "/dashboard"));
}

export type ProjectState = { errors: ProjectErrors } | null;

export async function createProjectAction(_prev: ProjectState, form: FormData): Promise<ProjectState> {
  const user = await liteActionUser();
  if (!user) return { errors: { form: EXPIRED } };
  const r = await createProject(
    user,
    { name: str(form, "name"), description: str(form, "description"), hackatimeProject: str(form, "hackatimeProject") },
    await readHackatimeToken(user.id),
  );
  if (!r.ok) return { errors: r.errors };
  redirect(`/projects/${r.id}?created=1`);
}

export async function updateProjectAction(_prev: ProjectState, form: FormData): Promise<ProjectState> {
  const user = await liteActionUser();
  if (!user) return { errors: { form: EXPIRED } };
  const id = str(form, "projectId") ?? "";
  const r = await updateProject(user, id, { name: str(form, "name"), description: str(form, "description") });
  if (!r.ok) return { errors: r.errors };
  redirect(`/projects/${id}?saved=1`);
}

export async function setHiddenAction(form: FormData) {
  const user = await liteActionUser();
  const id = str(form, "projectId") ?? "";
  if (!user || !(await setProjectHidden(user, id, str(form, "hidden") === "1"))) redirect("/dashboard");
  redirect(`/projects/${id}?visibility=${str(form, "hidden") === "1" ? "hidden" : "public"}`);
}

export type LapseState = { errors: LapseErrors } | null;

export async function addLapseAction(_prev: LapseState, form: FormData): Promise<LapseState> {
  const user = await liteActionUser();
  if (!user) return { errors: { form: EXPIRED } };
  const projectId = str(form, "projectId") ?? "";
  // No day is read from the form: an entry is always dated today.
  const r = await addLapseEntry(user, { projectId, url: str(form, "url"), minutes: str(form, "minutes"), journal: str(form, "journal") });
  if (!r.ok) return { errors: r.errors };
  redirect(`/projects/${projectId}?lapse=added#log`);
}

export async function deleteLapseAction(form: FormData) {
  const user = await liteActionUser();
  const projectId = str(form, "projectId") ?? "";
  const ok = !!user && (await deleteLapseEntry(user, str(form, "entryId") ?? ""));
  redirect(`/projects/${projectId}?lapse=${ok ? "deleted" : "locked"}#log`);
}

export type LiteShipState = { errors: LiteShipErrors } | null;

/** Saves the owner's ship, or submits it for review when the form's `intent` is "submit". */
export async function saveLiteShipAction(_prev: LiteShipState, form: FormData): Promise<LiteShipState> {
  const user = await liteActionUser();
  if (!user) return { errors: { form: EXPIRED } };
  const projectId = str(form, "projectId") ?? "";
  const submit = form.get("intent") === "submit";
  const input: ShipInput = { codeUrl: str(form, "codeUrl"), playableUrl: str(form, "playableUrl"), description: str(form, "description") };
  const r = await saveLiteShip(user, projectId, input, screenshotFromForm(form), {
    submit,
    hackatimeToken: submit ? await readHackatimeToken(user.id) : null,
  });
  if (!r.ok) return { errors: r.errors };
  redirect(`/projects/${projectId}?ship=${submit ? "submitted" : "saved"}#ship`);
}

/** Finishing or skipping the dashboard tour. Says nothing back: the tour has already closed on screen. */
export async function tourSeenAction() {
  await markTourSeen();
  // Drops the browser's cached copy of the dashboard, so going back to it doesn't start the tour again.
  revalidatePath("/dashboard");
}

export async function dismissChecklistAction() {
  await dismissChecklist();
  revalidatePath("/dashboard");
}
