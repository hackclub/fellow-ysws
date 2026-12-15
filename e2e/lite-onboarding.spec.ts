import { expect, test, type Browser, type Page } from "@playwright/test";
import { LITE_URL } from "../playwright.config";
import { approveAs, closeExtraWindows, query, resetDb, skipTour } from "./helpers";

// The Fellows Lite dashboard tour, the getting-started checklist, the coin and going into a building.
// See openspec/changes/lite-onboarding.

test.beforeEach(resetDb);
test.afterEach(closeExtraWindows);

const lite = (path: string) => `${LITE_URL}${path}`;
const PHONE = { width: 390, height: 800 };

async function open(browser: Browser, sub: string, viewport?: { width: number; height: number }): Promise<Page> {
  const page = await (await browser.newContext(viewport ? { viewport } : {})).newPage();
  await page.goto(lite("/dashboard"));
  await approveAs(page, sub);
  return page;
}

async function join(page: Page, sub: string) {
  await page.goto(lite("/dashboard"));
  await approveAs(page, sub);
  await page.getByRole("button", { name: "Join Fellows Lite" }).click();
  await expect(page).toHaveURL(lite("/dashboard"));
}

const hasWebGL = (page: Page) => page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"));
const seen = async () => (await query<{ seen: boolean }>("SELECT tour_seen_at IS NOT NULL AS seen FROM lite_participants"))[0].seen;

