"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import type { ShipInput } from "@/lib/applications/shared";
import { safeNext } from "@/lib/auth/flow-cookie";
import { deliverDue } from "@/lib/lite/ari-review";
import { clearHackatimeToken, readHackatimeToken } from "@/lib/hackatime";
import { liteActionUser } from "@/lib/lite/guards";
import { dismissChecklist, markTourSeen } from "@/lib/lite/onboarding";
import { addLapseEntry, deleteLapseEntry, type LapseErrors } from "@/lib/lite/log";
import { joinLite } from "@/lib/lite/participants";
import type { PanelId } from "@/lib/lite/garage/room";
import { addHackatimeLinks, createProject, setActiveProject, setProjectHidden, updateProject, type ProjectErrors } from "@/lib/lite/projects";
import { saveLiteShip, type LiteShipErrors } from "@/lib/lite/ships";
import { deleteGrant } from "@/lib/metrics/grants";
import { screenshotFromForm } from "@/lib/screenshots/upload";

// Server actions for Lite participants. Redirect paths are as the Lite host serves them.
// Everything a participant does to a project happens in the garage, so that is where each action
// returns: to the panel it was sent from, showing the project it acted on, with a word on what happened.

/** The garage, with a panel open (or none), a project shown and a notice to give once. */
function hq(panel: PanelId | null, projectId: string | null, notice: Record<string, string> = {}): string {
  const q = new URLSearchParams();
  if (panel) q.set("at", panel);
  if (projectId) q.set("project", projectId);
  for (const [k, v] of Object.entries(notice)) q.set(k, v);
  return `/hq?${q}`;
}

const EXPIRED = "your session expired. sign in again, then try again";
const str = (form: FormData, key: string) => {
  const v = form.get(key);
  return typeof v === "string" ? v : undefined;
};

/** Every value ticked under one name. */
const ticked = (form: FormData, key: string) => form.getAll(key).filter((v): v is string => typeof v === "string");

export type JoinState = { error: string } | null;

export async function joinAction(_prev: JoinState, form: FormData): Promise<JoinState> {
  const user = await liteActionUser();
  if (!user) return { error: EXPIRED };
  const r = await joinLite(user, str(form, "timezone"));
  if (!r.ok) return { error: r.error };
  redirect(safeNext(str(form, "next"), "/dashboard"));
}

/** Forgets their Hackatime access, for both programs. Hours already counted stay. */
export async function disconnectHackatimeAction() {
  const user = await liteActionUser();
  if (!user) redirect("/");
  await deleteGrant(user.id);
  await clearHackatimeToken();
  redirect("/dashboard");
}

export type ProjectState = { errors: ProjectErrors } | null;

export async function createProjectAction(_prev: ProjectState, form: FormData): Promise<ProjectState> {
  const user = await liteActionUser();
  if (!user) return { errors: { form: EXPIRED } };
  const r = await createProject(
    user,
    { name: str(form, "name"), description: str(form, "description"), hackatimeProjects: ticked(form, "hackatimeProject") },
    await readHackatimeToken(user.id),
  );
  if (!r.ok) return { errors: r.errors };
  redirect(hq("bench", r.id, { created: "1" }));
}

/** Links more Hackatime projects to one of the participant's own projects. Their time counts from now on. */
export async function addHackatimeLinksAction(_prev: ProjectState, form: FormData): Promise<ProjectState> {
  const user = await liteActionUser();
  if (!user) return { errors: { form: EXPIRED } };
  const id = str(form, "projectId") ?? "";
  const r = await addHackatimeLinks(user, id, ticked(form, "hackatimeProject"), await readHackatimeToken(user.id));
  if (!r.ok) return { errors: r.errors };
  redirect(hq("board", id, { linked: String(r.added.length) }));
}

export async function updateProjectAction(_prev: ProjectState, form: FormData): Promise<ProjectState> {
  const user = await liteActionUser();
  if (!user) return { errors: { form: EXPIRED } };
  const id = str(form, "projectId") ?? "";
  const r = await updateProject(user, id, { name: str(form, "name"), description: str(form, "description") });
  if (!r.ok) return { errors: r.errors };
  redirect(hq("board", id, { saved: "1" }));
}

export async function setHiddenAction(form: FormData) {
  const user = await liteActionUser();
  const id = str(form, "projectId") ?? "";
  if (!user || !(await setProjectHidden(user, id, str(form, "hidden") === "1"))) redirect("/dashboard");
  redirect(hq("board", id, { visibility: str(form, "hidden") === "1" ? "hidden" : "public" }));
}

/** Makes one of the participant's own projects the one their garage shows. */
export async function setActiveProjectAction(form: FormData) {
  const user = await liteActionUser();
  if (!user || !(await setActiveProject(user, str(form, "projectId") ?? ""))) redirect("/dashboard");
  redirect(hq("board", null, { active: "1" }));
}

export type LapseState = { errors: LapseErrors } | null;

export async function addLapseAction(_prev: LapseState, form: FormData): Promise<LapseState> {
  const user = await liteActionUser();
  if (!user) return { errors: { form: EXPIRED } };
  const projectId = str(form, "projectId") ?? "";
  // No day is read from the form: an entry is always dated today.
  // Nor a duration: whatever else the form holds, time only ever comes from Hackatime.
  const r = await addLapseEntry(user, { projectId, kind: str(form, "kind"), url: str(form, "url"), journal: str(form, "journal") });
  if (!r.ok) return { errors: r.errors };
  redirect(hq("bench", projectId, { lapse: "added" }));
}

export async function deleteLapseAction(form: FormData) {
  const user = await liteActionUser();
  const projectId = str(form, "projectId") ?? "";
  const ok = !!user && (await deleteLapseEntry(user, str(form, "entryId") ?? ""));
  redirect(hq("bench", projectId, { lapse: ok ? "deleted" : "locked" }));
}

export type LiteShipState = { errors: LiteShipErrors } | null;

/** Saves the owner's ship, or submits it for review when the form's `intent` is "submit". */
export async function saveLiteShipAction(_prev: LiteShipState, form: FormData): Promise<LiteShipState> {
  const user = await liteActionUser();
  if (!user) return { errors: { form: EXPIRED } };
  const projectId = str(form, "projectId") ?? "";
  const submit = form.get("intent") === "submit";
  const input: ShipInput = { codeUrl: str(form, "codeUrl"), playableUrl: str(form, "playableUrl"), description: str(form, "description"), ackScreenshot: form.get("ackScreenshot") === "on" };
  const r = await saveLiteShip(user, projectId, input, screenshotFromForm(form), {
    submit,
    hackatimeToken: submit ? await readHackatimeToken(user.id) : null,
  });
  if (!r.ok) return { errors: r.errors };
  // Off to Ari once this response is on its way. A failure here is retried by the loop in instrumentation.ts.
  if (submit) {
    after(() =>
      deliverDue().catch((e: unknown) => {
        console.error("ari delivery after submit failed:", e instanceof Error ? e.name : "unknown");
      }),
    );
  }
  // A sent ship leaves the table: the room is shown, with no panel over it.
  redirect(submit ? hq(null, projectId, { ship: "submitted" }) : hq("table", projectId, { pack: "1", ship: "saved" }));
}

/** Finishing or skipping the tour. Says nothing back: the tour has already closed on screen. */
export async function tourSeenAction() {
  await markTourSeen();
  // Drops the browser's cached copies of the two pages that host it, so going back to one doesn't start the tour again.
  revalidatePath("/dashboard");
  revalidatePath("/hq");
}

export async function dismissChecklistAction() {
  await dismissChecklist();
  revalidatePath("/dashboard");
}
