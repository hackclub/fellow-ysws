import { expect, test, type Browser, type Page } from "@playwright/test";
import { LITE_URL } from "../playwright.config";
import { approveAs, closeExtraWindows, query, resetDb, skipTour } from "./helpers";

// The Fellows Lite guided first run, the getting-started checklist, the coin and going into a building.
// See openspec/changes/lite-onboarding and openspec/changes/lite-journal-and-guided-tour.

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

const count = (page: Page) => page.getByTestId("tour-count");
const control = (page: Page, id: string) => page.locator(`.garage-control[data-object="${id}"]`);

test.describe("the tour", () => {
  test("takes a new participant from the city into HQ, through Hackatime and a first project, to the workbench and out", async ({ page }) => {
    test.slow();
    const sub = "ident!lite-newcomer";
    await join(page, sub);
    const tour = page.getByTestId("lite-tour");
    await expect(tour).toBeFocused();
    await expect(count(page)).toHaveText("1 of 5");
    await expect(page.getByTestId("tour-text")).toHaveText(/garage of your own, where everything you build is logged and shipped/);
    const places = page.getByTestId("lite-places");
    await expect(places.locator(".touring")).toHaveAttribute("data-place", "hq");
    // Nothing else can be entered: clicking where amazon's link is goes nowhere.
    const amazon = (await places.locator("[data-place=amazon]").boundingBox())!;
    await page.mouse.click(amazon.x + amazon.width / 2, amazon.y + amazon.height / 2);
    await expect(page).toHaveURL(lite("/dashboard"));
    await expect(count(page)).toHaveText("1 of 5");

    // Step 1 is finished by going in.
    await places.locator("[data-place=hq]").click();
    await expect(page).toHaveURL(lite("/hq"));
    await expect(count(page)).toHaveText("2 of 5");
    await expect(page.getByTestId("tour-text")).toHaveText(/Hackatime tracks the time you spend building/);
    const garage = page.getByTestId("garage");
    await expect(garage).toHaveAttribute("data-touring", "fuse");
    await expect(control(page, "fuse")).toHaveClass(/touring/);
    await expect(control(page, "bench")).toBeDisabled();
    await expect(page.getByRole("button", { name: "Next" })).toHaveCount(0);

    // Step 2: connecting Hackatime, and coming back, moves it on.
    await tour.getByRole("link", { name: "Connect Hackatime" }).click();
    await approveAs(page, sub);
    await expect(page).toHaveURL(/\/hq\?at=fuse/);
    await expect(count(page)).toHaveText("3 of 5");
    await expect(page.getByTestId("tour-text")).toHaveText(/project starts as a box on this table/);
    await expect(garage).toHaveAttribute("data-touring", "table");

    // A reload in the middle stays on the step that isn't done.
    await page.reload();
    await expect(count(page)).toHaveText("3 of 5");
    expect(await seen()).toBe(false);

    // Step 3: the packing table opens and is fully usable; the first project moves the tour on.
    await control(page, "table").click();
    const table = page.getByTestId("panel-table");
    await table.getByLabel("Project name").fill("Synth");
    await table.getByLabel("What are you building?").fill("a synth for people who can't read music");
    await table.getByRole("checkbox", { name: /big-project/ }).check();
    await expect(control(page, "jar")).toBeDisabled();
    await table.getByRole("button", { name: "Create project" }).click();
    await expect(page).toHaveURL(/\/hq\?at=bench&project=[0-9a-f-]{36}/);
    await expect(count(page)).toHaveText("4 of 5");

    // Step 4: the workbench, a part at a time.
    await expect(page.getByTestId("panel-bench")).toBeVisible();
    for (const [n, part, words] of [
      [1, "time", /counted automatically through Hackatime/],
      [2, "journal", /what you got done, what you learned and how you thought about it/],
      [3, "kind", /Business or technical/],
      [4, "lapse", /Lapse link is optional/],
      [5, "rules", /No AI, at all/],
    ] as const) {
      await expect(page.getByTestId("tour-part")).toContainText(`part ${n} of 5`);
      await expect(garage).toHaveAttribute("data-tour-part", part);
      await expect(page.getByTestId("tour-text")).toHaveText(words);
      await expect(page.locator(`[data-testid=panel-bench] [data-tour="${part}"]`)).toBeInViewport();
      await tour.getByRole("button", { name: "Next" }).click();
    }

    // Step 5: out to the city.
    await expect(count(page)).toHaveText("5 of 5");
    await expect(page.getByTestId("tour-text")).toHaveText(/Explore it, then start building/);
    await expect(garage).toHaveAttribute("data-touring", "door");
    expect(await seen()).toBe(false);
    await tour.getByRole("button", { name: "Finish" }).click();
    await expect(tour).toHaveCount(0);
    await expect.poll(seen).toBe(true);
    await expect(control(page, "door")).toHaveClass(/touring/);
    await expect(control(page, "jar")).toBeEnabled();

    // Free to go anywhere.
    await control(page, "door").click();
    await expect(page).toHaveURL(lite("/dashboard"));
    await expect(page.getByTestId("lite-places")).toBeVisible();
    await expect(tour).toHaveCount(0);
    await page.getByTestId("lite-places").locator("[data-place=amazon]").click();
    await expect(page).toHaveURL(lite("/shop"));
  });

  test("asks before skipping: declining keeps the step, confirming ends it for good on every device, and it can be replayed", async ({ page, browser }) => {
    const sub = "ident!lite-skipper";
    await join(page, sub);
    const tour = page.getByTestId("lite-tour");
    await expect(tour).toBeVisible();
    await page.getByRole("button", { name: "Skip the tour" }).click();
    const ask = page.getByRole("alertdialog", { name: "Skip the tour?" });
    await expect(ask).toContainText("you can take it again later");
    await expect(ask.getByRole("button", { name: "Keep going" })).toBeFocused();
    await ask.getByRole("button", { name: "Keep going" }).click();
    await expect(ask).toHaveCount(0);
    await expect(count(page)).toHaveText("1 of 5");
    expect(await seen()).toBe(false);

    // Escape asks too; it never skips by itself.
    await page.keyboard.press("Escape");
    await expect(ask).toBeVisible();
    expect(await seen()).toBe(false);
    await ask.getByRole("button", { name: "Yes, skip it" }).click();
    await expect(tour).toHaveCount(0);
    await expect(page.getByTestId("tour-dim")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Take the tour again" })).toBeFocused();
    await expect.poll(seen).toBe(true);
    await page.reload();
    await expect(page.getByTestId("lite-places")).toBeVisible();
    await expect(tour).toHaveCount(0);
    // And the garage is all theirs.
    await page.goto(lite("/hq"));
    await expect(page.getByTestId("garage")).not.toHaveAttribute("data-mode", "pending");
    await expect(tour).toHaveCount(0);
    await expect(control(page, "bench")).toBeEnabled();

    const other = await open(browser, sub);
    await expect(other.getByTestId("lite-places")).toBeVisible();
    await expect(other.getByTestId("lite-tour")).toHaveCount(0);

    // A replay starts from the first step and still waits for what hasn't been done.
    await other.getByRole("button", { name: "Take the tour again" }).click();
    await expect(count(other)).toHaveText("1 of 5");
    await other.getByTestId("lite-places").locator("[data-place=hq]").click();
    await expect(other).toHaveURL(lite("/hq"));
    await expect(count(other)).toHaveText("2 of 5");
    await expect(other.getByTestId("lite-tour").getByRole("link", { name: "Connect Hackatime" })).toBeVisible();
    await skipTour(other);
    await other.reload();
    await expect(other.getByTestId("garage")).not.toHaveAttribute("data-mode", "pending");
    await expect(other.getByTestId("lite-tour")).toHaveCount(0);
  });

  test("never starts on a phone, and still starts the first time on a desktop", async ({ browser }) => {
    const sub = "ident!lite-pocket";
    const phone = await (await browser.newContext({ viewport: PHONE })).newPage();
    await join(phone, sub);
    await expect(phone.getByTestId("lite-places")).toBeVisible();
    await expect(phone.getByTestId("lite-checklist")).toBeVisible();
    await expect(phone.getByTestId("lite-tour")).toHaveCount(0);
    await phone.getByTestId("lite-places").locator("[data-place=amazon]").click();
    await expect(phone).toHaveURL(lite("/shop"));
    expect(await seen()).toBe(false);

    const desk = await open(browser, sub);
    await expect(count(desk)).toHaveText("1 of 5");
  });

  test("resumes where the participant is, stays out of other places, and works by keyboard alone", async ({ page }) => {
    await join(page, "ident!lite-wanderer");
    await expect(count(page)).toHaveText("1 of 5");
    // Straight to HQ by its address: the tour is there, on the first thing not done.
    await page.goto(lite("/hq"));
    await expect(count(page)).toHaveText("2 of 5");
    // Back in the city it points at HQ again; the shop is shown without it.
    await page.goto(lite("/dashboard"));
    await expect(count(page)).toHaveText("1 of 5");
    await page.goto(lite("/shop"));
    await expect(page.getByRole("heading", { name: "Spend your alt coins" })).toBeVisible();
    await expect(page.getByTestId("lite-tour")).toHaveCount(0);
    expect(await seen()).toBe(false);

    // Keyboard only: focus starts on the tour, Tab reaches its skip control and HQ's link and nothing else.
    await page.goto(lite("/dashboard"));
    await expect(page.getByTestId("lite-tour")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Skip the tour" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByTestId("lite-places").locator("[data-place=hq]")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Skip the tour" })).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(lite("/hq"));
    await expect(count(page)).toHaveText("2 of 5");
    await expect(page.getByTestId("lite-tour")).toBeFocused();
    // Tab never leaves the tour, the fuse box and the door.
    const reached = new Set<string>();
    for (let n = 0; n < 8; n++) {
      await page.keyboard.press("Tab");
      reached.add(await page.evaluate(() => document.activeElement?.getAttribute("data-object") ?? document.activeElement?.textContent ?? ""));
    }
    expect([...reached].sort()).toEqual(["Connect Hackatime", "Skip the tour", "door", "fuse"]);
    // The fuse box opens from the keyboard, and its panel joins what Tab can reach.
    await control(page, "fuse").focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("panel-fuse")).toBeVisible();
    // Skipping, with the confirmation, from the keyboard.
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Keep going" })).toBeFocused();
    await expect(page.getByTestId("panel-fuse")).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Yes, skip it" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("lite-tour")).toHaveCount(0);
    await expect.poll(seen).toBe(true);
    await expect(control(page, "bench")).toBeEnabled();
  });

  test("over the city, rings HQ, ignores every other building and goes in from a click on HQ", async ({ page }) => {
    await join(page, "ident!lite-held");
    test.skip(!(await hasWebGL(page)), "needs headless WebGL");
    test.slow();
    const dash = page.getByTestId("lite-dash");
    await expect(dash).toHaveAttribute("data-city", "on", { timeout: 25_000 });
    await expect(dash).toHaveAttribute("data-tour-side", /left|right/);
    // While the tour is pointing at a building, nothing in the streets moves.
    await expect(page.getByTestId("city-canvas")).toHaveAttribute("data-chaos", "held:calm");
    const box = (await page.getByTestId("city-canvas").boundingBox())!;
    // amazon stands to the right of the middle.
    await page.mouse.click(box.x + box.width * 0.73, box.y + box.height * 0.56);
    await expect(page.getByTestId("lite-cover")).toHaveCount(0);
    await expect(page).toHaveURL(lite("/dashboard"));
    await expect(count(page)).toHaveText("1 of 5");
    // Inside the ring of light.
    const frame = (await dash.boundingBox())!;
    const spot = await dash.evaluate((el) => ["--spot-x", "--spot-y"].map((v) => parseFloat((el as HTMLElement).style.getPropertyValue(v))));
    await page.mouse.click(frame.x + spot[0], frame.y + spot[1]);
    await expect(page).toHaveURL(lite("/hq"), { timeout: 20_000 });
    await expect(count(page)).toHaveText("2 of 5");
  });
});

