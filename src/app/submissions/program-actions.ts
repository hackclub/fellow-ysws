"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUserForAction } from "@/lib/auth/guards";
import { leaveProgram, openRequest, replyAsTeam } from "@/lib/program/team";

export type FormState = { error?: string; done?: boolean } | null;

const MESSAGES: Record<string, string> = {
  not_in_program: "this is only for teams in the program.",
  team_left: "your team left the program, so you can't open new requests.",
  closed: "this request is closed because your team left the program.",
  not_founder: "only the founder can take the team out of the program.",
  already_left: "your team already left the program.",
};

export async function openRequestAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await requireUserForAction();
  const r = await openRequest(user.id, form.get("kind"), form.get("body"));
  if (!r.ok) return { error: r.message ?? MESSAGES[r.error] };
  redirect(`/submissions/requests/${r.threadId}`);
}

export async function teamReplyAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await requireUserForAction();
  const threadId = String(form.get("threadId") ?? "");
  const r = await replyAsTeam(user.id, threadId, form.get("body"));
  if (!r.ok) return { error: r.message ?? MESSAGES[r.error] };
  revalidatePath(`/submissions/requests/${threadId}`);
  return { done: true };
}

export async function leaveProgramAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await requireUserForAction();
  const r = await leaveProgram(user.id, form.get("reason"), form.get("acknowledge") === "yes");
  if (!r.ok) return { error: r.message ?? MESSAGES[r.error] };
  redirect("/submissions?program=left");
}
