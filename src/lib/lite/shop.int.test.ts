import { screenshotStore } from "../../../test/fake-screenshots";
import { screenshotFixture } from "../../../test/screenshot-fixture";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb, db } from "@/db";
import { aidClaims, applications, liteLedger, liteProjects, liteShips, liteShopItems, liteShopOrders, teams } from "@/db/schema";
import { jar } from "../../../test/cookie-jar";
import { resetDb } from "../../../test/db";
import { makeUser, signInAsAdmin, testAddress } from "../../../test/factories";
import { fake, installFakeProviders } from "../../../test/fake-providers";

process.env.LITE_APP_URL = "http://lite.localhost:3000";
process.env.HACKCLUB_AUTH_EXTRA_SCOPES = "";

vi.mock("next/headers", async () => (await import("../../../test/cookie-jar")).nextHeadersMock());
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const { resetEnvCache } = await import("@/lib/env");
resetEnvCache();
const { createSession } = await import("@/lib/auth/session");
const { ForbiddenError } = await import("@/lib/auth/guards");
const auth = await import("./auth");
const { readCheckout } = await import("./checkout");
const { getParticipant, joinLite } = await import("./participants");
const { loadState } = await import("./state");
const { balanceOf } = await import("./balance");
const shop = await import("./shop");

const ADDRESS = testAddress;
const MOCK_CLAIM = { street_address: "15 Falls Rd", locality: "Shelburne", region: "VT", postal_code: "05482", country: "US" };

beforeEach(async () => {
  await resetDb();
  jar.clear();
  fake.reset();
  installFakeProviders();
  screenshotStore.putScreenshot.mockClear();
  screenshotStore.deleteScreenshot.mockClear();
});
afterAll(closeDb);

type Person = { id: string; hcId: string };

async function participant(): Promise<Person> {
  const u = await makeUser();
  expect(await joinLite(u, "UTC")).toEqual({ ok: true });
  return u;
}

let day = 0;
/** Pays coins (in hundredths) into someone's balance the way an approved ship does: one ledger day. */
async function pay(p: Person, coins: number) {
  const projectId = randomUUID();
  const shipId = randomUUID();
  await db().insert(liteProjects).values({ id: projectId, userId: p.id, slug: `s-${projectId}`, nameEnc: "x", descriptionEnc: "x", hackatimeProjectEnc: "x", hackatimeIdEnc: "x", hackatimeKey: projectId });
  await db().insert(liteShips).values({ id: shipId, projectId, number: 1, status: "approved", contentEnc: "x" });
  const d = `2026-11-${String((day++ % 28) + 1).padStart(2, "0")}`;
  await db().insert(liteLedger).values({ userId: p.id, projectId, shipId, day: d, hackatimeSeconds: 3600, lapseSeconds: 0, rate: coins, multiplier: 100, coins });
}

/** Adds an item as the admin. Leaves the admin signed in on the jar. */
async function item(over: Partial<{ name: string; description: string; price: string; stock: string }> = {}) {
  if (!adminId) adminId = (await signInAsAdmin()).id;
  else await createSession(adminId);
  const r = await shop.saveShopItem({ name: "Sticker pack", description: "ten vinyl stickers", price: "40", stock: "", ...over }, null);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.id;
}
let adminId: string | null = null;
beforeEach(() => {
  adminId = null;
});

let n = 0;
const buy = (p: Person, itemId: string, over: Partial<{ shownPrice: number; quantity: number; token: string; address: typeof ADDRESS | null }> = {}) =>
  shop.placeOrder(p, { itemId, shownPrice: 4000, address: ADDRESS, token: `tok-${++n}`, ...over });

const orders = () => db().select().from(liteShopOrders).orderBy(liteShopOrders.createdAt);
const itemRow = async (id: string) => (await db().select().from(liteShopItems).where(eq(liteShopItems.id, id)))[0];

