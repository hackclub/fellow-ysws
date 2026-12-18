import { expect, test, type Browser, type Page } from "@playwright/test";
import { LITE_URL } from "../playwright.config";
import { approveAs, closeExtraWindows, query, resetDb, skipTour } from "./helpers";

// The Fellows Lite city dashboard and the coin shop. See openspec/changes/lite-city-shop.

test.beforeEach(resetDb);
test.afterEach(closeExtraWindows);

const lite = (path: string) => `${LITE_URL}${path}`;
const actor = async (browser: Browser, viewport?: { width: number; height: number }) => (await browser.newContext(viewport ? { viewport } : {})).newPage();

async function join(page: Page, sub: string) {
  await page.goto(lite("/dashboard"));
  await approveAs(page, sub);
  await page.getByRole("button", { name: "Join Fellows Lite" }).click();
  await expect(page).toHaveURL(lite("/dashboard"));
  // These tests are about the city and the shop; the tour has its own in lite-onboarding.spec.ts.
  await skipTour(page);
}

/** Pays coins (in hundredths) into the only participant's balance the way an approved ship does. */
async function pay(coins: number) {
  const [{ id: project }] = await query<{ id: string }>(
    `INSERT INTO lite_projects (id, user_id, slug, name_enc, description_enc, hackatime_project_enc, hackatime_id_enc, hackatime_key)
     SELECT gen_random_uuid(), user_id, 'paid-' || gen_random_uuid(), 'x', 'x', 'x', 'x', gen_random_uuid()::text FROM lite_participants RETURNING id`,
  );
  const [{ id: ship }] = await query<{ id: string }>("INSERT INTO lite_ships (id, project_id, number, status, content_enc) VALUES (gen_random_uuid(), $1, 1, 'approved', 'x') RETURNING id", [project]);
  await query(
    `INSERT INTO lite_ledger (user_id, project_id, ship_id, day, hackatime_seconds, lapse_seconds, rate, multiplier, coins)
     SELECT user_id, id, $2, '2026-11-01', 3600, 0, $3, 100, $3 FROM lite_projects WHERE id = $1`,
    [project, ship, coins],
  );
}

async function addItem(admin: Page, item: { name: string; price: string; stock?: string; picture?: boolean }) {
  await admin.goto(lite("/admin/shop"));
  await admin.getByLabel("Item name").fill(item.name);
  await admin.getByLabel("Description").fill(`${item.name}, sent by post`);
  await admin.getByLabel("Price in alt coins").fill(item.price);
  if (item.stock) await admin.getByLabel("How many are left").fill(item.stock);
  if (item.picture) await admin.getByLabel("Picture").setInputFiles("test/fixtures/screenshots/shot.png");
  await admin.getByRole("button", { name: "Add item" }).click();
  await expect(admin.getByTestId("lite-admin-items")).toContainText(item.name);
}

async function signInAdmin(browser: Browser) {
  const admin = await actor(browser);
  await admin.goto(lite("/admin/shop"));
  await approveAs(admin, "ident!e2e-admin");
  await expect(admin.getByRole("heading", { name: "Shop items" })).toBeVisible();
  return admin;
}

/** Starts buying from the shop page: the trip to Hack Club Auth for the address, then the confirmation page. */
async function startBuying(page: Page, sub: string, name: string) {
  await page.goto(lite("/shop"));
  await page.getByRole("link", { name: `Buy ${name}` }).click();
  await approveAs(page, sub);
}

