import { expect, test, type Browser, type Page } from "@playwright/test";
import { LITE_URL } from "../playwright.config";
import { approveAs, attachScreenshot, closeExtraWindows, query, resetDb, skipTour } from "./helpers";

// Fellows Lite runs on its own host (lite.localhost); the Fund site stays on localhost.

test.beforeEach(resetDb);
test.afterEach(closeExtraWindows);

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
  test("serves Lite on its own host, with its own header and none of Fund's pages", async ({ page }) => {
    await page.goto(lite("/"));
    await expect(page.getByRole("heading", { name: "Why Fellows Lite?" })).toBeVisible();
    await expect(page).toHaveTitle("Hack Club Fellows Lite™");
    const header = page.locator("header");
    await expect(header.getByRole("link", { name: "Hack Club Fellows Lite™" })).toBeVisible();
    await expect(header).not.toContainText(/Fellows Fund/i);
    // Fund is linked by its full address only: no Lite path leads to a Fund page.
    await expect(page.locator('a[href="/apply"], a[href="/submissions"], a[href="/docs"]')).toHaveCount(0);

    for (const path of ["/apply", "/submissions", "/docs", "/auth/hackclub/start", "/auth/hackclub/callback", "/lite/dashboard"]) {
      const res = await page.goto(lite(path));
      expect(res?.status(), path).toBe(404);
      expect(page.url(), path).toBe(lite(path));
    }
  });

  test("doesn't exist on the Fund address, and Fund's own pages don't mention it", async ({ page }) => {
    for (const path of ["/lite", "/lite/dashboard", "/lite/admin", "/lite/p/anything"]) {
      const res = await page.goto(path);
      expect(res?.status(), path).toBe(404);
    }
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /We back teenage hackers like/ })).toBeVisible();
    await expect(page).toHaveTitle("Hack Club Fellows Fund™");
    await expect(page.locator("header").getByRole("link", { name: "Apply" })).toBeVisible();
    // The home page, header links and footer point to Lite; the pages people work in do not.
    await expect(page.locator("header")).not.toContainText(/Fellows Lite/i);
    await page.goto("/docs");
    await expect(page.locator("main")).not.toContainText(/Fellows Lite/i);
  });

  test("signs in on Lite, joins with a timezone, and signs out to the Lite home page", async ({ page }) => {
    await liteSignIn(page, "ident!lite-new", "/dashboard");
    await expect(page).toHaveURL(lite("/join?next=%2Fdashboard"));
    // Prefilled from the browser.
    const browserZone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
    await expect(page.getByLabel("Your timezone")).toHaveValue(browserZone);
    await page.getByRole("button", { name: "Join Fellows Lite" }).click();
    await expect(page).toHaveURL(lite("/dashboard"));
    await expect(page.getByTestId("lite-balance")).toHaveText("0.00");
    expect(await query("SELECT timezone FROM lite_participants")).toEqual([{ timezone: browserZone }]);
    // A brand-new account made through Lite gets no Fund welcome.
    expect(await query("SELECT 1 FROM slack_dms")).toEqual([]);

    // The Lite session is Lite's alone.
    await page.goto("/submissions");
    await expect(page.getByRole("heading", { name: /^Mock / })).toBeVisible();

    await page.goto(lite("/dashboard"));
    // The tour holds the page until it is skipped.
    await skipTour(page);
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
    // Signed in there is no navigation bar, only the way back to the city.
    await expect(admin.locator("header")).toHaveCount(0);
    await expect(admin.getByRole("navigation", { name: "Main" }).getByRole("link")).toHaveText(["← Back to the city"]);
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
  await page.goto(lite("/hq"));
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

  // The dashboard shows the balance and nothing else: nothing has been paid yet.
  await page.goto(lite("/dashboard"));
  await expect(page.getByTestId("lite-balance")).toHaveText("0.00");
  await expect(page.getByTestId("lite-streak")).toHaveCount(0);
  await expect(page.getByTestId("lite-multiplier")).toHaveCount(0);
  await expect(page.getByTestId("lite-dash")).not.toContainText("pending");
  // HQ has the working detail: a 3-day streak, today's progress and each project's pending coins.
  await page.goto(lite("/hq"));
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
  await page.goto(lite("/hq"));
  await expect(page.getByTestId("lite-balance")).toHaveText("17.60");
  await expect(page.getByTestId("lite-pending")).toHaveText("7.65 coins pending (not paid yet)");
  await expect(page.getByTestId("lite-payouts")).toContainText("Synth #1");
  await page.goto(projectUrl);
  await expect(page.getByTestId("lite-ship-status")).toHaveText("Shipped");
  await expect(page.locator("body")).not.toContainText("E2E-INTERNAL");
  await expect(page.getByTestId("lite-visibility")).toContainText("public. anyone can see");

  // Public: listed on the Lite projects page and readable signed out, with a first name only.
  const visitor = await actor(browser);
  await visitor.goto(lite("/"));
  await expect(visitor.getByTestId("lite-directory")).toHaveCount(0);
  await visitor.locator("footer").getByRole("link", { name: "Projects" }).click();
  await expect(visitor).toHaveURL(lite("/projects"));
  await visitor.getByTestId("lite-directory").getByRole("link", { name: "Synth" }).click();
  await expect(visitor).toHaveURL(lite(`/p/${slug}`));
  await expect(visitor.getByTestId("public-owner")).toHaveText("by Test");
  await expect(visitor.getByTestId("public-ship")).toContainText("for people who can't read music");
  await expect(visitor.locator("main")).not.toContainText(/E2E-INTERNAL|example\.com@|17\.60|big-project/);

  // Hiding takes effect straight away.
  await page.getByRole("button", { name: "Hide this project" }).click();
  await expect(page.getByTestId("lite-visibility")).toContainText("hidden");
  expect((await visitor.goto(lite(`/p/${slug}`)))?.status()).toBe(404);
  await visitor.goto(lite("/projects"));
  await expect(visitor.getByTestId("lite-directory")).toHaveCount(0);
  await expect(visitor.locator("main")).toContainText("nothing has been released yet");

  // The earnings page for admins shows what was paid.
  await admin.goto(lite("/admin?status=approved"));
  await admin.getByRole("link", { name: "Synth #1" }).click();
  await admin.getByRole("link", { name: /Test ident!lite-maker/ }).click();
  await expect(admin.getByTestId("lite-admin-balance")).toHaveText("17.60 coins");
});