describe("the spendable balance", () => {
  it("is the paid alt coins when nothing has been bought, and never counts pending alt coins", async () => {
    const p = await participant();
    expect(await balanceOf(db(), p.id)).toBe(0);
    await pay(p, 10_000);
    expect(await balanceOf(db(), p.id)).toBe(10_000);
    // The dashboard, project pages and admin pages all read the balance from the state.
    expect((await loadState(db(), (await getParticipant(p.id))!)).balance).toBe(10_000);
  });

  it("falls by an order's price and comes back when the order is refunded", async () => {
    const p = await participant();
    await pay(p, 10_000);
    const id = await item();
    const r = await buy(p, id);
    expect(r.ok).toBe(true);
    expect(await balanceOf(db(), p.id)).toBe(6_000);
    expect((await loadState(db(), (await getParticipant(p.id))!)).balance).toBe(6_000);

    expect(await shop.refundOrder((await orders())[0].id)).toEqual({ ok: true });
    expect(await balanceOf(db(), p.id)).toBe(10_000);
    expect((await loadState(db(), (await getParticipant(p.id))!)).balance).toBe(10_000);
  });

  it("is each person's own", async () => {
    const [a, b] = [await participant(), await participant()];
    await pay(a, 5_000);
    await pay(b, 9_000);
    expect((await buy(b, await item())).ok).toBe(true);
    expect(await balanceOf(db(), a.id)).toBe(5_000);
    expect(await balanceOf(db(), b.id)).toBe(5_000);
  });
});

