import { redirect } from "next/navigation";
import { db } from "@/db";
import { getCurrentUser } from "@/lib/auth/session";
import { startLiteCheckout } from "@/lib/lite/auth";
import { balanceOf } from "@/lib/lite/balance";
import { requireLite } from "@/lib/lite/config";
import { getParticipant } from "@/lib/lite/participants";
import { getShopItem } from "@/lib/lite/shop";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Starts a checkout: checks the item can be bought by this person, then sends them through Hack
 * Club Auth to fetch their current address. Nothing is spent here.
 */
export async function GET(_req: Request, ctx: Ctx) {
  requireLite();
  const { id } = await ctx.params;
  const here = `/shop/${id}/buy`;
  const user = await getCurrentUser();
  if (!user) redirect(`/auth/start?next=${encodeURIComponent(here)}`);
  if (!(await getParticipant(user.id))) redirect(`/join?next=${encodeURIComponent("/shop")}`);
  const item = await getShopItem(id);
  if (!item || !item.onSale) redirect("/shop?checkout=removed");
  if (item.stock !== null && item.stock <= 0) redirect("/shop?checkout=sold-out");
  if ((await balanceOf(db(), user.id)) < item.price) redirect("/shop?checkout=short");
  redirect(await startLiteCheckout(item.id));
}