test.describe("the Lite home page", () => {
  test("shows every section in order, with Lite first in the comparison", async ({ page }) => {
    await page.goto(lite("/"));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("We back every teenage hacker. Including you.");
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(page.locator(".landing-hero .landing-eyebrow").first()).toHaveText("Open to every teenager. No application. No fee.");
    await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Why Fellows Lite?", "How it works:", "Lite or Fund?", "Who is behind this?", "Asked and answered:"]);
    await expect(page.getByTestId("hero-photo")).toHaveAttribute("src", "/fellows/san-francisco.jpeg");
    await expect.poll(() => page.getByTestId("hero-photo").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    await expect(page.getByRole("list", { name: "Past fellows" }).locator("li img").first()).toHaveAttribute("src", "/fellows/fellow-1.webp");
    await expect(page.locator("#how .cards > li")).toHaveCount(4);
    await expect(page.getByRole("columnheader")).toHaveText(["FELLOWS LITE™", "FELLOWS FUND™"]);
    await expect(page.getByRole("row", { name: /what you get/i }).getByRole("cell").first()).toHaveText("a reviewed, public project and a community of builders.");
    await expect(page.locator("main")).not.toContainText(/coin|streak|per hour/i);
    await expect(page.locator("#ready")).toHaveCount(0);
    await expect(page.locator(".bg-orbs")).toHaveCount(1);
  });

  test("starts sign-in from the hero, and offers the dashboard once signed in", async ({ page }) => {
    await page.goto(lite("/"));
    const nav = page.getByRole("navigation", { name: "Main" });
    await expect(nav.getByRole("link")).toHaveText(["How it works", "Lite or Fund?", "FAQ", "Sign in"]);
    await expect(page.getByRole("link", { name: "Join the Slack" })).toHaveAttribute("href", /^https:\/\/slack\.hackclub\.com\//);
    const pill = page.getByTestId("slack-pill");
    await expect(pill).toHaveAccessibleName("join 100k+ teenagers who build, on slack");
    await expect(pill.locator("img")).toHaveCount(3);

    await page.locator(".landing-hero").getByRole("link", { name: "Join FELLOWS LITE™" }).click();
    await approveAs(page, "ident!lite-hero");
    await expect(page).toHaveURL(lite("/join?next=%2Fdashboard"));
    await page.getByRole("button", { name: "Join Fellows Lite" }).click();
    await page.goto(lite("/"));
    await expect(nav.getByRole("link")).toHaveText(["How it works", "Lite or Fund?", "FAQ", "Dashboard", "Shop"]);
    await expect(page.locator(".landing-hero").getByRole("link", { name: "Go to your dashboard" })).toHaveAttribute("href", "/dashboard");
    await nav.getByRole("link", { name: "How it works" }).click();
    await expect(page).toHaveURL(lite("/#how"));
  });

  test("links to Fellows Fund from the callout, the list, the comparison and the footer", async ({ page }) => {
    await page.goto(lite("/"));
    const fund = new URL(page.url().replace("lite.", "")).origin;
    await expect(page.getByTestId("hero-callout")).toContainText("FELLOWS LITE™ leads to FELLOWS FUND™");
    await expect(page.getByTestId("hero-callout")).toContainText("the fund accepts 5% of applicants.");
    await expect(page.getByTestId("hero-callout").getByRole("link", { name: "FELLOWS FUND™" })).toHaveAttribute("href", fund);
    await expect(page.locator("#why-section").getByRole("link", { name: "FELLOWS FUND™" })).toHaveAttribute("href", fund);
    await expect(page.locator("footer nav div").first().getByRole("link")).toHaveText(["Join FELLOWS LITE™", "Projects", "FELLOWS FUND™", "FAQ"]);
    await expect(page.locator("footer").getByRole("link", { name: "Privacy and terms" })).toBeVisible();

    await page.getByTestId("compare-note").getByRole("link", { name: "apply to the fund" }).click();
    // the Fund apply page asks for a Hack Club sign-in first
    await expect(page).toHaveURL(new RegExp(`^${fund}/test-oauth/hackclub/oauth/authorize`));
  });

  test("answers the first question up front and is honest about the path to the Fund", async ({ page }) => {
    await page.goto(lite("/"));
    const questions = page.locator("#faq .accordion-trigger > span:first-child");
    await expect(questions).toHaveText([
      "Is there really no application?",
      "What does it cost?",
      "Can I work in a team?",
      "What counts as work?",
      "Will my project be public?",
      "How is this different from Fellows Fund™?",
      "Does this lead to Fellows Fund™?",
      "What is Hack Club?",
    ]);
    await expect(page.locator("#faq .accordion-trigger").first()).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator("#faq .accordion-trigger[aria-expanded=true]")).toHaveCount(1);
    await page.getByRole("button", { name: /Does this lead to Fellows Fund/ }).click();
    await expect(page.locator("#faq")).toContainText("there is no automatic path: you still apply, and the fund accepts 5% of applicants.");
  });
});