test.describe("the tour", () => {
  test("starts on a first visit, walks the four places on a phone, and offers to start a project", async ({ browser }) => {
    const page = await (await browser.newContext({ viewport: PHONE })).newPage();
    await join(page, "ident!lite-newcomer");
    const tour = page.getByTestId("lite-tour");
    await expect(tour).toBeFocused();
    await expect(tour).toHaveAttribute("aria-modal", "true");
    const marked = page.locator(".dash-link.touring");

    for (const [n, place, words] of [
      [1, "hq", /Start a project here/],
      [2, "facebook", /other fellows have shipped/],
      [3, "amazon", /where you spend them/],
      [4, "yc", /isn't open yet/],
    ] as const) {
      await expect(page.getByTestId("tour-count")).toHaveText(`${n} of 4`);
      await expect(page.getByTestId("tour-text")).toHaveText(words);
      await expect(marked).toHaveAttribute("data-place", place);
      if (n < 4) await page.getByRole("button", { name: "Next" }).click();
    }
    await expect(page.getByTestId("city-canvas")).toHaveCount(0);
    await page.getByRole("button", { name: "Back" }).click();
    await expect(page.getByTestId("tour-count")).toHaveText("3 of 4");
    await page.getByRole("button", { name: "Next" }).click();
    expect(await seen()).toBe(false);

    await page.getByRole("link", { name: "Start a project" }).click();
    await expect(page).toHaveURL(lite("/projects/new"));
    await expect.poll(seen).toBe(true);
    await page.goto(lite("/dashboard"));
    await expect(page.getByTestId("lite-places")).toBeVisible();
    await expect(tour).toHaveCount(0);
  });

  test("dims everything else and takes every click until it is skipped", async ({ browser }) => {
    // On a phone: the page is dimmed, the place the step is about stays lit, and the other links can't be pressed.
    const phone = await (await browser.newContext({ viewport: PHONE })).newPage();
    await join(phone, "ident!lite-held");
    await expect(phone.getByRole("dialog", { name: "Tour of the city" })).toBeFocused();
    await expect(phone.getByTestId("tour-dim")).toBeVisible();
    await expect(phone.getByTestId("lite-checklist")).toBeHidden();
    const amazon = phone.getByTestId("lite-places").locator("[data-place=amazon]");
    const at = (await amazon.boundingBox())!;
    await phone.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
    await phone.keyboard.press("Tab");
    await phone.keyboard.press("Tab");
    await phone.keyboard.press("Tab");
    // Tab never leaves the tour.
    expect(await phone.evaluate(() => !!document.activeElement?.closest("[data-testid=lite-tour]"))).toBe(true);
    await expect(phone).toHaveURL(lite("/dashboard"));
    await expect(phone.getByTestId("tour-count")).toHaveText("1 of 4");
    await skipTour(phone);
    await expect(phone.getByTestId("tour-dim")).toHaveCount(0);
    await expect(phone.getByTestId("lite-checklist")).toBeVisible();
    await amazon.click();
    await expect(phone).toHaveURL(lite("/shop"));

    // Over the city: a ring of light sits on the building, and clicking another building does nothing.
    const page = await (await browser.newContext()).newPage();
    await page.goto(lite("/dashboard"));
    await approveAs(page, "ident!lite-held-2");
    await page.getByRole("button", { name: "Join Fellows Lite" }).click();
    await expect(page).toHaveURL(lite("/dashboard"));
    test.skip(!(await hasWebGL(page)), "needs headless WebGL");
    test.slow();
    const dash = page.getByTestId("lite-dash");
    await expect(dash).toHaveAttribute("data-city", "on", { timeout: 25_000 });
    await expect(dash).toHaveAttribute("data-tour-side", /left|right/);
    // While the tour is pointing at buildings, nothing in the streets moves.
    await expect(page.getByTestId("city-canvas")).toHaveAttribute("data-chaos", "held:calm");
    const hqSpot = await dash.evaluate((el) => (el as HTMLElement).style.getPropertyValue("--spot-x"));
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByRole("button", { name: "Next" }).click();
    // Step 3 is amazon, on the right: the ring has moved there and the words sit to its left.
    await expect(dash).toHaveAttribute("data-tour-side", "left");
    expect(await dash.evaluate((el) => (el as HTMLElement).style.getPropertyValue("--spot-x"))).not.toBe(hqSpot);
    const box = (await page.getByTestId("city-canvas").boundingBox())!;
    await page.mouse.click(box.x + box.width * 0.2, box.y + box.height * 0.5);
    await expect(page.getByTestId("lite-cover")).toHaveCount(0);
    await expect(page).toHaveURL(lite("/dashboard"));
    await page.keyboard.press("Escape");
    await expect(dash).not.toHaveAttribute("data-tour-side");
    // With the tour over, the traffic starts moving.
    await expect(page.getByTestId("city-canvas")).toHaveAttribute("data-chaos", /^running:/, { timeout: 15_000 });
  });

  test("can be skipped at once, stays skipped on another device, and can be replayed", async ({ page, browser }) => {
    const sub = "ident!lite-skipper";
    await join(page, sub);
    await expect(page.getByTestId("lite-tour")).toBeVisible();
    await page.getByRole("button", { name: "Skip the tour" }).click();
    await expect(page.getByTestId("lite-tour")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Take the tour again" })).toBeFocused();
    await expect.poll(seen).toBe(true);
    await page.reload();
    await expect(page.getByTestId("lite-places")).toBeVisible();
    await expect(page.getByTestId("lite-tour")).toHaveCount(0);

    const other = await open(browser, sub, PHONE);
    await expect(other.getByTestId("lite-places")).toBeVisible();
    await expect(other.getByTestId("lite-tour")).toHaveCount(0);

    await other.getByRole("button", { name: "Take the tour again" }).click();
    await expect(other.getByTestId("tour-count")).toHaveText("1 of 4");
    await other.keyboard.press("Escape");
    await expect(other.getByTestId("lite-tour")).toHaveCount(0);
  });

  test("starts over when someone leaves in the middle, and works by keyboard alone", async ({ page }) => {
    await join(page, "ident!lite-wanderer");
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page.getByTestId("tour-count")).toHaveText("2 of 4");
    await page.goto(lite("/hq"));
    await page.goto(lite("/dashboard"));
    await expect(page.getByTestId("tour-count")).toHaveText("1 of 4");
    expect(await seen()).toBe(false);

    // Focus is on the tour; Tab reaches Next, Enter moves on.
    await expect(page.getByTestId("lite-tour")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Next" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("tour-count")).toHaveText("2 of 4");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("lite-tour")).toHaveCount(0);
    await expect.poll(seen).toBe(true);
  });
});

test.describe("the getting-started checklist", () => {
  test("counts what has really been done, links to each step, and stays hidden once dismissed", async ({ page, browser }) => {
    const sub = "ident!lite-starter";
    await join(page, sub);
    await page.getByRole("button", { name: "Skip the tour" }).click();
    const list = page.getByTestId("lite-checklist");
    await expect(page.getByTestId("checklist-count")).toHaveText("0 of 5");
    await expect(list.getByRole("link")).toHaveText(["Connect Hackatime", "Create a project", "Log a 30-minute day", "Ship it", "Spend your coins"]);

    // Connect Hackatime from the list: back on the dashboard with one step done.
    await list.getByRole("link", { name: "Connect Hackatime" }).click();
    await approveAs(page, sub);
    await expect(page).toHaveURL(lite("/dashboard"));
    await expect(page.getByTestId("checklist-count")).toHaveText("1 of 5");
    await expect(list.locator("[data-step=hackatime]")).toHaveAttribute("data-done", "true");

    // Create a project from the list: two done.
    await list.getByRole("link", { name: "Create a project" }).click();
    await expect(page).toHaveURL(lite("/projects/new"));
    await page.getByLabel("Project name").fill("Synth");
    await page.getByLabel("What are you building?").fill("a synth for people who can't read music");
    await page.getByLabel("Hackatime project").selectOption("big-project");
    await page.getByRole("button", { name: "Create project" }).click();
    await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}\?created=1$/);
    await page.goto(lite("/dashboard"));
    await expect(page.getByTestId("checklist-count")).toHaveText("2 of 5");
    await expect(list.locator("[data-done=true]")).toHaveCount(2);

    await page.getByRole("button", { name: "Hide this list" }).click();
    await expect(list).toHaveCount(0);
    const other = await open(browser, sub, PHONE);
    await expect(other.getByTestId("lite-places")).toBeVisible();
    await expect(other.getByTestId("lite-checklist")).toHaveCount(0);
  });
});

