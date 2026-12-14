import { expect, test, type Browser, type Page } from "@playwright/test";
import { LITE_URL } from "../playwright.config";
import { approveAs, attachScreenshot, query, resetDb } from "./helpers";

// Fellows Lite runs on its own host (lite.localhost); the Fund site stays on localhost.

test.beforeEach(resetDb);

const lite = (path: string) => `${LITE_URL}${path}`;

async function actor(browser: Browser): Promise<Page> {
  return (await browser.newContext()).newPage();
}

/** Opens a Lite page that needs sign-in and approves the mock consent screen. */
async function liteSignIn(page: Page, sub: string, path: string) {
  await page.goto(lite(path));
  await approveAs(page, sub);
}

/** Signs in, joins, and pins the participant to UTC so the test's days don't depend on the machine. */
async function join(page: Page, sub: string) {
  await liteSignIn(page, sub, "/dashboard");
  await expect(page).toHaveURL(lite("/join?next=%2Fdashboard"));
  await page.getByRole("button", { name: "Join Fellows Lite" }).click();
  await expect(page).toHaveURL(lite("/dashboard"));
  await query("UPDATE lite_participants SET timezone = 'UTC'");
}

const iso = (daysAgo: number, hhmm: string) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return `${d.toISOString().slice(0, 10)}T${hhmm}:00Z`;
};

test.describe("the Lite address", () => {
  test("serves Lite on its own host and nothing of Fund's", async ({ page }) => {
    await page.goto(lite("/"));
    await expect(page.getByRole("heading", { name: "How Fellows Lite works" })).toBeVisible();
    await expect(page).toHaveTitle("Hack Club Fellows Lite");
    const header = page.locator("header");
    await expect(header.getByRole("link", { name: "Hack Club Fellows Lite" })).toBeVisible();
    await expect(header).not.toContainText(/Fellows Fund/i);
    await expect(page.locator('a[href="/apply"], a[href="/submissions"]')).toHaveCount(0);

    for (const path of ["/apply", "/submissions", "/docs", "/auth/hackclub/start", "/auth/hackclub/callback", "/lite/dashboard"]) {
      const res = await page.goto(lite(path));
      expect(res?.status(), path).toBe(404);
      expect(page.url(), path).toBe(lite(path));
    }
  });

  test("doesn't exist on the Fund address, and Fund is as it was", async ({ page }) => {
    for (const path of ["/lite", "/lite/dashboard", "/lite/admin", "/lite/p/anything"]) {
      const res = await page.goto(path);
      expect(res?.status(), path).toBe(404);
    }
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /We back teenage hackers like/ })).toBeVisible();
    await expect(page).toHaveTitle("Hack Club Fellows Fund™");
    await expect(page.locator("header").getByRole("link", { name: "Apply" })).toBeVisible();
    await expect(page.locator("body")).not.toContainText(/Fellows Lite/i);
  });

  test("signs in on Lite, joins with a timezone, and signs out to the Lite home page", async ({ page }) => {
    await liteSignIn(page, "ident!lite-new", "/dashboard");
    await expect(page).toHaveURL(lite("/join?next=%2Fdashboard"));
    // Prefilled from the browser.
    const browserZone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
    await expect(page.getByLabel("Your timezone")).toHaveValue(browserZone);
    await page.getByRole("button", { name: "Join Fellows Lite" }).click();
    await expect(page).toHaveURL(lite("/dashboard"));
    await expect(page.getByTestId("lite-streak")).toHaveText("0 days");
    expect(await query("SELECT timezone FROM lite_participants")).toEqual([{ timezone: browserZone }]);
    // A brand-new account made through Lite gets no Fund welcome.
    expect(await query("SELECT 1 FROM slack_dms")).toEqual([]);

    // The Lite session is Lite's alone.
    await page.goto("/submissions");
    await expect(page.getByRole("heading", { name: /^Mock / })).toBeVisible();

    await page.goto(lite("/dashboard"));
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(lite("/"));
    await expect(page.locator("header").getByRole("link", { name: "Sign in" })).toBeVisible();
  });

  test("lands on the Lite home page when sign-in is denied", async ({ page }) => {
    await page.goto(lite("/dashboard"));
    await page.getByRole("link", { name: "Deny" }).click();
    await expect(page).toHaveURL(lite("/?signin=failed"));
    await expect(page.getByRole("alert").filter({ hasText: "sign-in didn't work" })).toBeVisible();
  });

  test("keeps the Lite admin area to admins", async ({ page, browser }) => {
    // Signed out: sent to Lite's own sign-in, never Fund's.
    await page.goto(lite("/admin"));
    await expect(page.getByRole("heading", { name: /^Mock / })).toBeVisible();
    await approveAs(page, "ident!lite-nobody");
    expect((await page.goto(lite("/admin")))?.status()).toBe(404);
    expect((await page.goto(lite("/admin/rate")))?.status()).toBe(404);

    const admin = await actor(browser);
    await liteSignIn(admin, "ident!e2e-admin", "/admin");
    await expect(admin.getByRole("heading", { name: "Fellows Lite ships" })).toBeVisible();
    await expect(admin.locator("header").getByRole("link", { name: "Review" })).toBeVisible();
  });
});

