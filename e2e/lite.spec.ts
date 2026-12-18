import { expect, test, type Browser, type Page } from "@playwright/test";
import { LITE_URL } from "../playwright.config";
import { approveAs, ariDecides, closeExtraWindows, sentToAri, openPanel, packShip, query, resetDb, skipTour } from "./helpers";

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
  // This test is about building and shipping; the guided first run has its own in lite-onboarding.spec.ts.
  await query("UPDATE lite_participants SET timezone = 'UTC', tour_seen_at = now()");
}

const iso = (daysAgo: number, hhmm: string) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return `${d.toISOString().slice(0, 10)}T${hhmm}:00Z`;
};

/** An instant some minutes before now: for time recorded today. */
const ago = (minutes: number) => new Date(Math.floor(Date.now() / 60_000) * 60_000 - minutes * 60_000).toISOString();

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
  await admin.getByLabel("Alt coins per hour").fill("-4");
  await admin.getByRole("button", { name: "Set rate" }).click();
  await expect(admin.getByRole("alert").filter({ hasText: "enter alt coins per hour" })).toBeVisible();
  await admin.getByLabel("Alt coins per hour").fill("10");
  await admin.getByRole("button", { name: "Set rate" }).click();
  await expect(admin.getByTestId("lite-rate")).toHaveText("10.00 alt coins per hour");
  // The rate has been in force for a while.
  await query("UPDATE lite_rates SET effective_at = now() - interval '10 days'");

  // Join, then start a project: connecting Hackatime comes back to the packing table.
  await join(page, sub);
  await page.goto(lite("/hq"));
  // With no project the packing table is where one is started, and the workbench points to it.
  await expect(page.locator('.garage-control[data-object="table"]')).toContainText("start your project here");
  await (await openPanel(page, "bench")).getByRole("link", { name: "Start a project" }).click();
  await expect(page).toHaveURL(lite("/hq?at=table&start=1"));
  const startAt = page.getByTestId("panel-table");
  await expect(startAt).toBeVisible();
  await startAt.getByRole("link", { name: "Connect Hackatime" }).click();
  await approveAs(page, sub);
  await expect(page).toHaveURL(lite("/hq?at=table&start=1"));
  await page.getByLabel("Project name").fill("Synth");
  await page.getByLabel("What are you building?").fill("a synth you play from your keyboard, for people who can't read music");
  await page.getByRole("checkbox", { name: /big-project/ }).check();
  await page.getByRole("button", { name: "Create project" }).click();
  // Back in the garage with the new project on the workbench, and told so once.
  await expect(page).toHaveURL(/\/hq\?at=bench&project=[0-9a-f-]{36}/);
  await expect(page.getByTestId("garage-notices")).toContainText("your project is ready");
  await expect(page).not.toHaveURL(/created=/);
  await expect(page.getByTestId("panel-bench")).toBeVisible();
  const [{ id: projectId }] = await query<{ id: string }>("SELECT id FROM lite_projects");
  await expect(page.getByTestId("lite-visibility")).toContainText("public once your first ship is approved");
  // The old project address leads into the garage.
  await page.goto(lite(`/projects/${projectId}`));
  await expect(page).toHaveURL(lite(`/hq?project=${projectId}`));
  // Nothing to ship on day one: the table takes a draft, and offers no way to send it.
  await expect(page.locator('.garage-control[data-object="table"]')).toContainText("pack ship #1");
  const empty = await packShip(page, { codeUrl: "https://github.com/orpheus/synth", playableUrl: "https://synth.example.com", screenshot: true, description: "eight keys" });
  await expect(empty.getByTestId("lite-ship-covers")).toContainText("no complete days to pay yet");
  await expect(empty.getByRole("button", { name: /Send ship/ })).toHaveCount(0);
  await expect(empty.getByRole("button", { name: "Keep as a draft" })).toBeVisible();

  // Pretend the project is three days old, with coding on the two days before today.
  await query("UPDATE lite_projects SET created_at = now() - interval '3 days'");
  await page.request.post("/test-oauth/hackatime/control", {
    form: { json: JSON.stringify({ sub, spans: { project: "big-project", ranges: [[iso(2, "12:00"), iso(2, "12:45")], [iso(1, "12:00"), iso(1, "13:00")]] } }) },
  });

  // Business work today, recorded with Lapse: 45 minutes that Hackatime reports like any other time on the project.
  await page.request.post("/test-oauth/hackatime/control", {
    form: {
      json: JSON.stringify({
        sub,
        spans: { project: "big-project", ranges: [[iso(2, "12:00"), iso(2, "12:45")], [iso(1, "12:00"), iso(1, "13:00")], [ago(46), ago(1)]] },
        lapse: [{ project: "big-project", id: "e2e-1", range: [ago(46), ago(1)] }],
      }),
    },
  });
  await page.goto(lite("/hq"));
  const bench = await openPanel(page, "bench");
  // Nobody types how long it took, and the rule about AI is stated before anything is written.
  await expect(bench.getByLabel(/how long/i)).toHaveCount(0);
  await expect(bench.getByTestId("journal-rules")).toContainText("no AI, at all");
  await expect(bench.getByTestId("journal-time")).toContainText("time is counted automatically through hackatime");
  const add = bench.getByRole("button", { name: "Add to today" });
  await bench.getByLabel("Journal entry").fill("too short");
  await expect(add).toBeDisabled();
  await bench
    .getByLabel("Journal entry")
    .fill(
      "## what i got done\n\n- asked five friends what they'd pay for it. **nobody** would pay anything\n- two music teachers asked whether a whole class could use it at once\n\n## what i learned\n\nthe person who pays isn't the person who plays. a teacher buys for thirty kids at a time.\n\n## how i thought about it\n\ni was pricing it for one player. next i'll write down what a classroom plan would have to include.",
    );
  // Still needs to be told which kind of work it was.
  await expect(add).toBeDisabled();
  await bench.getByRole("radio", { name: /Business/ }).check();
  // The preview shows it formatted, and the text survives going back.
  await bench.getByRole("tab", { name: "Preview" }).click();
  await expect(bench.getByTestId("journal-preview").getByRole("listitem")).toHaveCount(2);
  await bench.getByRole("tab", { name: "Write" }).click();
  await bench.getByLabel("Lapse recording (optional)").fill("https://example.com/not-lapse");
  await add.click();
  await expect(page.getByRole("alert").filter({ hasText: /lapse recording/i })).toBeVisible();
  await bench.getByLabel("Lapse recording (optional)").fill("https://lapse.hackclub.com/timelapse/e2e-1");
  await add.click();
  await expect(page.getByTestId("garage-notices")).toContainText("added to today");
  // Still at the workbench: the recording's 45 minutes are today's business time, and nothing was added on top.
  await expect(page.getByTestId("panel-bench")).toBeVisible();
  await expect(page.getByTestId("bench-today")).toContainText("0h 00m technical, 0h 45m business");
  const entry = page.getByTestId("lite-entry").first();
  await expect(entry.getByTestId("lite-entry-kind")).toContainText("business");
  await expect(entry.getByTestId("journal").getByRole("listitem")).toHaveCount(2);
  await expect(page.getByTestId("lite-entries")).toContainText("two music teachers");
  await expect(page.getByTestId("lite-days").locator("tbody tr")).toHaveCount(3);

  // The dashboard shows the balance and nothing else: nothing has been paid yet.
  await page.goto(lite("/dashboard"));
  await expect(page.getByTestId("lite-balance")).toHaveText("0.00");
  await expect(page.getByTestId("lite-streak")).toHaveCount(0);
  await expect(page.getByTestId("lite-multiplier")).toHaveCount(0);
  await expect(page.getByTestId("lite-dash")).not.toContainText("pending");
  // HQ has the working detail, always on screen: a 3-day streak, today's progress and the balance.
  await page.goto(lite("/hq"));
  const strip = page.getByTestId("lite-stats");
  await expect(strip).toBeVisible();
  await expect(page.getByTestId("lite-streak")).toHaveText("3 days");
  await expect(page.getByTestId("lite-multiplier")).toHaveText("1.02x");
  await expect(page.getByTestId("lite-today")).toContainText("today counts");
  await expect(strip.getByText("45 / 30 min")).toBeVisible();
  await expect(strip.getByTestId("lite-read")).toContainText("hackatime read");
  // Three days running: the room is at 3 of 7, and today already counted.
  await openPanel(page, "calendar");
  await expect(strip).toBeVisible();
  await expect(page.getByTestId("garage-condition")).toContainText("the room is at 3 of 7");
  await expect(page.getByTestId("garage-tomorrow")).toContainText("today counted");
  await expect(page.getByTestId("garage")).toHaveAttribute("data-open", "calendar");
  // Each project's pending coins are on the whiteboard.
  await openPanel(page, "board");
  await expect(page.getByTestId("panel-calendar")).toBeHidden();
  // 45 min at 1.00x + 60 min at 1.01x + today's 45 min at 1.02x, at 10 coins an hour.
  await expect(page.getByTestId("lite-pending")).toHaveText("25.25 alt coins pending (not paid yet)");
  await expect(page.getByTestId("lite-balance")).toHaveText("0.00");

  // Ship: covers the two complete days, not today.
  // A code link we can't open is refused by the server, which sends the table back to the stage it is on.
  let table = await packShip(page, { codeUrl: "https://example.com/synth.zip", playableUrl: "https://synth.example.com", screenshot: true, description: "first playable version: eight keys, one waveform" });
  await expect(table.getByTestId("lite-ship-covers")).toContainText("covers 2 days");
  await expect(table.getByTestId("lite-ship-covers")).toContainText("17.60 alt coins if approved");
  await table.getByRole("button", { name: "Keep as a draft" }).click();
  await expect(table.getByTestId("pack-stage")).toContainText("1 of 4");
  await expect(table.getByRole("alert")).toBeVisible();
  await table.getByLabel("Code URL").fill("https://github.com/orpheus/synth");
  for (const n of [2, 3, 4]) {
    await table.getByRole("button", { name: "Next" }).click();
    await expect(table.getByTestId("pack-stage")).toContainText(`${n} of 4`);
  }
  // Everything else was kept. Keep it as a draft first: the table says so and the box stays on it.
  await expect(table.locator(".pack-contents")).toContainText("first playable version: eight keys, one waveform");
  await table.getByRole("button", { name: "Keep as a draft" }).click();
  await expect(page.getByTestId("garage-notices")).toContainText("ship #1 is kept as a draft");
  await expect(page.locator('.garage-control[data-object="table"]')).toContainText("ship #1 is half packed");
  expect(await query("SELECT status FROM lite_ships")).toEqual([{ status: "draft" }]);
  // The draft comes back as it was left; send it.
  table = await packShip(page);
  await expect(table.locator(".pack-contents")).toContainText("https://github.com/orpheus/synth");
  await table.getByRole("button", { name: "Send ship #1" }).click();
  await expect(page.getByTestId("garage-notices")).toContainText("ship #1 is with the reviewer");
  await expect(page).not.toHaveURL(/ship=/);
  await expect(page.locator('.garage-control[data-object="table"]')).toContainText("ship #1 is with the reviewer");
  await openPanel(page, "boxes");
  await expect(page.getByTestId("lite-ship-status")).toHaveText("Under review");
  // Nothing is public while it's under review.
  const [{ slug }] = await query<{ slug: string }>("SELECT slug FROM lite_projects");
  expect((await page.goto(lite(`/p/${slug}`)))?.status()).toBe(404);

  // Ari's reviewer sends it back, the participant fixes it, Ari approves. A Lite admin only reviews the business time.
  // This ship covers two days of code and no business time, so there is nothing for an admin to do.
  await sentToAri();
  await admin.goto(lite("/admin?status=submitted"));
  await expect(admin.getByTestId("lite-admin-todo")).toHaveText("—");
  await admin.getByRole("link", { name: "Synth #1" }).click();
  await expect(admin.getByTestId("lite-admin-total")).toHaveText("17.60");
  await expect(admin.getByTestId("lite-admin-days").locator("tbody tr")).toHaveCount(3);
  await expect(admin.getByRole("button", { name: "Record decision" })).toHaveCount(0);
  await sentToAri();
  await admin.reload();
  await expect(admin.getByTestId("lite-ari-state")).toContainText(/AR-E2E-\d+/);
  // A delivery that isn't signed with Ari's secret decides nothing.
  expect((await ariDecides(page, { decision: "approved", secret: "whsec_someone-else" })).status()).toBe(401);
  await admin.reload();
  await expect(admin.getByTestId("lite-admin-status")).toHaveText("Pending");
  expect((await ariDecides(page, { decision: "changes", note: "say who this is for in the description" })).status()).toBe(200);
  await admin.reload();
  await expect(admin.getByTestId("lite-admin-status")).toHaveText("Needs changes");

  await page.goto(lite("/hq"));
  await expect(page.locator('.garage-control[data-object="table"]')).toContainText("ship #1 needs changes");
  await openPanel(page, "boxes");
  await expect(page.getByTestId("lite-ship-history")).toContainText("say who this is for");
  table = await packShip(page, { description: "first playable version, for people who can't read music" });
  await expect(table.getByTestId("lite-ship-note")).toContainText("say who this is for");
  await table.getByRole("button", { name: "Send ship #1" }).click();
  await expect(page.getByTestId("garage-notices")).toContainText("ship #1 is with the reviewer");

  await admin.reload();
  await expect(admin.getByTestId("lite-admin-status")).toHaveText("Pending");
  // Sent to Ari again, as an update to the same ship.
  await sentToAri();
  await admin.reload();
  await expect(admin.getByTestId("lite-ari-state")).toContainText(/AR-E2E-\d+/);
  expect((await ariDecides(page, { decision: "approved", internal: "E2E-INTERNAL real project, hours match" })).status()).toBe(200);
  await admin.reload();
  await expect(admin.getByTestId("lite-admin-status")).toHaveText("Approved");
  await expect(admin.getByTestId("lite-admin-review")).toHaveCount(2);
  await expect(admin.getByTestId("lite-admin-review").last()).toContainText("in ari by ari-reviewer@example.com");
  await expect(admin.getByTestId("lite-ari-hours")).toContainText("approved in full");

  // Paid: the balance has the two days, today is still pending, and the justification never shows.
  await page.goto(lite("/dashboard"));
  await expect(page.getByTestId("lite-balance")).toHaveText("17.60");
  await page.goto(lite("/hq"));
  await expect(page.getByTestId("lite-balance")).toHaveText("17.60");
  await expect(page.getByTestId("lite-pending")).toHaveText("7.65 alt coins pending (not paid yet)");
  await openPanel(page, "jar");
  await expect(page.getByTestId("jar-balance")).toHaveText("17.60");
  await expect(page.getByTestId("jar-pending")).toHaveText("7.65");
  await expect(page.getByTestId("lite-payouts")).toContainText("Synth #1");
  await openPanel(page, "boxes");
  await expect(page.getByTestId("lite-ship-status")).toHaveText("Shipped");
  // One approved ship, one trophy; 1h 45m shipped is a long way from the first item.
  await openPanel(page, "shelf");
  await expect(page.getByTestId("shelf-trophies").getByRole("listitem")).toHaveText([/Synth #1/]);
  await expect(page.getByTestId("shelf-hours")).toContainText("1h 45m shipped in 1 approved ship");
  await expect(page.locator("body")).not.toContainText("E2E-INTERNAL");
  // The next ship starts from the last one.
  await expect(page.locator('.garage-control[data-object="table"]')).toContainText("pack ship #2");
  await openPanel(page, "board");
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
  await expect(page.getByTestId("garage-notices")).toContainText("your project is hidden");
  await expect(page.getByTestId("panel-board")).toBeVisible();
  await expect(page.getByTestId("lite-visibility")).toContainText("hidden");
  expect((await visitor.goto(lite(`/p/${slug}`)))?.status()).toBe(404);
  await visitor.goto(lite("/projects"));
  await expect(visitor.getByTestId("lite-directory")).toHaveCount(0);
  await expect(visitor.locator("main")).toContainText("nothing has been released yet");

  // The earnings page for admins shows what was paid.
  await admin.goto(lite("/admin?status=approved"));
  await admin.getByRole("link", { name: "Synth #1" }).click();
  await admin.getByRole("link", { name: /Test ident!lite-maker/ }).click();
  await expect(admin.getByTestId("lite-admin-balance")).toHaveText("17.60 alt coins");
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