test.describe("the balance", () => {
  test("is the only figure on the dashboard, shown with a coin and read out as coins", async ({ page }) => {
    // Headless browsers draw the city in software, which is slow.
    test.slow();
    await join(page, "ident!lite-saver");
    const hud = page.getByTestId("lite-stats");
    await expect(hud.getByTestId("coin")).toHaveAttribute("aria-hidden", "true");
    await expect(hud).toContainText("Balance: 0.00 coins");
    await expect(page.getByTestId("lite-streak")).toHaveCount(0);
    await expect(page.getByTestId("lite-multiplier")).toHaveCount(0);
    if (await hasWebGL(page)) {
      await expect(page.getByTestId("lite-dash")).toHaveAttribute("data-city", "on", { timeout: 25_000 });
      // Bottom-left corner of the city.
      const [frame, box] = [await page.getByTestId("lite-dash").boundingBox(), await hud.boundingBox()];
      expect(box!.x - frame!.x).toBeLessThan(40);
      expect(frame!.y + frame!.height - (box!.y + box!.height)).toBeLessThan(40);
    }
    await page.goto(lite("/shop"));
    await expect(page.locator(".shop-wallet").getByTestId("coin")).toBeVisible();
  });
});

test.describe("going into a building", () => {
  test("bridges the page change with a cover from the link strip, and opens in the city's layout next time", async ({ page }) => {
    // Headless browsers draw the city in software, which is slow.
    test.slow();
    await join(page, "ident!lite-walker");
    test.skip(!(await hasWebGL(page)), "needs headless WebGL");
    await page.getByRole("button", { name: "Skip the tour" }).click();
    await expect(page.getByTestId("lite-dash")).toHaveAttribute("data-city", "on", { timeout: 25_000 });
    // The cover is up for a fraction of a second, so note it from inside the page as it appears.
    await page.evaluate(() => {
      const w = window as unknown as { coverShown?: boolean };
      new MutationObserver(() => {
        if (document.querySelector("[data-testid=lite-cover]")) w.coverShown = true;
      }).observe(document.body, { childList: true, subtree: true });
    });
    await page.getByTestId("lite-places").locator("[data-place=amazon]").focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(lite("/shop"));
    // Same document as before (no full page load), and the cover was shown on the way.
    expect(await page.evaluate(() => (window as unknown as { coverShown?: boolean }).coverShown)).toBe(true);
    await expect(page.getByTestId("lite-cover")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Spend your coins" })).toBeVisible();

    // The browser showed the city, so the server now sends the city's layout: the plain layout never appears.
    const html = await (await page.request.get(lite("/dashboard"))).text();
    expect(html).toContain('data-city="loading"');
    expect(html).not.toContain('data-city="off"');
    await page.goto(lite("/dashboard"));
    await expect(page.getByTestId("lite-dash")).toHaveAttribute("data-city", "on", { timeout: 25_000 });
    // The balance and links were there throughout.
    await expect(page.getByTestId("lite-balance")).toHaveText("0.00");
  });

  test("clicking a building moves in and opens its page; the locked one goes nowhere", async ({ page }) => {
    // Headless browsers draw the city in software, which is slow.
    test.slow();
    await join(page, "ident!lite-clicker");
    test.skip(!(await hasWebGL(page)), "needs headless WebGL");
    await page.getByRole("button", { name: "Skip the tour" }).click();
    await expect(page.getByTestId("lite-dash")).toHaveAttribute("data-city", "on", { timeout: 25_000 });
    const box = (await page.getByTestId("city-canvas").boundingBox())!;
    // YC stands at the top of the middle; amazon to the right of the middle.
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.3);
    await expect(page.getByTestId("city-tag")).toHaveText("opening soon");
    await expect(page.getByTestId("lite-cover")).toHaveCount(0);
    await expect(page).toHaveURL(lite("/dashboard"));

    // No timing check here: a headless browser draws the move in software, far slower than a real screen.
    await page.mouse.click(box.x + box.width * 0.73, box.y + box.height * 0.56);
    await expect(page).toHaveURL(lite("/shop"), { timeout: 20_000 });
    await expect(page.getByTestId("lite-cover")).toHaveCount(0);
    // Back in the city, which pulls back out.
    await page.goBack();
    await expect(page.getByTestId("lite-dash")).toHaveAttribute("data-city", "on", { timeout: 25_000 });
    await expect(page.getByTestId("lite-tour")).toHaveCount(0);
  });

  test("a phone that once had the city cookie still gets the plain dashboard and no 3D code", async ({ browser }) => {
    const context = await browser.newContext({ viewport: PHONE });
    await context.addCookies([{ name: "ff_lite_city", value: "1", domain: new URL(LITE_URL).hostname, path: "/dashboard" }]);
    const page = await context.newPage();
    await join(page, "ident!lite-shrunk");
    await expect(page.getByTestId("lite-places")).toBeVisible();
    await expect(page.getByTestId("lite-dash")).toHaveAttribute("data-city", "off");
    await expect(page.getByTestId("city-canvas")).toHaveCount(0);
    await expect(page.getByTestId("lite-cover")).toHaveCount(0);
    // The stale cookie is cleared.
    await expect.poll(async () => (await context.cookies(lite("/dashboard"))).some((c) => c.name === "ff_lite_city")).toBe(false);
    // An ordinary link, no cover.
    await page.getByRole("button", { name: "Skip the tour" }).click();
    await page.getByTestId("lite-places").locator("[data-place=amazon]").click();
    await expect(page).toHaveURL(lite("/shop"));
  });
});