describe("items", () => {
  it("lets an admin add an item, on sale straight away with unlimited stock", async () => {
    await signInAsAdmin();
    const r = await shop.saveShopItem({ name: " Sticker pack ", description: "ten vinyl stickers", price: "25", stock: "" }, null);
    expect(r.ok).toBe(true);
    expect(await shop.listShopItems()).toEqual([
      { id: (r as { id: string }).id, name: "Sticker pack", description: "ten vinyl stickers", imageUrl: null, price: 2500, stock: null, onSale: true },
    ]);
  });

  it("stores a picture through the screenshot store, and removes it again if the item isn't saved", async () => {
    await signInAsAdmin();
    const r = await shop.saveShopItem({ name: "Poster", price: "12.50", stock: "3" }, screenshotFixture());
    expect(r.ok).toBe(true);
    expect(screenshotStore.putScreenshot).toHaveBeenCalledTimes(1);
    const [row] = await db().select().from(liteShopItems);
    expect(row).toMatchObject({ price: 1250, stock: 3 });
    expect(row.imageKey).toMatch(/^screenshots\//);

    // Editing an item that doesn't exist uploads, fails, and cleans up after itself.
    const missing = await shop.saveShopItem({ id: randomUUID(), name: "Ghost", price: "1" }, screenshotFixture());
    expect(missing).toEqual({ ok: false, errors: { form: "that item doesn't exist" } });
    expect(screenshotStore.deleteScreenshot).toHaveBeenCalledTimes(1);
  });

  it("refuses a missing name and a price that is zero, negative or not a number", async () => {
    await signInAsAdmin();
    for (const price of ["0", "-5", "free", "", "1.234"]) {
      const r = await shop.saveShopItem({ name: "Thing", price }, null);
      expect(r, price).toMatchObject({ ok: false, errors: { price: expect.stringContaining("above zero") } });
    }
    expect(await shop.saveShopItem({ name: "  ", price: "5" }, null)).toMatchObject({ ok: false, errors: { name: "give the item a name" } });
    expect(await shop.saveShopItem({ name: "Thing", price: "5", stock: "lots" }, null)).toMatchObject({ ok: false, errors: { stock: expect.any(String) } });
    expect(await db().select().from(liteShopItems)).toHaveLength(0);
  });

  it("refuses every admin function to someone who isn't an admin, and saves nothing", async () => {
    const p = await participant();
    await createSession(p.id);
    await expect(shop.saveShopItem({ name: "Thing", price: "5" }, null)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(shop.listAllItems()).rejects.toBeInstanceOf(ForbiddenError);
    await expect(shop.setItemOnSale(randomUUID(), false)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(shop.listOrders()).rejects.toBeInstanceOf(ForbiddenError);
    await expect(shop.getOrder(randomUUID())).rejects.toBeInstanceOf(ForbiddenError);
    await expect(shop.fulfilOrder(randomUUID())).rejects.toBeInstanceOf(ForbiddenError);
    await expect(shop.refundOrder(randomUUID())).rejects.toBeInstanceOf(ForbiddenError);
    jar.clear();
    await expect(shop.saveShopItem({ name: "Thing", price: "5" }, null)).rejects.toBeInstanceOf(ForbiddenError);
    expect(await db().select().from(liteShopItems)).toHaveLength(0);
  });

  it("edits an item without touching what was already bought", async () => {
    const p = await participant();
    await pay(p, 10_000);
    const id = await item();
    expect((await buy(p, id)).ok).toBe(true);
    expect(await shop.saveShopItem({ id, name: "Sticker mega pack", description: "twenty", price: "60", stock: "5" }, null)).toEqual({ ok: true, id });
    expect(await shop.getShopItem(id)).toMatchObject({ name: "Sticker mega pack", price: 6000, stock: 5 });
    expect((await shop.myOrders(p.id))[0]).toMatchObject({ itemName: "Sticker pack", price: 4000 });
    expect(await balanceOf(db(), p.id)).toBe(6_000);
  });

  it("takes an item off sale without deleting it or its orders, and puts it back as it was", async () => {
    const p = await participant();
    await pay(p, 10_000);
    const id = await item();
    expect((await buy(p, id)).ok).toBe(true);
    expect((await buy(p, id)).ok).toBe(true);

    expect(await shop.setItemOnSale(id, false)).toBe(true);
    expect(await shop.listShopItems()).toEqual([]);
    expect(await buy(p, id)).toEqual({ ok: false, reason: "removed" });
    expect((await shop.myOrders(p.id)).map((o) => o.itemName)).toEqual(["Sticker pack", "Sticker pack"]);
    expect((await shop.listAllItems()).map((i) => [i.name, i.onSale])).toEqual([["Sticker pack", false]]);

    expect(await shop.setItemOnSale(id, true)).toBe(true);
    expect(await shop.listShopItems()).toMatchObject([{ id, name: "Sticker pack", description: "ten vinyl stickers", price: 4000 }]);
    expect(await shop.setItemOnSale(randomUUID(), false)).toBe(false);
  });

  it("searches names and descriptions, ignoring case, and only among items on sale", async () => {
    const stickers = await item();
    await item({ name: "Soldering iron", description: "USB-C, heats in 8 seconds" });
    const hidden = await item({ name: "Sticker roll", description: "retired" });
    await shop.setItemOnSale(hidden, false);
    expect((await shop.listShopItems("STICKER")).map((i) => i.id)).toEqual([stickers]);
    expect((await shop.listShopItems("usb-c")).map((i) => i.name)).toEqual(["Soldering iron"]);
    expect(await shop.listShopItems("hoverboard")).toEqual([]);
    expect(await shop.listShopItems("  ")).toHaveLength(2);
  });
});

describe("buying", () => {
  it("creates an order at the item's price and keeps what was bought", async () => {
    const p = await participant();
    await pay(p, 6_000);
    const id = await item();
    const r = await buy(p, id);
    expect(r).toEqual({ ok: true, orderId: expect.any(String) });
    expect(await balanceOf(db(), p.id)).toBe(2_000);
    expect(await shop.myOrders(p.id)).toMatchObject([{ itemId: id, itemName: "Sticker pack", price: 4000, status: "waiting", address: ADDRESS, fulfilledAt: null, refundedAt: null }]);
  });

  it("refuses when there aren't enough alt coins and says how many are missing", async () => {
    const p = await participant();
    await pay(p, 3_000);
    expect(await buy(p, await item())).toEqual({ ok: false, reason: "short", short: 1_000 });
    expect(await orders()).toHaveLength(0);
    expect(await balanceOf(db(), p.id)).toBe(3_000);
  });

  it("doesn't count pending alt coins", async () => {
    const p = await participant();
    await pay(p, 1_000);
    // Unpaid work is in lite_days, not the ledger: a participant with lots of it still can't spend it.
    const projectId = (await db().select().from(liteProjects))[0].id;
    await db().execute(`INSERT INTO lite_days (project_id, day, hackatime_seconds) VALUES ('${projectId}', '2026-12-10', 80000)`);
    expect(await buy(p, await item())).toEqual({ ok: false, reason: "short", short: 3_000 });
  });

  it("refuses someone who hasn't joined, and an order with no usable address", async () => {
    const outsider = await makeUser();
    const id = await item();
    expect(await buy(outsider, id)).toEqual({ ok: false, reason: "not_participant" });
    const p = await participant();
    await pay(p, 10_000);
    expect(await buy(p, id, { address: null })).toEqual({ ok: false, reason: "no_address" });
    expect(await buy(p, id, { address: { ...ADDRESS, postalCode: null as unknown as string } })).toEqual({ ok: false, reason: "no_address" });
    expect(await orders()).toHaveLength(0);
  });

  it("refuses an item removed from sale, a changed price, and an item that doesn't exist", async () => {
    const p = await participant();
    await pay(p, 10_000);
    const id = await item();
    await shop.saveShopItem({ id, name: "Sticker pack", price: "60" }, null);
    expect(await buy(p, id)).toEqual({ ok: false, reason: "price_changed", price: 6000 });
    await shop.setItemOnSale(id, false);
    expect(await buy(p, id, { shownPrice: 6000 })).toEqual({ ok: false, reason: "removed" });
    expect(await buy(p, randomUUID())).toEqual({ ok: false, reason: "gone" });
    expect(await buy(p, "not-an-id")).toEqual({ ok: false, reason: "gone" });
    expect(await orders()).toHaveLength(0);
    expect(await balanceOf(db(), p.id)).toBe(10_000);
  });

  it("makes one order when the same confirmation is submitted twice", async () => {
    const p = await participant();
    await pay(p, 10_000);
    const id = await item();
    const first = await buy(p, id, { token: "same" });
    const second = await buy(p, id, { token: "same" });
    expect(second).toEqual(first);
    expect(await orders()).toHaveLength(1);
    expect(await balanceOf(db(), p.id)).toBe(6_000);
    // Someone else can't ride on that token.
    const other = await participant();
    await pay(other, 10_000);
    expect(await buy(other, id, { token: "same" })).toEqual({ ok: false, reason: "gone" });
  });

  it("counts stock down and stops at zero", async () => {
    const p = await participant();
    await pay(p, 20_000);
    const id = await item({ stock: "2" });
    expect((await buy(p, id)).ok).toBe(true);
    expect((await itemRow(id)).stock).toBe(1);
    expect((await buy(p, id)).ok).toBe(true);
    expect(await buy(p, id)).toEqual({ ok: false, reason: "out_of_stock" });
    expect((await itemRow(id)).stock).toBe(0);
    expect(await orders()).toHaveLength(2);
  });
});

describe("buying more than one", () => {
  it("makes one order for the lot: the total is paid, and stock falls by the number bought", async () => {
    const p = await participant();
    await pay(p, 20_000);
    const id = await item({ stock: "5" });
    const r = await buy(p, id, { quantity: 3 });
    if (!r.ok) throw new Error("expected an order");
    expect(await orders()).toMatchObject([{ price: 12_000, quantity: 3 }]);
    expect((await shop.myOrder(p.id, r.orderId))?.quantity).toBe(3);
    expect(await balanceOf(db(), p.id)).toBe(8_000);
    expect((await itemRow(id)).stock).toBe(2);
  });

  it("buys one when no number is given", async () => {
    const p = await participant();
    await pay(p, 10_000);
    await buy(p, await item());
    expect(await orders()).toMatchObject([{ price: 4_000, quantity: 1 }]);
  });

  it("refuses more than are left, and more than the alt coins cover, ordering nothing", async () => {
    const p = await participant();
    await pay(p, 10_000);
    const id = await item({ stock: "2" });
    expect(await buy(p, id, { quantity: 3 })).toEqual({ ok: false, reason: "too_many", left: 2 });
    const unlimited = await item({ name: "Notebook" });
    expect(await buy(p, unlimited, { quantity: 3 })).toEqual({ ok: false, reason: "short", short: 2_000 });
    expect(await orders()).toHaveLength(0);
    expect((await itemRow(id)).stock).toBe(2);
    expect(await balanceOf(db(), p.id)).toBe(10_000);
  });

  it("refuses a number that isn't a whole one from 1 to the cap", async () => {
    const p = await participant();
    await pay(p, 1_000_000);
    const id = await item();
    for (const quantity of [0, -1, 1.5, NaN, shop.MAX_QUANTITY + 1]) expect(await buy(p, id, { quantity })).toEqual({ ok: false, reason: "gone" });
    expect(await orders()).toHaveLength(0);
    expect((await buy(p, id, { quantity: shop.MAX_QUANTITY })).ok).toBe(true);
  });

  it("says how many a buyer could order: capped by stock, by alt coins and per order", () => {
    expect(shop.buyable({ price: 4_000, stock: null }, 10_000)).toBe(2);
    expect(shop.buyable({ price: 4_000, stock: 1 }, 10_000)).toBe(1);
    expect(shop.buyable({ price: 100, stock: null }, 1_000_000)).toBe(shop.MAX_QUANTITY);
    expect(shop.buyable({ price: 4_000, stock: 5 }, 3_999)).toBe(0);
    expect(shop.buyable({ price: 4_000, stock: 0 }, 10_000)).toBe(0);
  });

  it("gives every unit and every coin back on a refund", async () => {
    const p = await participant();
    await pay(p, 20_000);
    const id = await item({ stock: "4" });
    const r = await buy(p, id, { quantity: 3 });
    if (!r.ok) throw new Error("expected an order");
    expect(await shop.refundOrder(r.orderId)).toEqual({ ok: true });
    expect((await itemRow(id)).stock).toBe(4);
    expect(await balanceOf(db(), p.id)).toBe(20_000);
  });
});

describe("buying at the same moment", () => {
  it("never spends one balance twice", async () => {
    const p = await participant();
    await pay(p, 5_000);
    const id = await item();
    const results = await Promise.all(Array.from({ length: 6 }, () => buy(p, id)));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    for (const r of results.filter((r) => !r.ok)) expect(r).toEqual({ ok: false, reason: "short", short: 3_000 });
    expect(await orders()).toHaveLength(1);
    expect(await balanceOf(db(), p.id)).toBe(1_000);
  });

  it("sells the last unit once", async () => {
    const buyers = await Promise.all(Array.from({ length: 5 }, () => participant()));
    for (const b of buyers) await pay(b, 10_000);
    const id = await item({ stock: "1" });
    const results = await Promise.all(buyers.map((b) => buy(b, id)));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    for (const r of results.filter((r) => !r.ok)) expect(r).toEqual({ ok: false, reason: "out_of_stock" });
    expect(await orders()).toHaveLength(1);
    expect((await itemRow(id)).stock).toBe(0);
    expect((await shop.listShopItems())[0].stock).toBe(0);
  });
});

describe("orders", () => {
  it("shows a buyer their own orders and nobody else's", async () => {
    const [a, b] = [await participant(), await participant()];
    await pay(a, 10_000);
    await pay(b, 10_000);
    const id = await item();
    const ra = await buy(a, id);
    await buy(b, id);
    if (!ra.ok) throw new Error("expected an order");
    expect(await shop.myOrders(a.id)).toHaveLength(1);
    expect(await shop.myOrder(a.id, ra.orderId)).toMatchObject({ id: ra.orderId });
    expect(await shop.myOrder(b.id, ra.orderId)).toBeNull();
    expect(await shop.myOrder(a.id, "nope")).toBeNull();
  });

  it("lets an admin list orders oldest first, filter by status, and read the buyer and address", async () => {
    const p = await participant();
    await pay(p, 20_000);
    const id = await item();
    const first = await shop.placeOrder(p, { itemId: id, shownPrice: 4000, address: ADDRESS, token: "a" }, new Date("2026-12-01T10:00:00Z"));
    const second = await shop.placeOrder(p, { itemId: id, shownPrice: 4000, address: ADDRESS, token: "b" }, new Date("2026-12-02T10:00:00Z"));
    if (!first.ok || !second.ok) throw new Error("expected orders");
    expect((await shop.listOrders()).map((o) => o.id)).toEqual([first.orderId, second.orderId]);
    expect(await shop.fulfilOrder(first.orderId, new Date("2026-12-03T10:00:00Z"))).toEqual({ ok: true });
    expect((await shop.listOrders("waiting")).map((o) => o.id)).toEqual([second.orderId]);
    expect(await shop.getOrder(first.orderId)).toMatchObject({
      buyerId: p.id,
      buyerName: `Name ${p.hcId}`,
      itemName: "Sticker pack",
      price: 4000,
      address: ADDRESS,
      status: "fulfilled",
      fulfilledBy: "Name ident!admin1",
      fulfilledAt: new Date("2026-12-03T10:00:00Z"),
    });
    // The buyer sees it as fulfilled too.
    expect((await shop.myOrder(p.id, first.orderId))?.status).toBe("fulfilled");
    expect(await shop.getOrder(randomUUID())).toBeNull();
  });

  it("fulfils only a waiting order", async () => {
    const p = await participant();
    await pay(p, 10_000);
    const r = await buy(p, await item());
    if (!r.ok) throw new Error("expected an order");
    expect(await shop.fulfilOrder(r.orderId)).toEqual({ ok: true });
    expect(await shop.fulfilOrder(r.orderId)).toMatchObject({ ok: false });
    expect(await shop.fulfilOrder(randomUUID())).toMatchObject({ ok: false });
  });

  it("refunds a waiting order once, returning the alt coins and the unit of stock", async () => {
    const p = await participant();
    await pay(p, 10_000);
    const id = await item({ stock: "1" });
    const r = await buy(p, id);
    if (!r.ok) throw new Error("expected an order");
    expect((await itemRow(id)).stock).toBe(0);
    expect(await shop.refundOrder(r.orderId)).toEqual({ ok: true });
    expect(await balanceOf(db(), p.id)).toBe(10_000);
    expect((await itemRow(id)).stock).toBe(1);
    expect((await shop.getOrder(r.orderId))?.refundedBy).toBe("Name ident!admin1");

    expect(await shop.refundOrder(r.orderId)).toMatchObject({ ok: false });
    expect(await balanceOf(db(), p.id)).toBe(10_000);
    expect((await itemRow(id)).stock).toBe(1);
    // A refunded order can't be fulfilled.
    expect(await shop.fulfilOrder(r.orderId)).toMatchObject({ ok: false });
    expect((await shop.myOrder(p.id, r.orderId))?.status).toBe("refunded");
  });

  it("refunds a fulfilled order too, and leaves unlimited stock unlimited", async () => {
    const p = await participant();
    await pay(p, 10_000);
    const id = await item();
    const r = await buy(p, id);
    if (!r.ok) throw new Error("expected an order");
    await shop.fulfilOrder(r.orderId);
    expect(await shop.refundOrder(r.orderId)).toEqual({ ok: true });
    expect(await balanceOf(db(), p.id)).toBe(10_000);
    expect((await itemRow(id)).stock).toBeNull();
    expect(await shop.getOrder(r.orderId)).toMatchObject({ status: "refunded", fulfilledBy: "Name ident!admin1", refundedBy: "Name ident!admin1" });
  });

  it("keeps the address it was placed with, encrypted at rest", async () => {
    const p = await participant();
    await pay(p, 10_000);
    const r = await buy(p, await item(), { address: { ...ADDRESS, line1: "PLAINTEXT-STREET 9" } });
    if (!r.ok) throw new Error("expected an order");
    const [row] = await orders();
    expect(JSON.stringify(row)).not.toContain("PLAINTEXT-STREET");
    expect(JSON.stringify(row)).not.toContain("Shelburne");
    expect(row.addressEnc).toMatch(/^v1\./);
    expect((await shop.myOrder(p.id, r.orderId))?.address.line1).toBe("PLAINTEXT-STREET 9");
    // Ciphertext copied to another order doesn't decrypt there.
    const second = await buy(p, row.itemId);
    if (!second.ok) throw new Error("expected an order");
    await db().update(liteShopOrders).set({ addressEnc: row.addressEnc }).where(eq(liteShopOrders.id, second.orderId));
    await expect(shop.myOrder(p.id, second.orderId)).rejects.toThrow("integrity");
  });
});

describe("spending leaves earnings and Fellows Fund alone", () => {
  it("changes no paid day and writes no Fund table when buying or refunding", async () => {
    const p = await participant();
    await pay(p, 10_000);
    await pay(p, 2_500);
    const before = JSON.stringify(await db().select().from(liteLedger).orderBy(liteLedger.id));
    const r = await buy(p, await item());
    if (!r.ok) throw new Error("expected an order");
    expect(JSON.stringify(await db().select().from(liteLedger).orderBy(liteLedger.id))).toBe(before);
    await shop.fulfilOrder(r.orderId);
    await shop.refundOrder(r.orderId);
    expect(JSON.stringify(await db().select().from(liteLedger).orderBy(liteLedger.id))).toBe(before);
    for (const table of [applications, teams, aidClaims]) expect(await db().select().from(table)).toHaveLength(0);
  });

  it("reads only the paid ledger and its own two tables", () => {
    // The shop's data layer names every table it touches in one import; nothing of Fund's is in it.
    const tablesOf = (file: string) =>
      /import \{([^}]+)\} from "@\/db\/schema"/.exec(readFileSync(new URL(file, import.meta.url), "utf8"))![1].split(",").map((s) => s.trim()).sort();
    expect(tablesOf("./shop.ts")).toEqual(["liteShopItems", "liteShopOrders"]);
    expect(tablesOf("./balance.ts")).toEqual(["liteLedger", "liteShopOrders"]);
  });
});

describe("checkout through Hack Club Auth", () => {
  async function signedIn() {
    const p = await participant();
    await createSession(p.id);
    return p;
  }
  const callback = (start: URL, code: string) => auth.finishLiteCallback(new URLSearchParams({ code, state: start.searchParams.get("state")! }));

  it("asks for the address scope at checkout only, through the same callback address as sign-in", async () => {
    await signedIn();
    const signIn = new URL(await auth.startLiteSignIn("/shop"));
    expect(signIn.searchParams.get("scope")!.split(" ")).not.toContain("address");
    const itemId = randomUUID();
    const start = new URL(await auth.startLiteCheckout(itemId));
    expect(start.searchParams.get("scope")!.split(" ")).toEqual(["openid", "profile", "email", "slack_id", "address"]);
    expect(start.searchParams.get("redirect_uri")).toBe(signIn.searchParams.get("redirect_uri"));
    expect(start.searchParams.get("redirect_uri")).toBe("http://lite.localhost:3000/auth/callback");
  });

  it("holds a full address in a sealed ten-minute cookie and goes to the confirmation page", async () => {
    const p = await signedIn();
    const itemId = randomUUID();
    const start = new URL(await auth.startLiteCheckout(itemId));
    const to = await callback(start, fake.approve({ sub: p.hcId, address: MOCK_CLAIM }));
    expect(to).toBe(`/shop/${itemId}/confirm`);
    expect(await readCheckout()).toEqual({ userId: p.id, itemId, address: ADDRESS, token: expect.stringMatching(/^[\w-]{20,}$/) });
    expect(jar.options("ff_lite_checkout")).toMatchObject({ maxAge: 600, path: "/shop", httpOnly: true });
    expect(jar.get("ff_lite_checkout")!.value).not.toContain("Falls");
    // Nothing about the address is stored until an order exists.
    expect(await orders()).toHaveLength(0);
  });

  it("goes back to the shop with no checkout when there is no address on file", async () => {
    const p = await signedIn();
    const start = new URL(await auth.startLiteCheckout(randomUUID()));
    expect(await callback(start, fake.approve({ sub: p.hcId }))).toBe("/shop?checkout=no-address");
    expect(await readCheckout()).toBeNull();
  });

  it("treats an address missing its street, city, postal code or country as no address", async () => {
    const p = await signedIn();
    for (const missing of ["street_address", "locality", "postal_code", "country"]) {
      const start = new URL(await auth.startLiteCheckout(randomUUID()));
      const claim: Record<string, string> = { ...MOCK_CLAIM };
      delete claim[missing];
      expect(await callback(start, fake.approve({ sub: p.hcId, address: claim })), missing).toBe("/shop?checkout=no-address");
      expect(await readCheckout()).toBeNull();
    }
  });

  it("goes back to the shop when the buyer declines or Hack Club Auth fails", async () => {
    await signedIn();
    const denied = new URL(await auth.startLiteCheckout(randomUUID()));
    expect(await auth.finishLiteCallback(new URLSearchParams({ error: "access_denied", state: denied.searchParams.get("state")! }))).toBe("/shop?checkout=denied");
    const broken = new URL(await auth.startLiteCheckout(randomUUID()));
    expect(await callback(broken, "a-code-the-provider-never-issued")).toBe("/shop?checkout=failed");
    expect(await readCheckout()).toBeNull();
    expect(await orders()).toHaveLength(0);
  });

  it("refuses an address that belongs to a different Hack Club account", async () => {
    await signedIn();
    const start = new URL(await auth.startLiteCheckout(randomUUID()));
    expect(await callback(start, fake.approve({ sub: "ident!someone-else", address: MOCK_CLAIM }))).toBe("/shop?checkout=mismatch");
    expect(await readCheckout()).toBeNull();
  });

  it("sends a signed-out buyer to sign in first, and still handles an ordinary sign-in on the same callback", async () => {
    const itemId = randomUUID();
    expect(await auth.startLiteCheckout(itemId)).toBe(`/auth/start?next=${encodeURIComponent(`/shop/${itemId}/buy`)}`);
    const start = new URL(await auth.startLiteSignIn("/shop"));
    expect(await callback(start, fake.approve({ sub: "ident!fresh", address: MOCK_CLAIM }))).toBe("/shop");
    expect(jar.has("ff_session")).toBe(true);
    expect(await readCheckout()).toBeNull();
  });

  it("never puts an address in a thrown error", async () => {
    const p = await participant();
    await pay(p, 10_000);
    const id = await item();
    // A purchase that blows up inside the transaction: the item's price can't be stored as text.
    const failure = await shop
      .placeOrder(p, { itemId: id, shownPrice: 4000, address: { ...ADDRESS, line1: "PLAINTEXT-STREET 9" }, token: "x".repeat(3) + "\u0000" })
      .then(() => null, (e: unknown) => e);
    expect(failure).toBeInstanceOf(Error);
    const text = `${(failure as Error).message} ${String((failure as Error & { cause?: unknown }).cause ?? "")}`;
    expect(text).not.toContain("PLAINTEXT-STREET");
    expect(text).not.toContain("Shelburne");
  });
});
