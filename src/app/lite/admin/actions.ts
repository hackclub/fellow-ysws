"use server";

import { redirect } from "next/navigation";
import { ForbiddenError } from "@/lib/auth/guards";
import { markBusinessReviewed, resendToAri, strikeLapseEntry } from "@/lib/lite/admin";
import { setParticipantTimezone } from "@/lib/lite/participants";
import { setRate } from "@/lib/lite/rates";
import { fulfilOrder, refundOrder, saveShopItem, setItemOnSale, type ItemErrors } from "@/lib/lite/shop";
import { screenshotFromForm } from "@/lib/screenshots/upload";

// Server actions for Lite admins. Each data function asserts admin itself; a non-admin gets an error, never data.
// None of them decides a ship: Ari does, through /api/webhooks/ari.

const str = (form: FormData, key: string) => {
  const v = form.get(key);
  return typeof v === "string" ? v : "";
};
const FORBIDDEN = "you're not signed in as an admin";

export async function strikeLapseAction(form: FormData) {
  const shipId = str(form, "shipId");
  let ok = false;
  try {
    ok = await strikeLapseEntry(str(form, "entryId"), str(form, "struck") === "1");
  } catch (e) {
    if (!(e instanceof ForbiddenError)) throw e;
  }
  redirect(`/admin/ships/${shipId}${ok ? "" : "?strike=refused"}`);
}

/** Marks a ship's business time reviewed, which pays it once Ari has approved the ship. */
export async function markBusinessReviewedAction(form: FormData) {
  const shipId = str(form, "shipId");
  let ok = false;
  try {
    ok = (await markBusinessReviewed(shipId)).ok;
  } catch (e) {
    if (!(e instanceof ForbiddenError)) throw e;
  }
  redirect(`/admin/ships/${shipId}?business=${ok ? "reviewed" : "refused"}`);
}

/** Sends a ship under review to Ari again. */
export async function resendToAriAction(form: FormData) {
  const shipId = str(form, "shipId");
  let result = "skipped";
  try {
    result = await resendToAri(shipId);
  } catch (e) {
    if (!(e instanceof ForbiddenError)) throw e;
  }
  redirect(`/admin/ships/${shipId}?ari=${result}`);
}

export type RateState = { error: string } | null;

export async function setRateAction(_prev: RateState, form: FormData): Promise<RateState> {
  try {
    const r = await setRate(str(form, "rate"));
    if (!r.ok) return { error: r.error };
  } catch (e) {
    if (e instanceof ForbiddenError) return { error: FORBIDDEN };
    throw e;
  }
  redirect("/admin/rate?saved=1");
}

export async function setTimezoneAction(_prev: RateState, form: FormData): Promise<RateState> {
  const userId = str(form, "userId");
  try {
    const r = await setParticipantTimezone(userId, str(form, "timezone"));
    if (!r.ok) return { error: r.error };
  } catch (e) {
    if (e instanceof ForbiddenError) return { error: FORBIDDEN };
    throw e;
  }
  redirect(`/admin/participants/${userId}?saved=1`);
}

export type ItemState = { errors: ItemErrors } | null;

/** Adds a shop item, or edits the one named by the form's `id`. */
export async function saveItemAction(_prev: ItemState, form: FormData): Promise<ItemState> {
  const id = str(form, "id") || undefined;
  try {
    const r = await saveShopItem(
      { id, name: str(form, "name"), description: str(form, "description"), price: str(form, "price"), stock: str(form, "stock") },
      screenshotFromForm(form),
    );
    if (!r.ok) return { errors: r.errors };
  } catch (e) {
    if (e instanceof ForbiddenError) return { errors: { form: FORBIDDEN } };
    throw e;
  }
  redirect(`/admin/shop?saved=${id ? "edited" : "added"}`);
}

export async function setItemOnSaleAction(form: FormData) {
  let ok = false;
  try {
    ok = await setItemOnSale(str(form, "itemId"), str(form, "onSale") === "1");
  } catch (e) {
    if (!(e instanceof ForbiddenError)) throw e;
  }
  redirect(`/admin/shop${ok ? `?saved=${str(form, "onSale") === "1" ? "restored" : "removed"}` : "?saved=refused"}`);
}

async function orderAction(form: FormData, run: (orderId: string) => Promise<{ ok: true } | { ok: false; error: string }>, done: string) {
  const orderId = str(form, "orderId");
  let ok = false;
  try {
    ok = (await run(orderId)).ok;
  } catch (e) {
    if (!(e instanceof ForbiddenError)) throw e;
  }
  redirect(`/admin/orders/${orderId}?${ok ? `done=${done}` : "done=refused"}`);
}

export async function fulfilOrderAction(form: FormData) {
  await orderAction(form, fulfilOrder, "fulfilled");
}

export async function refundOrderAction(form: FormData) {
  await orderAction(form, refundOrder, "refunded");
}