test("a participant builds, logs, ships and gets paid; the project goes public and can be hidden", async ({ page, browser }) => {
  const sub = "ident!lite-maker";
  const admin = await actor(browser);
  await liteSignIn(admin, "ident!e2e-admin", "/admin/rate");
  await expect(admin.getByTestId("lite-rate")).toContainText("not set");
  await admin.getByLabel("Coins per hour").fill("-4");
  await admin.getByRole("button", { name: "Set rate" }).click();
  await expect(admin.getByRole("alert").filter({ hasText: "enter coins per hour" })).toBeVisible();
  await admin.getByLabel("Coins per hour").fill("10");
  await admin.getByRole("button", { name: "Set rate" }).click();
  await expect(admin.getByTestId("lite-rate")).toHaveText("10.00 coins per hour");
  // The rate has been in force for a while.
  await query("UPDATE lite_rates SET effective_at = now() - interval '10 days'");

  // Join, then start a project: connecting Hackatime comes back to the Lite form.
  await join(page, sub);
  await page.getByRole("link", { name: "New project" }).click();
  await expect(page).toHaveURL(lite("/projects/new"));
  await page.getByRole("link", { name: "Connect Hackatime" }).click();
  await approveAs(page, sub);
  await expect(page).toHaveURL(lite("/projects/new"));
  await page.getByLabel("Project name").fill("Synth");
  await page.getByLabel("What are you building?").fill("a synth you play from your keyboard, for people who can't read music");
  await page.getByLabel("Hackatime project").selectOption("big-project");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}\?created=1$/);
  const projectUrl = page.url().split("?")[0];
  await expect(page.getByTestId("lite-visibility")).toContainText("public once your first ship is approved");
  // Nothing to ship on day one.
  await expect(page.getByTestId("lite-ship-covers")).toContainText("no complete days to pay yet");

  // Pretend the project is three days old, with coding on the two days before today.
  await query("UPDATE lite_projects SET created_at = now() - interval '3 days'");
  await page.request.post("/test-oauth/hackatime/control", {
    form: { json: JSON.stringify({ sub, spans: { project: "big-project", ranges: [[iso(2, "12:00"), iso(2, "12:45")], [iso(1, "12:00"), iso(1, "13:00")]] } }) },
  });

  // Business work today: a Lapse link and a journal.
  await page.goto(projectUrl);
  await page.getByLabel("Lapse link").fill("https://example.com/not-lapse");
  await page.getByLabel("How long is it? (minutes)").fill("45");
  await page.getByLabel("What did you learn about the business?").fill("too short");
  await expect(page.getByRole("button", { name: "Add to today" })).toBeDisabled();
  await page
    .getByLabel("What did you learn about the business?")
    .fill("asked five friends what they'd pay for it. nobody would pay anything, but two music teachers asked whether a whole class could use it at once.");
  await page.getByRole("button", { name: "Add to today" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "paste the link to your lapse recording" })).toBeVisible();
  await page.getByLabel("Lapse link").fill("https://lapse.hackclub.com/timelapse/e2e-1");
  await page.getByRole("button", { name: "Add to today" }).click();
  await expect(page).toHaveURL(/lapse=added/);
  await expect(page.getByTestId("lite-entries")).toContainText("two music teachers");
  await expect(page.getByTestId("lite-days").locator("tbody tr")).toHaveCount(3);

  // The dashboard: a 3-day streak, pending coins shown, nothing in the balance yet.
  await page.goto(lite("/dashboard"));
  await expect(page.getByTestId("lite-streak")).toHaveText("3 days");
  await expect(page.getByTestId("lite-multiplier")).toHaveText("1.02x");
  await expect(page.getByTestId("lite-today")).toContainText("today counts");
  await expect(page.getByText("Lapse: 45 of 30 minutes")).toBeVisible();
  // 45 min at 1.00x + 60 min at 1.01x + today's 45 min at 1.02x, at 10 coins an hour.
  await expect(page.getByTestId("lite-pending")).toHaveText("25.25 coins pending (not paid yet)");
  await expect(page.getByTestId("lite-balance")).toHaveText("0.00");

  // Ship: covers the two complete days, not today.
  await page.goto(projectUrl);
  await expect(page.getByTestId("lite-ship-covers")).toContainText("covers 2 days");
  await expect(page.getByTestId("lite-ship-covers")).toContainText("17.60 coins if approved");
  await page.getByLabel("Code URL").fill("https://github.com/orpheus/synth");
  await page.getByLabel("Playable URL").fill("https://synth.example.com");
  await page.getByLabel("Description").fill("first playable version: eight keys, one waveform");
  await attachScreenshot(page);
  await page.getByRole("button", { name: "Submit ship #1" }).click();
  await expect(page).toHaveURL(/ship=submitted/);
  await expect(page.getByTestId("lite-ship-status")).toHaveText("Under review");
  // Nothing is public while it's under review.
  const [{ slug }] = await query<{ slug: string }>("SELECT slug FROM lite_projects");
  expect((await page.goto(lite(`/p/${slug}`)))?.status()).toBe(404);

  // The reviewer sends it back, the participant fixes it, the reviewer approves.
  await admin.goto(lite("/admin?status=submitted"));
  await admin.getByRole("link", { name: "Synth #1" }).click();
  await expect(admin.getByTestId("lite-admin-total")).toHaveText("17.60");
  await expect(admin.getByTestId("lite-admin-days").locator("tbody tr")).toHaveCount(3);
  await admin.getByRole("radio", { name: "Needs changes" }).check();
  await admin.getByLabel("What to change (shown to them)").fill("say who this is for in the description");
  await admin.getByRole("button", { name: "Record decision" }).click();
  await expect(admin.getByTestId("lite-admin-status")).toHaveText("Needs changes");

  await page.goto(projectUrl);
  await expect(page.getByTestId("lite-ship-note")).toContainText("say who this is for");
  await page.getByLabel("Description").fill("first playable version, for people who can't read music");
  await page.getByRole("button", { name: "Submit ship #1" }).click();
  await expect(page).toHaveURL(/ship=submitted/);

  await admin.reload();
  await expect(admin.getByTestId("lite-admin-status")).toHaveText("Pending");
  await admin.getByRole("button", { name: "Record decision" }).click();
  await expect(admin.locator("p[role=alert]")).toBeVisible();
  await admin.getByLabel("Justification (internal, never shown to them)").fill("E2E-INTERNAL real project, hours match");
  await admin.getByRole("button", { name: "Record decision" }).click();
  await expect(admin.getByTestId("lite-admin-status")).toHaveText("Approved");
  await expect(admin.getByTestId("lite-admin-review")).toHaveCount(2);

  // Paid: the balance has the two days, today is still pending, and the justification never shows.
  await page.goto(lite("/dashboard"));
  await expect(page.getByTestId("lite-balance")).toHaveText("17.60");
  await expect(page.getByTestId("lite-pending")).toHaveText("7.65 coins pending (not paid yet)");
  await expect(page.getByTestId("lite-payouts")).toContainText("Synth #1");
  await page.goto(projectUrl);
  await expect(page.getByTestId("lite-ship-status")).toHaveText("Shipped");
  await expect(page.locator("body")).not.toContainText("E2E-INTERNAL");
  await expect(page.getByTestId("lite-visibility")).toContainText("public. anyone can see");

  // Public: listed on the Lite home page and readable signed out, with a first name only.
  const visitor = await actor(browser);
  await visitor.goto(lite("/"));
  await visitor.getByTestId("lite-directory").getByRole("link", { name: "Synth" }).click();
  await expect(visitor).toHaveURL(lite(`/p/${slug}`));
  await expect(visitor.getByTestId("public-owner")).toHaveText("by Test");
  await expect(visitor.getByTestId("public-ship")).toContainText("for people who can't read music");
  await expect(visitor.locator("main")).not.toContainText(/E2E-INTERNAL|example\.com@|17\.60|big-project/);

  // Hiding takes effect straight away.
  await page.getByRole("button", { name: "Hide this project" }).click();
  await expect(page.getByTestId("lite-visibility")).toContainText("hidden");
  expect((await visitor.goto(lite(`/p/${slug}`)))?.status()).toBe(404);
  await visitor.goto(lite("/"));
  await expect(visitor.getByTestId("lite-directory")).toHaveCount(0);

  // The earnings page for admins shows what was paid.
  await admin.goto(lite("/admin?status=approved"));
  await admin.getByRole("link", { name: "Synth #1" }).click();
  await admin.getByRole("link", { name: /Test ident!lite-maker/ }).click();
  await expect(admin.getByTestId("lite-admin-balance")).toHaveText("17.60 coins");
});

