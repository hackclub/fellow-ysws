"use server";

import { redirect } from "next/navigation";
import { clearCheckout, readCheckout } from "@/lib/lite/checkout";
import { liteActionUser } from "@/lib/lite/guards";
import { placeOrder } from "@/lib/lite/shop";

// The one thing a participant does in the shop that changes anything: confirming a purchase.
// Redirect paths are as the Lite host serves them.

/**
 * Confirms the checkout held in the sealed cookie. The address comes from that cookie (so from Hack
 * Club Auth), never from the form; the form only says which item, how many, and what price the buyer was shown.
 */
export async function confirmPurchaseAction(form: FormData) {
  const user = await liteActionUser();
  if (!user) redirect(`/auth/start?next=${encodeURIComponent("/shop")}`);
  const itemId = String(form.get("itemId") ?? "");
  const checkout = await readCheckout();
  if (!checkout || checkout.userId !== user.id || checkout.itemId !== itemId) redirect("/shop?checkout=expired");

  const r = await placeOrder(user, { itemId, shownPrice: Number(form.get("price")), quantity: Number(form.get("quantity") ?? 1), address: checkout.address, token: checkout.token });
  if (r.ok) {
    await clearCheckout();
    redirect(`/shop/orders?ordered=${r.orderId}`);
  }
  // A changed price or a short balance can be put right on the confirmation page; the rest can't.
  if (r.reason === "price_changed") redirect(`/shop/${itemId}/confirm?refused=price`);
  if (r.reason === "short") redirect(`/shop/${itemId}/confirm?refused=short`);
  if (r.reason === "too_many") redirect(`/shop/${itemId}/confirm?refused=stock`);
  await clearCheckout();
  redirect(`/shop?checkout=${r.reason === "out_of_stock" ? "sold-out" : r.reason === "no_address" ? "no-address" : "removed"}`);
}
