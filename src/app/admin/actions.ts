"use server";

import { revalidatePath } from "next/cache";
import { decide, type Decision } from "@/lib/admin/service";
import { syncReviewsToAirtable } from "@/lib/airtable/sync";
import { requireAdminForAction } from "@/lib/auth/guards";
import { decideShip } from "@/lib/prototypes/admin";

export type DecideState = { error?: string; done?: boolean } | null;

const MESSAGES = {
  note_required: "write a note to the applicant — it's required for this decision",
  justification_required: "write a justification — it's required for this decision",
  already_decided: "this application was already decided",
  not_found: "this application no longer exists",
  bad_ban_target: "the person to ban has to be on this application",
  wrong_round: "that decision isn't available at this stage of the review",
} as const;

export async function decideAction(_prev: DecideState, form: FormData): Promise<DecideState> {
  await requireAdminForAction();
  const id = String(form.get("id") ?? "");
  const decision = String(form.get("decision") ?? "") as Decision;
  if (!["approve", "select", "reject_cut", "reject_malformed", "reject_fraud"].includes(decision)) return { error: "pick a decision" };
  const ban = form.get("banUserId");
  const result = await decide(
    id,
    decision,
    String(form.get("note") ?? ""),
    String(form.get("justification") ?? ""),
    decision === "reject_fraud" && typeof ban === "string" && ban ? ban : null,
  );
  if (!result.ok) return { error: MESSAGES[result.error] };
  revalidatePath(`/admin/applications/${id}`);
  revalidatePath("/admin");
  return { done: true };
}

export type SyncState = { message: string; tone: "ok" | "error" } | null;

export async function syncAirtableAction(_prev: SyncState, form: FormData): Promise<SyncState> {
  await requireAdminForAction();
  const r = await syncReviewsToAirtable({ resync: form.get("mode") === "resync" });
  revalidatePath("/admin");
  if (!r.ok) {
    return {
      tone: "error",
      message: r.reason === "busy" ? "a sync is already running. try again in a moment." : "airtable isn't set up on this server.",
    };
  }
  const held = r.missingAddress
    ? `${r.missingAddress} held back: no mailing address from Hack Club Auth yet. they'll sync once the applicant signs in again with an address.`
    : null;
  if (r.synced === 0 && r.failed === 0) {
    return held ? { tone: "error", message: `nothing synced. ${held}` } : { tone: "ok", message: "nothing to sync. airtable is up to date." };
  }
  const parts = [`synced ${r.synced} review${r.synced === 1 ? "" : "s"} to airtable.`];
  if (r.failed) parts.push(`${r.failed} failed: ${r.errors.join("; ")}`);
  if (held) parts.push(held);
  return { tone: r.failed || held ? "error" : "ok", message: parts.join(" ") };
}

export type ShipDecideState = { error?: string; done?: boolean } | null;

const SHIP_MESSAGES = {
  message_required: "write a message to the team — it's required to ask for changes or reject",
  justification_required: "write a justification — it's required to approve",
  already_decided: "this ship was already reviewed",
  not_found: "this ship no longer exists",
} as const;

export async function decideShipAction(_prev: ShipDecideState, form: FormData): Promise<ShipDecideState> {
  await requireAdminForAction();
  const id = String(form.get("id") ?? "");
  const decision = String(form.get("decision") ?? "");
  if (decision !== "approve" && decision !== "needs_changes" && decision !== "reject") return { error: "pick a decision" };
  const r = await decideShip(id, decision, String(form.get("message") ?? ""), String(form.get("justification") ?? ""));
  if (!r.ok) return { error: SHIP_MESSAGES[r.error] };
  revalidatePath(`/admin/ships/${id}`);
  revalidatePath("/admin");
  return { done: true };
}