test.describe("the dashboard", () => {
  test("is a plain page on a phone: figures, a link to every place, YC locked, and no city downloaded", async ({ browser }) => {
    const page = await actor(browser, { width: 390, height: 800 });
    const scripts: string[] = [];
    page.on("request", (r) => r.resourceType() === "script" && scripts.push(r.url()));
    await join(page, "ident!lite-phone");
    await expect(page.getByTestId("lite-dash")).toHaveAttribute("data-city", "off");
    await expect(page.getByTestId("city-canvas")).toHaveCount(0);
    await expect(page.getByTestId("lite-balance")).toHaveText("0.00");
    await expect(page.getByTestId("lite-streak")).toHaveCount(0);

    const places = page.getByTestId("lite-places");
    await expect(places.locator(".dash-link")).toHaveCount(4);
    const yc = places.locator("[data-place=yc]");
    await expect(yc).toHaveAttribute("aria-disabled", "true");
    await expect(yc).toContainText("opening soon");
    await expect(yc).not.toHaveAttribute("href");
    // Nothing overflows a phone screen.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

    for (const [place, path, heading] of [
      ["facebook", "/projects", /projects/i],
      ["amazon", "/shop", "Spend your alt coins"],
      ["hq", "/hq", "HQ is built for a desktop."],
    ] as const) {
      await page.goto(lite("/dashboard"));
      await places.locator(`[data-place=${place}]`).click();
      await expect(page).toHaveURL(lite(path));
      await expect(page.getByRole("heading", { level: 1 }).first()).toHaveText(heading);
    }
    // The 3D code is its own chunk, and a phone never asked for it.
    const before = scripts.length;
    const wide = await actor(browser, { width: 1280, height: 900 });
    const wideScripts: string[] = [];
    wide.on("request", (r) => r.resourceType() === "script" && wideScripts.push(r.url()));
    await wide.goto(lite("/dashboard"));
    await approveAs(wide, "ident!lite-phone");
    await expect(wide.getByTestId("lite-places")).toBeVisible();
    const hasWebGL = await wide.evaluate(() => !!document.createElement("canvas").getContext("webgl2"));
    if (hasWebGL) {
      await expect(wide.getByTestId("city-canvas")).toHaveCount(1);
      const phone = new Set(scripts.map((u) => new URL(u).pathname));
      expect(wideScripts.map((u) => new URL(u).pathname).filter((u) => !phone.has(u)).length).toBeGreaterThan(0);
    }
    expect(scripts.length).toBe(before);
  });

  test("on a wide screen keeps every place reachable by keyboard, with or without the city", async ({ page }) => {
    // Headless browsers draw the city in software, which is slow: allow three times the usual time.
    test.slow();
    await join(page, "ident!lite-wide");
    const places = page.getByTestId("lite-places");
    await expect(places.getByRole("link")).toHaveText([/facebook/, /amazon/, /HQ/, /YC/]);
    // Where headless WebGL exists the city mounts and takes over the frame; the links work either way.
    const hasWebGL = await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"));
    if (hasWebGL) {
      await expect(page.getByTestId("lite-dash")).toHaveAttribute("data-city", "on", { timeout: 25_000 });
      const canvas = page.getByTestId("city-canvas");
      await expect(canvas).toHaveCount(1);
      // The city is the navigation: there is nothing above it.
      await expect(page.locator("header")).toHaveCount(0);
      await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
      // Dragging and scrolling over the city doesn't move the view or take the page anywhere.
      await page.mouse.move(640, 450);
      await page.mouse.down();
      await page.mouse.move(700, 500);
      await page.mouse.up();
      await page.mouse.wheel(0, 200);
      await expect(page).toHaveURL(lite("/dashboard"));
    }
    await places.locator("[data-place=amazon]").focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(lite("/shop"));
    // No navigation bar in the shop either: just the way back.
    await expect(page.locator("header")).toHaveCount(0);
    await page.getByRole("link", { name: "Back to the city" }).click();
    await expect(page).toHaveURL(lite("/dashboard"));
  });

  // The life in the streets. See openspec/changes/lite-city-chaos.
  type Streets = { __cityChaos: { cars: () => { id: number; x: number; y: number }[]; pin: () => void } };
  /** Opens the city and keeps the slow, software-drawn frames of a headless browser from standing it still. */
  async function openCity(page: Page, sub: string) {
    test.slow();
    await join(page, sub);
    test.skip(!(await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"))), "needs headless WebGL");
    await expect(page.getByTestId("lite-dash")).toHaveAttribute("data-city", "on", { timeout: 25_000 });
    await page.evaluate(() => (window as unknown as Streets).__cityChaos.pin());
    return page.getByTestId("city-canvas");
  }
  const frames = async (canvas: ReturnType<Page["locator"]>) => Number(await canvas.getAttribute("data-frames"));
  const stopsDrawing = (page: Page, canvas: ReturnType<Page["locator"]>) =>
    expect.poll(async () => {
      const a = await frames(canvas);
      await page.waitForTimeout(700);
      return (await frames(canvas)) === a;
    }, { timeout: 20_000 }).toBe(true);

  test("the streets move on their own, a chase breaks out, and a building still opens in the middle of it", async ({ page }) => {
    const canvas = await openCity(page, "ident!lite-streets");
    await expect(canvas).toHaveAttribute("data-chaos", "running:calm");
    // Nothing is touching the page, and the city is still drawing: no more than sixty times a second.
    const before = await frames(canvas);
    await page.waitForTimeout(1000);
    const drawn = (await frames(canvas)) - before;
    expect(drawn).toBeGreaterThan(0);
    expect(drawn).toBeLessThanOrEqual(66);
    const calm = Number(await canvas.getAttribute("data-calls"));

    // Frames the pointer asks for (hovering on and off buildings) land between the streets' own, and must not stop them.
    const box = (await canvas.boundingBox())!;
    for (let n = 0; n < 24; n++) await page.mouse.move(box.x + box.width * (0.3 + (n % 6) * 0.09), box.y + box.height * (0.4 + (n % 4) * 0.07));
    await page.mouse.move(box.x + box.width * 0.5, box.y + 4);
    const hovered = await frames(canvas);
    await page.waitForTimeout(2000);
    expect((await frames(canvas)) - hovered).toBeGreaterThan(1);

    // The first chase starts by itself.
    await expect(canvas).toHaveAttribute("data-chaos", "running:pursuit", { timeout: 60_000 });
    // Everything a chase adds is a handful of draw calls on top of calm traffic.
    await page.waitForTimeout(1500);
    expect(Number(await canvas.getAttribute("data-calls"))).toBeLessThanOrEqual(calm + 12);

    // amazon, to the right of the middle, opens the shop as it always does.
    await page.mouse.click(box.x + box.width * 0.73, box.y + box.height * 0.56);
    await expect(page).toHaveURL(lite("/shop"), { timeout: 20_000 });
  });

  test("clicking a passing car sets the police on it, and a hidden tab stops the city drawing", async ({ page }) => {
    const canvas = await openCity(page, "ident!lite-wanted");
    const box = (await canvas.boundingBox())!;
    await expect(async () => {
      expect(await canvas.getAttribute("data-chaos")).toBe("running:calm");
      const cars = await page.evaluate(() => (window as unknown as Streets).__cityChaos.cars());
      // A car well inside the picture, and not one passing in front of a building that would take the click.
      for (const car of cars.filter((c) => c.x > box.x + 80 && c.x < box.x + box.width - 80 && c.y > box.y + 120 && c.y < box.y + box.height - 80)) {
        await page.mouse.move(car.x, car.y);
        // The pointer gives nothing away over a car.
        expect(await canvas.evaluate((el) => getComputedStyle(el).cursor)).toBe("default");
        if (await page.getByTestId("city-tag").count()) continue;
        const now = (await page.evaluate(() => (window as unknown as Streets).__cityChaos.cars())).find((c) => c.id === car.id);
        if (!now) continue;
        await page.mouse.click(now.x, now.y);
        // The chase shows on the next frame the city draws. A miss (the car had moved on) tries the next car.
        const caught = await expect(canvas).toHaveAttribute("data-chaos", "running:pursuit", { timeout: 1500 }).then(() => true, () => false);
        if (caught) return;
      }
      throw new Error("no car was caught by a click this time round");
    }).toPass({ timeout: 45_000 });
    await expect(page).toHaveURL(lite("/dashboard"));

    // In a background tab nothing is drawn; back in front, it carries on.
    const hide = (hidden: boolean) =>
      page.evaluate((value) => {
        Object.defineProperty(document, "hidden", { value, configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
      }, hidden);
    await hide(true);
    await expect(canvas).toHaveAttribute("data-chaos", /^rest:/);
    await stopsDrawing(page, canvas);
    await hide(false);
    await expect(canvas).toHaveAttribute("data-chaos", /^(running|winding):/);
    const before = await frames(canvas);
    await expect.poll(() => frames(canvas)).toBeGreaterThan(before);
  });

  test("on a machine too slow to keep up, drops the occlusion pass, then stands the streets still, and the buildings go on working", async ({ page }) => {
    // A headless browser draws in software, far below thirty frames a second: exactly the machine this is for.
    await join(page, "ident!lite-slow");
    test.skip(!(await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"))), "needs headless WebGL");
    await expect(page.getByTestId("lite-dash")).toHaveAttribute("data-city", "on", { timeout: 25_000 });
    const canvas = page.getByTestId("city-canvas");
    test.setTimeout(240_000);
    // On a machine with real graphics the city keeps up and nothing is dropped: there is nothing to check.
    const before = await frames(canvas);
    await page.waitForTimeout(4000);
    test.skip((await frames(canvas)) - before > 4 * 40, "this machine draws the city fast enough");
    await expect(canvas).toHaveAttribute("data-quality", /plain|still/, { timeout: 75_000 });
    await expect(canvas).toHaveAttribute("data-quality", "still", { timeout: 75_000 });
    await expect(canvas).toHaveAttribute("data-chaos", /^rest:/);
    await stopsDrawing(page, canvas);
    // Hovering and clicking still work on a city that has stopped.
    const box = (await canvas.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.73, box.y + box.height * 0.56);
    await expect(page.getByTestId("city-tag")).toHaveText("shop");
    await page.mouse.click(box.x + box.width * 0.73, box.y + box.height * 0.56);
    await expect(page).toHaveURL(lite("/shop"), { timeout: 20_000 });
  });

  test("has no navigation bar anywhere once signed in, only the way back to the city", async ({ page }) => {
    await join(page, "ident!lite-barless");
    await expect(page.locator("header")).toHaveCount(0);
    // The public projects are inside their own frame: no site navigation, no link above the page,
    // and the frame's last link is the way back.
    await page.goto(lite("/projects"));
    await expect(page.locator("header.site-header")).toHaveCount(0);
    await expect(page.getByTestId("lite-back")).toHaveCount(0);
    await expect(page.getByTestId("fb-frame").getByRole("navigation", { name: "Main" }).getByRole("link")).toHaveText(["home", "my projects", "back to the city"]);
    // HQ is the garage: its own masthead and none of the site's navigation, and the way back is its door.
    await page.goto(lite("/hq"));
    await expect(page.locator("header.site-header")).toHaveCount(0);
    await expect(page.locator("header:not(.garage-panel-head)")).toHaveClass("garage-mast");
    await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "Garage" }).getByRole("link")).toHaveText([/garage door/i]);
    expect((await page.locator(".garage-mast").boundingBox())!.y).toBeLessThan(20);
    await page.getByRole("navigation", { name: "Garage" }).getByRole("link", { name: /garage door/i }).click();
    await expect(page).toHaveURL(lite("/dashboard"));
    await page.goto(lite("/projects"));
    await page.getByRole("link", { name: "Back to the city" }).click();
    await expect(page).toHaveURL(lite("/dashboard"));
    // The shop has nothing above its own bar; the way back is part of the bar.
    for (const path of ["/shop", "/shop/orders"]) {
      await page.goto(lite(path));
      await expect(page.locator("header")).toHaveCount(0);
      await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
      const bar = (await page.locator(".shop-bar").boundingBox())!;
      expect(bar.y).toBeLessThan(20);
      await expect(page.locator(".shop-bar").getByRole("link", { name: "Back to the city" })).toBeVisible();
    }
    await page.locator(".shop-bar").getByRole("link", { name: "Back to the city" }).click();
    await expect(page).toHaveURL(lite("/dashboard"));
    // The home page keeps the site's navigation, which is the way in.
    await page.goto(lite("/"));
    await expect(page.locator("header").getByRole("link", { name: "Dashboard" })).toBeVisible();
  });

  test("shows the plain dashboard to someone who asks for reduced motion", async ({ browser }) => {
    const page = await (await browser.newContext({ reducedMotion: "reduce" })).newPage();
    await join(page, "ident!lite-calm");
    await expect(page.getByTestId("lite-places")).toBeVisible();
    await expect(page.getByTestId("lite-dash")).toHaveAttribute("data-city", "off");
    await expect(page.locator("header")).toHaveCount(0);
    await expect(page.getByTestId("city-canvas")).toHaveCount(0);
  });
});

test.describe("the shop", () => {
  test("sends a signed-out visitor to sign in and back, and shows empty shelves", async ({ page }) => {
    await page.goto(lite("/shop"));
    await approveAs(page, "ident!lite-shopper");
    await expect(page).toHaveURL(lite("/join?next=%2Fshop"));
    await page.getByRole("button", { name: "Join Fellows Lite" }).click();
    await expect(page).toHaveURL(lite("/shop"));
    await expect(page.getByTestId("shop-empty")).toContainText("the shelves are empty");
    await expect(page.getByTestId("shop-balance")).toHaveText("0.00");
  });

  test("an admin stocks the shop; a participant buys, sees the order, and gets alt coins back on a refund", async ({ page, browser }) => {
    const sub = "ident!lite-buyer";
    const admin = await signInAdmin(browser);
    await addItem(admin, { name: "Sticker pack", price: "40", picture: true });
    await addItem(admin, { name: "Hoodie", price: "90", stock: "1" });
    await admin.getByLabel("Price in alt coins").fill("0");
    await admin.getByLabel("Item name").fill("Free lunch");
    await admin.getByRole("button", { name: "Add item" }).click();
    await expect(admin.getByRole("alert").first()).toBeVisible();
    await expect(admin.getByTestId("lite-admin-items").locator("tbody tr")).toHaveCount(2);

    await join(page, sub);
    await pay(10000);
    await page.goto(lite("/shop"));
    await expect(page.getByTestId("shop-balance")).toHaveText("100.00");
    await expect(page.getByTestId("shop-items").locator("li")).toHaveCount(2);
    await expect(page.getByTestId("shop-items").locator("img")).toHaveCount(1);
    await page.getByLabel("Search the shop").fill("hood");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.getByTestId("shop-items").locator("li")).toHaveText([/Hoodie/]);
    await page.getByLabel("Search the shop").fill("socks");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.getByTestId("shop-empty")).toContainText("nothing matched");

    // Buy the stickers: the address comes from Hack Club Auth and is shown before anything is spent.
    await startBuying(page, sub, "Sticker pack");
    await expect(page.getByTestId("confirm-item")).toHaveText("Sticker pack");
    await expect(page.getByTestId("confirm-price")).toHaveText("40.00 alt coins");
    await expect(page.getByTestId("confirm-address")).toContainText("15 Falls Rd");
    expect(await query("SELECT 1 FROM lite_shop_orders")).toEqual([]);
    await page.getByRole("button", { name: "Buy for 40.00 alt coins" }).click();
    await expect(page).toHaveURL(/\/shop\/orders\?ordered=/);
    await expect(page.getByTestId("order-placed")).toContainText("ordered: Sticker pack for 40.00 alt coins");
    await expect(page.getByTestId("shop-balance")).toHaveText("60.00");
    await expect(page.getByTestId("order-status")).toHaveText(["Waiting"]);
    await expect(page.getByTestId("shop-orders")).toContainText("15 Falls Rd");
    // The address is encrypted at rest.
    const [row] = await query<{ address_enc: string }>("SELECT address_enc FROM lite_shop_orders");
    expect(row.address_enc).not.toContain("Falls");

    // 60 coins left: the hoodie is out of reach and says by how much.
    await page.goto(lite("/shop"));
    await expect(page.getByTestId("shop-short")).toHaveText("30.00 more alt coins needed");
    await expect(page.getByRole("link", { name: "Buy Hoodie" })).toHaveCount(0);
    await page.goto(lite("/dashboard"));
    await expect(page.getByTestId("lite-balance")).toHaveText("60.00");

    // The admin fulfils it; the buyer sees that.
    await admin.goto(lite("/admin/orders"));
    await expect(admin.getByTestId("lite-admin-orders").locator("tbody tr")).toHaveCount(1);
    await admin.getByTestId("lite-admin-orders").getByRole("link").first().click();
    await expect(admin.getByTestId("lite-admin-order-address")).toContainText("15 Falls Rd");
    await expect(admin.getByTestId("lite-admin-order-status")).toHaveText("Waiting");
    await admin.getByRole("button", { name: "Mark fulfilled" }).click();
    await expect(admin.getByTestId("lite-admin-order-status")).toHaveText("Fulfilled");
    await page.goto(lite("/shop/orders"));
    await expect(page.getByTestId("order-status")).toHaveText(["Fulfilled"]);

    // Refunding a sent order warns first, then returns the coins.
    await expect(admin.getByTestId("lite-admin-refund-warning")).toBeVisible();
    await admin.getByRole("button", { name: "Refund 40.00 alt coins" }).click();
    await expect(admin.getByTestId("lite-admin-order-status")).toHaveText("Refunded");
    await expect(admin.getByRole("button", { name: /Refund/ })).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId("order-status")).toHaveText(["Refunded"]);
    await expect(page.getByTestId("shop-balance")).toHaveText("100.00");

    // Buy the last hoodie, then refund it while it waits: the unit goes back on the shelf.
    await startBuying(page, sub, "Hoodie");
    await page.getByRole("button", { name: "Buy for 90.00 alt coins" }).click();
    await expect(page.getByTestId("shop-balance")).toHaveText("10.00");
    await page.goto(lite("/shop"));
    await expect(page.getByText("Sold out", { exact: true })).toBeVisible();
    await admin.goto(lite("/admin/orders?status=waiting"));
    await admin.getByTestId("lite-admin-orders").getByRole("link").first().click();
    await admin.getByRole("button", { name: "Refund 90.00 alt coins" }).click();
    await expect(admin.getByTestId("lite-admin-order-status")).toHaveText("Refunded");
    await page.reload();
    await expect(page.getByText("1 left")).toBeVisible();
    await expect(page.getByTestId("shop-balance")).toHaveText("100.00");

    // Two at once: the total is shown before it's spent, one order holds both, and a refund returns both.
    await admin.goto(lite("/admin/orders?status=waiting"));
    await expect(admin.getByTestId("lite-admin-orders").getByRole("link")).toHaveCount(0);
    await startBuying(page, sub, "Sticker pack");
    await expect(page.getByTestId("confirm-quantity").locator("option")).toHaveText(["1", "2"]);
    await expect(page.getByTestId("confirm-total")).toHaveText("40.00 alt coins");
    await page.getByTestId("confirm-quantity").selectOption("2");
    await expect(page.getByTestId("confirm-total")).toHaveText("80.00 alt coins");
    await expect(page.getByTestId("confirm-left")).toHaveText("20.00");
    await page.getByRole("button", { name: "Buy for 80.00 alt coins" }).click();
    await expect(page.getByTestId("order-placed")).toContainText("ordered: Sticker pack × 2 for 80.00 alt coins");
    await expect(page.getByTestId("shop-balance")).toHaveText("20.00");
    expect(await query("SELECT price, quantity FROM lite_shop_orders WHERE status = 'waiting'")).toEqual([{ price: 8000, quantity: 2 }]);
    await admin.reload();
    await admin.getByTestId("lite-admin-orders").getByRole("link", { name: "Sticker pack × 2" }).click();
    await expect(admin.getByTestId("lite-admin-order-quantity")).toHaveText("2");
    await admin.getByRole("button", { name: "Refund 80.00 alt coins" }).click();
    await page.reload();
    await expect(page.getByTestId("shop-balance")).toHaveText("100.00");

    // Removed from sale: gone from the shop, the order history stays.
    await admin.goto(lite("/admin/shop"));
    await admin.getByRole("button", { name: "Remove Hoodie from sale" }).click();
    await expect(admin.getByRole("button", { name: "Put Hoodie back on sale" })).toBeVisible();
    await page.goto(lite("/shop"));
    await expect(page.getByTestId("shop-items").locator("li")).toHaveText([/Sticker pack/]);
    await page.goto(lite("/shop/orders"));
    await expect(page.getByTestId("shop-orders").locator("li")).toHaveCount(3);
  });

  test("orders nothing when Hack Club Auth has no address, or the buyer declines to share it", async ({ page, browser }) => {
    const sub = "ident!lite-noaddr";
    const admin = await signInAdmin(browser);
    await addItem(admin, { name: "Sticker pack", price: "40" });
    await join(page, sub);
    await pay(5000);

    await startBuying(page, sub, "Sticker pack");
    await expect(page).toHaveURL(lite("/shop?checkout=no-address"));
    await expect(page.getByTestId("shop-notice")).toContainText("no complete address");
    await expect(page.getByRole("link", { name: "Open Hack Club Auth" })).toBeVisible();

    await page.getByRole("link", { name: "Buy Sticker pack" }).click();
    await page.getByRole("link", { name: "Deny" }).click();
    await expect(page).toHaveURL(lite("/shop?checkout=denied"));
    await expect(page.getByTestId("shop-notice")).toContainText("you didn't share your address");

    // A confirmation page with no checkout behind it goes back to the shop.
    const [{ id }] = await query<{ id: string }>("SELECT id FROM lite_shop_items");
    await page.goto(lite(`/shop/${id}/confirm`));
    await expect(page).toHaveURL(/\/shop\?checkout=expired/);

    expect(await query("SELECT 1 FROM lite_shop_orders")).toEqual([]);
    await expect(page.getByTestId("shop-balance")).toHaveText("50.00");
  });

  test("keeps the shop's admin pages to admins", async ({ page, browser }) => {
    const admin = await signInAdmin(browser);
    await addItem(admin, { name: "Sticker pack", price: "40" });
    const [{ id }] = await query<{ id: string }>("SELECT id FROM lite_shop_items");
    await join(page, "ident!lite-nosy");
    for (const path of ["/admin/shop", `/admin/shop/${id}`, "/admin/orders", "/admin/orders/00000000-0000-4000-8000-000000000000"]) {
      expect((await page.goto(lite(path)))?.status(), path).toBe(404);
    }
    await expect(admin.getByRole("link", { name: "Orders" }).first()).toBeVisible();
    // Editing an item keeps its orders' prices.
    await admin.goto(lite(`/admin/shop/${id}`));
    await admin.getByLabel("Price in alt coins").fill("55.5");
    // Wait for the save to come back before leaving the page.
    await Promise.all([admin.waitForResponse((r) => r.request().method() === "POST"), admin.getByRole("button", { name: "Save item" }).click()]);
    await admin.goto(lite("/admin/shop"));
    await expect(admin.getByTestId("lite-admin-items")).toContainText("55.50");
  });
});
