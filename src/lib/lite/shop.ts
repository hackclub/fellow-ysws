import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import { db, type Db } from "@/db";
import { liteShopItems, liteShopOrders } from "@/db/schema";
import type { PostalAddress } from "@/lib/auth/providers";
import { loadUser } from "@/lib/auth/session";
import { decrypt, encrypt } from "@/lib/crypto";
import type { Tx } from "@/lib/locks";
import { cleanupScreenshot, prepareScreenshot } from "@/lib/screenshots/resolve";
import { screenshotUrl } from "@/lib/screenshots/store";
import { shippable } from "./address";
import { balanceOf } from "./balance";
import { parsePrice, parseStock } from "./coins";
import { assertLiteAdmin } from "./guards";
import { lockParticipant, orderBinding } from "./keys";
import { getParticipant } from "./participants";

// The Fellows Lite shop: where paid coins are spent. See openspec/changes/lite-city-shop.
// Spending never touches the paid ledger; an order that isn't refunded simply counts against it.

type Conn = Db | Tx;
type ItemRow = typeof liteShopItems.$inferSelect;
type OrderRow = typeof liteShopOrders.$inferSelect;

const uuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

// --- Items ---

export type ItemView = {
  id: string;
  name: string;
  description: string;
  imageUrl: string | null;
  /** Hundredths of a coin. */
  price: number;
  /** Units left; null is unlimited. */
  stock: number | null;
  onSale: boolean;
};

const itemView = (r: ItemRow): ItemView => ({
  id: r.id,
  name: r.name,
  description: r.description,
  imageUrl: screenshotUrl(r.imageKey),
  price: r.price,
  stock: r.stock,
  onSale: r.onSale,
});

/** What participants see: items on sale, newest first, narrowed by text in the name or description. */
export async function listShopItems(query = ""): Promise<ItemView[]> {
  const rows = await db().select().from(liteShopItems).where(eq(liteShopItems.onSale, true)).orderBy(desc(liteShopItems.createdAt), asc(liteShopItems.id));
  const q = query.trim().toLowerCase();
  return rows.filter((r) => !q || r.name.toLowerCase().includes(q) || r.description.toLowerCase().includes(q)).map(itemView);
}

/** One item, on sale or not, or null. */
export async function getShopItem(id: string, conn: Conn = db()): Promise<ItemView | null> {
  if (!uuid(id)) return null;
  const [row] = await conn.select().from(liteShopItems).where(eq(liteShopItems.id, id)).limit(1);
  return row ? itemView(row) : null;
}

/** Admin only. Every item, on sale first, newest first. */
export async function listAllItems(): Promise<ItemView[]> {
  await assertLiteAdmin();
  const rows = await db().select().from(liteShopItems).orderBy(desc(liteShopItems.onSale), desc(liteShopItems.createdAt), asc(liteShopItems.id));
  return rows.map(itemView);
}

export type ItemInput = { id?: string; name?: string; description?: string; price?: string; stock?: string };
export type ItemErrors = Partial<Record<"name" | "description" | "price" | "stock" | "picture" | "form", string>>;
export type SaveItemResult = { ok: true; id: string } | { ok: false; errors: ItemErrors };

const MAX_NAME = 80;
const MAX_DESCRIPTION = 600;

/** Admin only. Adds an item (on sale straight away), or edits the one named by `input.id`. */
export async function saveShopItem(input: ItemInput, picture: File | null, now: Date = new Date()): Promise<SaveItemResult> {
  const admin = await assertLiteAdmin();
  const name = (input.name ?? "").trim();
  const description = (input.description ?? "").trim();
  const price = parsePrice(input.price ?? "");
  const stock = parseStock(input.stock ?? "");
  const errors: ItemErrors = {};
  if (!name) errors.name = "give the item a name";
  else if (name.length > MAX_NAME) errors.name = `keep the name under ${MAX_NAME} characters`;
  if (description.length > MAX_DESCRIPTION) errors.description = `keep the description under ${MAX_DESCRIPTION} characters`;
  if (price === null) errors.price = "enter a price in alt coins above zero, like 25 or 12.50";
  if (!stock.ok) errors.stock = "enter how many are left as a whole number, or leave it blank for unlimited";
  if (input.id !== undefined && !uuid(input.id)) errors.form = "that item doesn't exist";
  if (Object.keys(errors).length || price === null || !stock.ok) return { ok: false, errors };

  // A picture is optional. With no store configured an item can still be saved without one.
  const prepared = picture ? await prepareScreenshot(picture) : { ok: true as const, uploaded: null };
  if (!prepared.ok) return { ok: false, errors: { picture: prepared.error } };

  return cleanupScreenshot(prepared.uploaded, async (): Promise<SaveItemResult> => {
    if (input.id) {
      const updated = await db()
        .update(liteShopItems)
        .set({ name, description, price, stock: stock.stock, updatedAt: now, ...(prepared.uploaded ? { imageKey: prepared.uploaded } : {}) })
        .where(eq(liteShopItems.id, input.id))
        .returning({ id: liteShopItems.id });
      return updated.length ? { ok: true, id: input.id } : { ok: false, errors: { form: "that item doesn't exist" } };
    }
    const id = randomUUID();
    await db().insert(liteShopItems).values({ id, name, description, price, stock: stock.stock, imageKey: prepared.uploaded, createdByUserId: admin.id, createdAt: now, updatedAt: now });
    return { ok: true, id };
  });
}