test.describe("the getting-started checklist", () => {
  test("counts what has really been done, links to each step, and stays hidden once dismissed", async ({ page, browser }) => {
    const sub = "ident!lite-starter";
    await join(page, sub);
    await skipTour(page);
    const list = page.getByTestId("lite-checklist");
    await expect(page.getByTestId("checklist-count")).toHaveText("0 of 5");
    await expect(list.getByRole("link")).toHaveText(["Connect Hackatime", "Create a project", "Log a 30-minute day", "Ship it", "Spend your alt coins"]);

    // Connect Hackatime from the list: back on the dashboard with one step done.
    await list.getByRole("link", { name: "Connect Hackatime" }).click();
    await approveAs(page, sub);
    await expect(page).toHaveURL(lite("/dashboard"));
    await expect(page.getByTestId("checklist-count")).toHaveText("1 of 5");
    await expect(list.locator("[data-step=hackatime]")).toHaveAttribute("data-done", "true");

    // Create a project from the list: two done.
    await list.getByRole("link", { name: "Create a project" }).click();
    await expect(page).toHaveURL(lite("/hq?at=table&start=1"));
    await page.getByLabel("Project name").fill("Synth");
    await page.getByLabel("What are you building?").fill("a synth for people who can't read music");
    await page.getByRole("checkbox", { name: /big-project/ }).check();
    await page.getByRole("button", { name: "Create project" }).click();
    await expect(page).toHaveURL(/\/hq\?at=bench&project=[0-9a-f-]{36}/);
    await page.goto(lite("/dashboard"));
    await expect(page.getByTestId("checklist-count")).toHaveText("2 of 5");
    await expect(list.locator("[data-done=true]")).toHaveCount(2);
    // The next two steps open the garage at the object where each is done.
    await list.getByRole("link", { name: "Ship it" }).click();
    await expect(page).toHaveURL(lite("/hq?at=table"));
    await expect(page.getByRole("dialog", { name: "Packing table" })).toBeVisible();
    // The table lists the project; picking it puts its first ship on the table.
    await page.getByTestId("panel-table").getByRole("link", { name: "Ship Synth" }).click();
    await expect(page.getByTestId("pack-stage")).toContainText("1 of 4 · ship #1");
    await page.goto(lite("/dashboard"));
    await list.getByRole("link", { name: "Log a 30-minute day" }).click();
    await expect(page).toHaveURL(lite("/hq?at=bench"));
    await expect(page.getByRole("dialog", { name: "Workbench" })).toBeVisible();
    await page.goto(lite("/dashboard"));

    await page.getByRole("button", { name: "Hide this list" }).click();
    await expect(list).toHaveCount(0);
    const other = await open(browser, sub, PHONE);
    await expect(other.getByTestId("lite-places")).toBeVisible();
    await expect(other.getByTestId("lite-checklist")).toHaveCount(0);
  });
});

test.describe("the balance", () => {
  test("is the only figure on the dashboard, shown with a coin and read out as alt coins", async ({ page }) => {
    // Headless browsers draw the city in software, which is slow.
    test.slow();
    await join(page, "ident!lite-saver");
    const hud = page.getByTestId("lite-stats");
    await expect(hud.getByTestId("coin")).toHaveAttribute("aria-hidden", "true");
    await expect(hud).toContainText("Balance: 0.00 alt coins");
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
    await skipTour(page);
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
    await expect(page.getByRole("heading", { name: "Spend your alt coins" })).toBeVisible();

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
    await skipTour(page);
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
    // An ordinary link, no cover. (No tour holds the page on a phone.)
    await page.getByTestId("lite-places").locator("[data-place=amazon]").click();
    await expect(page).toHaveURL(lite("/shop"));
  });
});
