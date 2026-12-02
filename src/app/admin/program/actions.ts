"use server";

import { revalidatePath } from "next/cache";
import * as program from "@/lib/program/admin";
import { parseDollars } from "@/lib/program/shared";
import { requireAdminForAction } from "@/lib/auth/guards";

export type FormState = { error?: string; done?: boolean } | null;

const MESSAGES: Record<string, string> = {
  not_found: "this no longer exists. reload the page.",
  team_left: "this team left the program, so its milestones are frozen. you can still record an owed payout.",
  wrong_state: "someone already changed this. reload the page.",
  no_amount: "this milestone has no amount, so there's nothing to pay.",
  closed: "this thread is closed because the team left the program.",
};

const str = (form: FormData, key: string) => String(form.get(key) ?? "");

function toState(result: { ok: true } | { ok: false; error: string; message?: string }): FormState {
  if (result.ok) return { done: true };
  return { error: result.message ?? MESSAGES[result.error] ?? "that didn't work. reload and try again." };
}

function refresh(applicationId: string, threadId?: string) {
  revalidatePath("/admin/program");
  revalidatePath(`/admin/program/${applicationId}`);
  if (threadId) revalidatePath(`/admin/program/${applicationId}/threads/${threadId}`);
}

/** Reads the amount field; "invalid" becomes a readable error. */
function amountFrom(form: FormData, key: string): number | null | FormState {
  const cents = parseDollars(form.get(key));
  return cents === "invalid" ? { error: "the amount must be a dollar amount, like 200 or 250.50" } : cents;
}

export async function addNoteAction(_prev: FormState, form: FormData): Promise<FormState> {
  await requireAdminForAction();
  const applicationId = str(form, "applicationId");
  const state = toState(await program.addNote(applicationId, form.get("body")));
  if (state?.done) refresh(applicationId);
  return state;
}

export async function saveMilestoneAction(_prev: FormState, form: FormData): Promise<FormState> {
  await requireAdminForAction();
  const applicationId = str(form, "applicationId");
  const milestoneId = str(form, "milestoneId");
  const amount = amountFrom(form, "amount");
  if (amount !== null && typeof amount === "object") return amount;
  const input = { title: form.get("title"), goal: form.get("goal"), amountCents: amount };
  const result = milestoneId ? await program.editMilestone(milestoneId, input) : await program.addMilestone(applicationId, input);
  const state = toState(result);
  if (state?.done) refresh(applicationId);
  return state;
}

export async function markPaidAction(_prev: FormState, form: FormData): Promise<FormState> {
  await requireAdminForAction();
  const applicationId = str(form, "applicationId");
  const amount = amountFrom(form, "amount");
  if (amount !== null && typeof amount === "object") return amount;
  const state = toState(await program.markPaid(str(form, "milestoneId"), { amountCents: amount, note: form.get("note") }));
  if (state?.done) refresh(applicationId);
  return state;
}

const MILESTONE_STEPS = {
  hit: program.markHit,
  undo_hit: program.undoHit,
  undo_paid: program.undoPaid,
  delete: program.deleteMilestone,
} as const;

/** One-click milestone steps: hit, undo hit, undo paid, delete. */
export async function milestoneStepAction(_prev: FormState, form: FormData): Promise<FormState> {
  await requireAdminForAction();
  const step = str(form, "step") as keyof typeof MILESTONE_STEPS;
  if (!(step in MILESTONE_STEPS)) return { error: "unknown action" };
  const applicationId = str(form, "applicationId");
  const state = toState(await MILESTONE_STEPS[step](str(form, "milestoneId")));
  if (state?.done) refresh(applicationId);
  return state;
}

export async function adminReplyAction(_prev: FormState, form: FormData): Promise<FormState> {
  await requireAdminForAction();
  const applicationId = str(form, "applicationId");
  const threadId = str(form, "threadId");
  const state = toState(await program.replyAsAdmin(threadId, form.get("body")));
  if (state?.done) refresh(applicationId, threadId);
  return state;
}

export async function threadStepAction(_prev: FormState, form: FormData): Promise<FormState> {
  await requireAdminForAction();
  const applicationId = str(form, "applicationId");
  const threadId = str(form, "threadId");
  const step = str(form, "step");
  const result =
    step === "resolve"
      ? await program.resolveThread(threadId)
      : step === "reopen"
        ? await program.reopenThread(threadId)
        : step === "retry_slack"
          ? await program.retrySlack(str(form, "messageId"))
          : null;
  if (!result) return { error: "unknown action" };
  const state = toState(result);
  if (state?.done) refresh(applicationId, threadId);
  return state;
}
