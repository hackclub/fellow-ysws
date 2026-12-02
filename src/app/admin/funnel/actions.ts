"use server";

import { revalidatePath } from "next/cache";
import { requireAdminForAction } from "@/lib/auth/guards";
import { createCampaign, previewCampaign, type CampaignInput, type CampaignPreview } from "@/lib/outreach/campaigns";
import { isSegment } from "@/lib/outreach/segments";

export type PreviewState = { preview: CampaignPreview; key: string } | { error: string } | null;
export type SendState = { ok: true; message: string } | { ok: false; message: string } | null;

const isoDay = (v: FormDataEntryValue | null) => {
  const s = typeof v === "string" ? v : "";
  return /^\d{4}-\d{2}-\d{2}T/.test(s) && !Number.isNaN(Date.parse(s)) ? new Date(s) : null;
};

/** The form's choices, or an error. `key` lets the page tell whether a preview is still current. */
function readInput(form: FormData): { input: CampaignInput; key: string } | { error: string } {
  const segment = form.get("segment");
  if (!isSegment(segment)) return { error: "Pick a segment." };
  const useRange = form.get("useRange") === "on";
  const from = useRange ? isoDay(form.get("from")) : null;
  const to = useRange ? isoDay(form.get("to")) : null;
  if (useRange && (!from || !to)) return { error: "That date range isn't valid." };
  // Browsers submit textarea line breaks as \r\n; store and send plain \n.
  const template = String(form.get("template") ?? "").replace(/\r\n?/g, "\n");
  // The client computes this key from its own state and we echo it back, so the comparison
  // can't drift from how the form serializes (line endings, date formats).
  const key = String(form.get("previewKey") ?? "");
  return { input: { segment, from, to, template }, key };
}

export async function previewCampaignAction(_prev: PreviewState, form: FormData): Promise<PreviewState> {
  await requireAdminForAction();
  const read = readInput(form);
  if ("error" in read) return read;
  return { preview: await previewCampaign(read.input), key: read.key };
}

export async function sendCampaignAction(_prev: SendState, form: FormData): Promise<SendState> {
  await requireAdminForAction();
  const read = readInput(form);
  if ("error" in read) return { ok: false, message: read.error };
  const r = await createCampaign({ ...read.input, id: String(form.get("campaignId") ?? "") });
  if (!r.ok) return { ok: false, message: r.error };
  revalidatePath("/admin/funnel");
  return {
    ok: true,
    message: r.duplicate
      ? `Already sent: ${r.queued} DM${r.queued === 1 ? "" : "s"} queued for this campaign.`
      : `Queued ${r.queued} DM${r.queued === 1 ? "" : "s"}. They go out about one a second.`,
  };
}