/** Admin only. Takes an item off sale or puts it back. It is never deleted, so its orders keep reading. */
export async function setItemOnSale(id: string, onSale: boolean, now: Date = new Date()): Promise<boolean> {
  await assertLiteAdmin();
  if (!uuid(id)) return false;
  const updated = await db().update(liteShopItems).set({ onSale, updatedAt: now }).where(eq(liteShopItems.id, id)).returning({ id: liteShopItems.id });
  return updated.length > 0;
}

// --- Buying ---

/** The most of one item a single order can hold. */
export const MAX_QUANTITY = 10;

/** How many of an item this buyer could order right now: what stock, their coins and the cap all allow. Zero when they can't afford one. */
export function buyable(item: { price: number; stock: number | null }, balance: number): number {
  return Math.max(0, Math.min(MAX_QUANTITY, item.stock ?? MAX_QUANTITY, Math.floor(balance / item.price)));
}

export type PurchaseInput = {
  itemId: string;
  /** The price of one, as the buyer was shown it on the confirmation page, in hundredths. */
  shownPrice: number;
  /** How many to buy. One when left out. */
  quantity?: number;
  /** The address Hack Club Auth returned during this checkout. */
  address: PostalAddress | null;
  /** Made once per checkout: a second purchase with the same token returns the first order. */
  token: string;
};

export type PurchaseResult =
  | { ok: true; orderId: string }
  | { ok: false; reason: "not_participant" | "no_address" | "gone" | "removed" | "out_of_stock" }
  | { ok: false; reason: "price_changed"; price: number }
  | { ok: false; reason: "too_many"; left: number }
  | { ok: false; reason: "short"; short: number };

/**
 * Buys one or more of an item with paid coins, as one order. Runs under the participant's lock, so however many
 * purchases arrive at once the balance is rechecked for each and can't be overspent; the item row is
 * locked too, so the last unit of stock is sold once. `price` on the order is the total paid.
 */
export async function placeOrder(user: { id: string }, input: PurchaseInput, now: Date = new Date()): Promise<PurchaseResult> {
  if (!(await getParticipant(user.id))) return { ok: false, reason: "not_participant" };
  if (!shippable(input.address)) return { ok: false, reason: "no_address" };
  const address = input.address;
  if (!uuid(input.itemId) || !input.token) return { ok: false, reason: "gone" };
  const quantity = input.quantity ?? 1;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) return { ok: false, reason: "gone" };

  return db().transaction(async (tx): Promise<PurchaseResult> => {
    await lockParticipant(tx, user.id);
    const [again] = await tx.select().from(liteShopOrders).where(eq(liteShopOrders.checkoutToken, input.token)).limit(1);
    if (again) return again.userId === user.id ? { ok: true, orderId: again.id } : { ok: false, reason: "gone" };

    const [item] = await tx.select().from(liteShopItems).where(eq(liteShopItems.id, input.itemId)).for("update").limit(1);
    if (!item) return { ok: false, reason: "gone" };
    if (!item.onSale) return { ok: false, reason: "removed" };
    if (item.price !== input.shownPrice) return { ok: false, reason: "price_changed", price: item.price };
    if (item.stock !== null && item.stock <= 0) return { ok: false, reason: "out_of_stock" };
    if (item.stock !== null && item.stock < quantity) return { ok: false, reason: "too_many", left: item.stock };
    const total = item.price * quantity;
    const balance = await balanceOf(tx, user.id);
    if (balance < total) return { ok: false, reason: "short", short: total - balance };

    if (item.stock !== null) await tx.update(liteShopItems).set({ stock: item.stock - quantity }).where(eq(liteShopItems.id, item.id));
    const id = randomUUID();
    await tx.insert(liteShopOrders).values({
      id,
      userId: user.id,
      itemId: item.id,
      itemName: item.name,
      price: total,
      quantity,
      addressEnc: encrypt(address, orderBinding(id)),
      checkoutToken: input.token,
      createdAt: now,
    });
    return { ok: true, orderId: id };
  });
}

// --- Orders ---

export type OrderStatus = OrderRow["status"];
const ORDER_STATUSES: readonly OrderStatus[] = ["waiting", "fulfilled", "refunded"];
export const isOrderStatus = (v: unknown): v is OrderStatus => ORDER_STATUSES.includes(v as OrderStatus);
export const ORDER_LABEL: Record<OrderStatus, string> = { waiting: "Waiting", fulfilled: "Fulfilled", refunded: "Refunded" };

export type OrderView = {
  id: string;
  itemId: string;
  itemName: string;
  /** What was paid for the whole order, in hundredths. */
  price: number;
  /** How many of the item the order is for. */
  quantity: number;
  status: OrderStatus;
  address: PostalAddress;
  createdAt: Date;
  fulfilledAt: Date | null;
  refundedAt: Date | null;
};