test.describe("the Lite home page hero", () => {
  /** Adds accounts, as if that many people had signed up on either site. */
  const addSignups = (n: number) =>
    query("INSERT INTO users (id, hc_id_hash, pii_enc) SELECT gen_random_uuid(), 'seed-' || gen_random_uuid(), 'x' FROM generate_series(1, $1)", [n]);
  const line = (page: Page) => page.getByTestId("signup-line");
  const lineFor = (n: number) => `join ${n} teenagers who've signed up for fellows`;

  test("shows the headline and a Slack pill with three faces, and no video", async ({ page }) => {
    await page.goto(lite("/"));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("the realest thing you can do is start a business");
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    const pill = page.getByTestId("slack-pill");
    await expect(pill).toHaveAccessibleName("Join 100k+ likeminded teens on slack");
    await expect(pill).toHaveAttribute("href", /^https:\/\/slack\.hackclub\.com\//);
    const faces = pill.locator("img");
    await expect(faces).toHaveCount(3);
    for (const face of await faces.all()) {
      expect(await face.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
      expect(await face.evaluate((img) => getComputedStyle(img).borderRadius)).toBe("50%");
    }
    await expect(pill.locator(".lite-faces-count")).toHaveText("100k+");
    await expect(page.getByTestId("hero-video")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Start a project" }).first()).toBeVisible();
  });

  test("shows the real signup number even when it is small", async ({ page }) => {
    await page.goto(lite("/"));
    await expect(line(page)).toHaveText(lineFor(0));
    await addSignups(3);
    await page.reload();
    await expect(line(page)).toHaveText(lineFor(3));
  });

  test("counts everyone signed up to either program, and changes only on a reload", async ({ page, browser }) => {
    await addSignups(40);
    await page.goto(lite("/"));
    await expect(line(page)).toHaveText(lineFor(40));

    // one person signs in on the Fund site, another on Lite
    const fund = await actor(browser);
    await fund.goto("/apply");
    await approveAs(fund, "ident!hero-fund");
    await expect(fund).toHaveURL(/\/apply$/);
    const liteUser = await actor(browser);
    await liteSignIn(liteUser, "ident!hero-lite", "/dashboard");
    await expect(liteUser).toHaveURL(lite("/join?next=%2Fdashboard"));

    // the open page doesn't move on its own
    await page.waitForTimeout(1_000);
    await expect(line(page)).toHaveText(lineFor(40));
    await page.reload();
    await expect(line(page)).toHaveText(lineFor(42));

    // signing in again doesn't count twice
    await liteUser.goto(lite("/"));
    await expect(line(liteUser)).toHaveText(lineFor(42));
  });

  test("fits the headline, Slack pill, signup line and start button on one screen", async ({ page }) => {
    await addSignups(40);
    const bottom = async (target: ReturnType<Page["locator"]>) => {
      const box = (await target.boundingBox())!;
      return box.y + box.height;
    };
    const h1 = page.getByRole("heading", { level: 1 });

    for (const size of [{ width: 375, height: 667 }, { width: 1280, height: 720 }]) {
      await page.setViewportSize(size);
      await page.goto(lite("/"));
      for (const target of [h1, page.getByTestId("slack-pill"), line(page), page.locator(".lite-hero .button")]) {
        expect(await bottom(target), `${size.width}px`).toBeLessThanOrEqual(size.height);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "no sideways scroll").toBe(true);
    }
  });
});