const orderView = (r: OrderRow): OrderView => ({
  id: r.id,
  itemId: r.itemId,
  itemName: r.itemName,
  price: r.price,
  quantity: r.quantity,
  status: r.status,
  address: decrypt<PostalAddress>(r.addressEnc, orderBinding(r.id)),
  createdAt: r.createdAt,
  fulfilledAt: r.fulfilledAt,
  refundedAt: r.refundedAt,
});

/** The buyer's own orders, newest first. */
export async function myOrders(userId: string): Promise<OrderView[]> {
  const rows = await db().select().from(liteShopOrders).where(eq(liteShopOrders.userId, userId)).orderBy(desc(liteShopOrders.createdAt));
  return rows.map(orderView);
}

/** One of the buyer's own orders. Someone else's order, or none, is null. */
export async function myOrder(userId: string, orderId: string): Promise<OrderView | null> {
  if (!uuid(orderId)) return null;
  const [row] = await db()
    .select()
    .from(liteShopOrders)
    .where(and(eq(liteShopOrders.id, orderId), eq(liteShopOrders.userId, userId)))
    .limit(1);
  return row ? orderView(row) : null;
}

export type AdminOrderView = OrderView & { buyerId: string; buyerName: string; fulfilledBy: string | null; refundedBy: string | null };

async function names(ids: (string | null)[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const id of new Set(ids.filter((v): v is string => !!v))) out.set(id, (await loadUser(id))?.name ?? "(no name)");
  return out;
}

const adminView = (r: OrderRow, who: Map<string, string>): AdminOrderView => ({
  ...orderView(r),
  buyerId: r.userId,
  buyerName: who.get(r.userId)!,
  fulfilledBy: r.fulfilledByUserId ? who.get(r.fulfilledByUserId)! : null,
  refundedBy: r.refundedByUserId ? who.get(r.refundedByUserId)! : null,
});

/** Admin only. Every order, oldest first, optionally only those with one status. */
export async function listOrders(status?: OrderStatus): Promise<AdminOrderView[]> {
  await assertLiteAdmin();
  const rows = await db()
    .select()
    .from(liteShopOrders)
    .where(status ? eq(liteShopOrders.status, status) : undefined)
    .orderBy(asc(liteShopOrders.createdAt), asc(liteShopOrders.id));
  const who = await names(rows.flatMap((r) => [r.userId, r.fulfilledByUserId, r.refundedByUserId]));
  return rows.map((r) => adminView(r, who));
}

/** Admin only. One order with its buyer and address, or null. */
export async function getOrder(orderId: string): Promise<AdminOrderView | null> {
  await assertLiteAdmin();
  if (!uuid(orderId)) return null;
  const [row] = await db().select().from(liteShopOrders).where(eq(liteShopOrders.id, orderId)).limit(1);
  return row ? adminView(row, await names([row.userId, row.fulfilledByUserId, row.refundedByUserId])) : null;
}

export type OrderActionResult = { ok: true } | { ok: false; error: string };

/** Admin only. Marks a waiting order as sent. */
export async function fulfilOrder(orderId: string, now: Date = new Date()): Promise<OrderActionResult> {
  const admin = await assertLiteAdmin();
  if (!uuid(orderId)) return { ok: false, error: "that order doesn't exist" };
  const updated = await db()
    .update(liteShopOrders)
    .set({ status: "fulfilled", fulfilledAt: now, fulfilledByUserId: admin.id })
    .where(and(eq(liteShopOrders.id, orderId), eq(liteShopOrders.status, "waiting")))
    .returning({ id: liteShopOrders.id });
  return updated.length ? { ok: true } : { ok: false, error: "only a waiting order can be marked fulfilled" };
}

/**
 * Admin only. Refunds a waiting or fulfilled order, once: the price paid stops counting against the
 * buyer's balance, and a counted item gets its units back.
 */
export async function refundOrder(orderId: string, now: Date = new Date()): Promise<OrderActionResult> {
  const admin = await assertLiteAdmin();
  if (!uuid(orderId)) return { ok: false, error: "that order doesn't exist" };
  return db().transaction(async (tx): Promise<OrderActionResult> => {
    const refunded = await tx
      .update(liteShopOrders)
      .set({ status: "refunded", refundedAt: now, refundedByUserId: admin.id })
      .where(and(eq(liteShopOrders.id, orderId), ne(liteShopOrders.status, "refunded")))
      .returning({ itemId: liteShopOrders.itemId, quantity: liteShopOrders.quantity });
    if (!refunded.length) return { ok: false, error: "that order doesn't exist or was already refunded" };
    await tx
      .update(liteShopItems)
      .set({ stock: sql`${liteShopItems.stock} + ${refunded[0].quantity}` })
      .where(and(eq(liteShopItems.id, refunded[0].itemId), sql`${liteShopItems.stock} IS NOT NULL`));
    return { ok: true };
  });
}
