import { expect, test, type Browser, type Page } from "@playwright/test";
import { LITE_URL } from "../playwright.config";
import { approveAs, ariDecides, sentToAri, attachScreenshot, closeExtraWindows, openPanel, packShip, query, resetDb, type GaragePanel } from "./helpers";

// HQ is a garage: a room whose objects open everything a participant does.
// See openspec/changes/lite-hq-garage.

test.beforeEach(resetDb);
test.afterEach(closeExtraWindows);

const lite = (path: string) => `${LITE_URL}${path}`;
const PANELS: GaragePanel[] = ["bench", "table", "board", "boxes", "shelf", "jar", "calendar", "fuse"];
const control = (page: Page, id: string) => page.locator(`.garage-control[data-object="${id}"]`);
const notices = (page: Page) => page.getByTestId("garage-notices");
const hasWebGL = (page: Page) => page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"));

const iso = (daysAgo: number, hhmm: string) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return `${d.toISOString().slice(0, 10)}T${hhmm}:00Z`;
};

async function signIn(page: Page, sub: string, path: string) {
  await page.goto(lite(path));
  await approveAs(page, sub);
}

/** Signs in and joins, in UTC, with the tour already seen. */
async function join(page: Page, sub: string) {
  await signIn(page, sub, "/dashboard");
  await page.getByRole("button", { name: "Join Fellows Lite" }).click();
  await expect(page).toHaveURL(lite("/dashboard"));
  await query("UPDATE lite_participants SET timezone = 'UTC', tour_seen_at = now()");
  // The tour was started for the first visit; load the dashboard again without it.
  await page.goto(lite("/dashboard"));
  await expect(page.getByTestId("lite-places")).toBeVisible();
}

async function setRate(browser: Browser) {
  const admin = await (await browser.newContext()).newPage();
  await signIn(admin, "ident!e2e-admin", "/admin/rate");
  await admin.getByLabel("Alt coins per hour").fill("10");
  await admin.getByRole("button", { name: "Set rate" }).click();
  await expect(admin.getByTestId("lite-rate")).toHaveText("10.00 alt coins per hour");
  await query("UPDATE lite_rates SET effective_at = now() - interval '10 days'");
  return admin;
}

/** Starts a project from the garage, connecting Hackatime on the way if it isn't yet. */
async function startProject(page: Page, sub: string, name: string, hackatimeProject = "big-project") {
  await page.goto(lite("/hq?at=table&start=1"));
  // The whiteboard holds the same fields for the project on the bench, so everything is found at the table.
  const table = page.getByTestId("panel-table");
  await expect(table.getByTestId("garage-start")).toBeVisible();
  const connect = table.getByRole("link", { name: "Connect Hackatime" });
  if (await connect.isVisible()) {
    await connect.click();
    await approveAs(page, sub);
  }
  await table.getByLabel("Project name").fill(name);
  await table.getByLabel("What are you building?").fill(`${name}: something small that people around me asked for`);
  await table.getByRole("checkbox", { name: new RegExp(hackatimeProject) }).check();
  await table.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(/\/hq\?at=bench&project=[0-9a-f-]{36}/);
}

/** An hour of coding on each of the two days before today, on a project that is three days old. */
const JOURNAL =
  "showed it to the robotics club. three of them wanted it for practice, and one asked whether it could run on the school laptops without installing anything.\n\n- what i learned: schools lock their laptops down, so anything that needs installing is dead on arrival\n- how i thought about it: i had assumed a download was fine. now the browser version comes first, and the installer can wait.";

/** An instant some minutes before now: for time recorded today. */
const ago = (minutes: number) => new Date(Math.floor(Date.now() / 60_000) * 60_000 - minutes * 60_000).toISOString();

async function twoDays(page: Page, sub: string, more: [string, string][] = []) {
  await query("UPDATE lite_projects SET created_at = now() - interval '3 days'");
  await page.request.post("/test-oauth/hackatime/control", {
    form: { json: JSON.stringify({ sub, spans: { project: "big-project", ranges: [[iso(2, "12:00"), iso(2, "13:00")], [iso(1, "12:00"), iso(1, "13:00")], ...more] } }) },
  });
}

test("the whole loop from the garage: start a project, log, pack and send a ship, get paid", async ({ page, browser }) => {
  test.slow();
  const sub = "ident!lite-garage";
  const admin = await setRate(browser);
  await join(page, sub);

  // Into HQ from the city's links: no project yet, and no power until Hackatime is connected.
  await page.getByTestId("lite-places").locator("[data-place=hq]").click();
  await expect(page).toHaveURL(lite("/hq"));
  await expect(page).toHaveTitle("Your garage — Hack Club Fellows Lite");
  await expect(page.getByRole("navigation", { name: "Garage" }).locator(".garage-control-name")).toHaveText(["workbench", "packing table", "whiteboard", "boxes", "trophy shelf", "alt coin jar", "calendar", "fuse box", "garage door"]);
  await expect(control(page, "fuse")).toContainText("no power: connect hackatime");
  await expect(page.getByTestId("lite-read")).toHaveText("hackatime not read yet");
  // The packing table is where a project is started, and the old address leads to it.
  await expect((await openPanel(page, "table")).getByTestId("garage-start")).toBeVisible();
  await page.goto(lite("/projects/new"));
  await expect(page).toHaveURL(lite("/hq?at=table&start=1"));
  await startProject(page, sub, "Synth");
  await expect(notices(page)).toContainText("your project is ready");
  await expect(control(page, "fuse")).toContainText("hackatime connection");

  // Business work at the workbench: 40 minutes recorded with Lapse today, which Hackatime reports with the project's other time.
  const today: [string, string] = [ago(41), ago(1)];
  // Time counts from when the project was started, so it was started a few days ago.
  await query("UPDATE lite_projects SET created_at = now() - interval '3 days'");
  const bench = page.getByTestId("panel-bench");
  await expect(bench).toBeVisible();
  await page.request.post("/test-oauth/hackatime/control", {
    form: { json: JSON.stringify({ sub, spans: { project: "big-project", ranges: [today] }, lapse: [{ project: "big-project", id: "garage-1", range: today }] }) },
  });
  await bench.getByRole("radio", { name: /Business/ }).check();
  await bench.getByLabel("Journal entry").fill(JOURNAL);
  await bench.getByLabel("Lapse recording (optional)").fill("https://lapse.hackclub.com/timelapse/garage-1");
  await bench.getByRole("button", { name: "Add to today" }).click();
  await expect(notices(page)).toContainText("added to today");
  await expect(bench.getByTestId("lite-entries")).toContainText("robotics club");
  await expect(page.getByTestId("lite-stats").getByText("40 / 30 min")).toBeVisible();
  await expect(page.getByTestId("lite-today")).toHaveText("today counts.");

  // Two days of coding behind it, then pack and send.
  await twoDays(page, sub, [today]);
  await page.goto(lite("/hq"));
  await expect(page.getByTestId("lite-streak")).toHaveText("3 days");
  const table = await packShip(page, { codeUrl: "https://github.com/orpheus/synth", playableUrl: "https://synth.example.com", screenshot: true, description: "first playable version, for people who can't read music" });
  // 1h at 1.00x and 1h at 1.01x, at 10 coins an hour.
  await expect(table.getByTestId("lite-ship-covers")).toContainText("this ship covers 2 days");
  await expect(table.getByTestId("lite-ship-covers")).toContainText("20.10 alt coins if approved");
  await table.getByRole("button", { name: "Send ship #1" }).click();
  await expect(notices(page)).toContainText("ship #1 is with the reviewer");
  await expect(page).toHaveURL(/\/hq\?project=[0-9a-f-]{36}$/);
  await expect(page.getByTestId("garage-panel")).toBeHidden();

  // It is in the boxes; nothing on the shelf or in the jar yet.
  const boxes = await openPanel(page, "boxes");
  await expect(boxes.getByTestId("lite-ship-history").getByRole("listitem")).toHaveText([/Synth #1.*Under review.*20\.10 if approved/]);
  await expect((await openPanel(page, "shelf")).getByText("no trophies yet")).toBeVisible();
  await expect((await openPanel(page, "jar")).getByTestId("jar-balance")).toHaveText("0.00");
  // While it is with the reviewer the next one can only be kept as a draft.
  await expect(control(page, "table")).toContainText("ship #1 is with the reviewer");

  await admin.goto(lite("/admin?status=submitted"));
  await admin.getByRole("link", { name: "Synth #1" }).click();
  // Nobody decides here: the ship is with Ari, and Ari's answer is what pays.
  await expect(admin.getByRole("button", { name: "Record decision" })).toHaveCount(0);
  expect((await ariDecides(page, { decision: "approved", internal: "GARAGE-INTERNAL hours match the repo" })).status()).toBe(200);
  await admin.reload();
  await expect(admin.getByTestId("lite-admin-status")).toHaveText("Approved");

  // Paid: the trophy, the payout and the balance in the strip.
  await page.goto(lite("/hq"));
  await expect(page.getByTestId("lite-balance")).toHaveText("20.10");
  const shelf = await openPanel(page, "shelf");
  await expect(shelf.getByTestId("shelf-trophies").getByRole("listitem")).toHaveCount(1);
  await expect(shelf.getByTestId("shelf-hours")).toContainText("2h 00m shipped in 1 approved ship. 8h 00m more brings a proper workbench.");
  const jar = await openPanel(page, "jar");
  await expect(jar.getByTestId("jar-balance")).toHaveText("20.10");
  await expect(jar.getByTestId("lite-payouts").locator("tbody tr")).toHaveText([/Synth #1.*20\.10/]);
  await expect((await openPanel(page, "boxes")).getByTestId("lite-ship-status")).toHaveText("Shipped");
  await expect(page.locator("body")).not.toContainText("GARAGE-INTERNAL");
  // The strip was there throughout.
  await expect(page.getByTestId("lite-stats")).toBeVisible();

  // Out through the door.
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("garage-panel")).toBeHidden();
  await control(page, "door").click();
  await expect(page).toHaveURL(lite("/dashboard"));
  await expect(page.getByTestId("lite-balance")).toHaveText("20.10");
});

test("opens, switches and closes panels without asking the server, and keeps the address in step", async ({ page }) => {
  await join(page, "ident!lite-panels");
  await page.goto(lite("/hq"));
  await expect(page.getByTestId("garage-panel")).toBeHidden();
  const documents: string[] = [];
  page.on("request", (r) => r.resourceType() === "document" && documents.push(r.url()));

  for (const id of PANELS) {
    await openPanel(page, id);
    await expect(page).toHaveURL(lite(`/hq?at=${id}`));
    await expect(page.locator(".garage-panel-body:visible")).toHaveCount(1);
    await expect(page.getByTestId("lite-stats")).toBeVisible();
  }
  await expect(page.getByRole("dialog", { name: "Fuse box" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("garage-panel")).toBeHidden();
  await expect(control(page, "fuse")).toBeFocused();
  await expect(page).toHaveURL(lite("/hq"));
  // By keyboard: Enter on a control opens it.
  await control(page, "jar").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Alt coin jar" })).toBeVisible();
  // Back and forward walk through what was opened.
  await page.goBack();
  await expect(page.getByTestId("garage-panel")).toBeHidden();
  await page.goBack();
  await expect(page.getByRole("dialog", { name: "Fuse box" })).toBeVisible();
  expect(documents).toEqual([]);

  // A panel's address opens it directly, and one that doesn't exist opens nothing.
  await page.goto(lite("/hq?at=calendar"));
  await expect(page.getByRole("dialog", { name: "Calendar" })).toBeVisible();
  await expect(page.getByTestId("garage-condition")).toContainText("the room is at 0 of 7");
  await expect(page.getByTestId("garage-tomorrow")).toHaveText("a productive day today brings it to 1. a missed day brings it to 0.");
  await page.goto(lite("/hq?at=attic"));
  await expect(page.getByTestId("garage-controls")).toBeVisible();
  await expect(page.getByTestId("garage-panel")).toBeHidden();
});

test("comes back to the panel that was asked for after signing in", async ({ page, browser }) => {
  const sub = "ident!lite-return";
  await join(page, sub);
  const later = await (await browser.newContext()).newPage();
  await signIn(later, sub, "/hq?at=jar");
  await expect(later).toHaveURL(lite("/hq?at=jar"));
  await expect(later.getByRole("dialog", { name: "Alt coin jar" })).toBeVisible();
});

test("the fuse box connects Hackatime and the power comes on", async ({ page }) => {
  const sub = "ident!lite-fuse";
  await join(page, sub);
  await page.goto(lite("/hq"));
  await expect(control(page, "fuse")).toHaveClass(/warn/);
  const fuse = await openPanel(page, "fuse");
  await expect(fuse.getByTestId("fuse-status")).toContainText("the garage has no power");
  // Refusing leaves it off, and says so.
  await fuse.getByRole("link", { name: "Connect Hackatime" }).click();
  await page.getByRole("link", { name: "Deny" }).click();
  await expect(page).toHaveURL(lite("/hq?at=fuse"));
  await expect(notices(page).getByRole("alert")).toContainText("hackatime wasn't connected");
  await expect(control(page, "fuse")).toHaveClass(/warn/);

  await page.getByTestId("panel-fuse").getByRole("link", { name: "Connect Hackatime" }).click();
  await approveAs(page, sub);
  await expect(page).toHaveURL(lite("/hq?at=fuse"));
  await expect(page.getByTestId("fuse-status")).toContainText("hackatime is connected");
  await expect(control(page, "fuse")).not.toHaveClass(/warn/);
  await expect(page.getByTestId("lite-connect")).toHaveCount(0);
});

test("shows one project at a time, switched at the whiteboard", async ({ page, browser }) => {
  const sub = "ident!lite-two";
  await join(page, sub);
  await startProject(page, sub, "Synth");
  const [{ id: synth }] = await query<{ id: string }>("SELECT id FROM lite_projects");
  await startProject(page, sub, "Tracker", "almost-there");
  // The newest project is the one on the bench.
  await expect(page.getByTestId("bench-today")).toContainText("today on Tracker");
  const board = await openPanel(page, "board");
  await expect(board.getByTestId("lite-projects").getByRole("listitem")).toHaveCount(2);
  await expect(board.locator("[data-active]")).toContainText("Tracker · on the bench");
  await board.getByRole("button", { name: "Work on Synth" }).click();
  await expect(notices(page)).toContainText("Synth is on the workbench now");
  await expect(page.getByTestId("panel-board")).toBeVisible();
  await expect(page.getByTestId("panel-board").locator("[data-active]")).toContainText("Synth");
  await expect(page.getByTestId("bench-today")).toContainText("today on Synth");
  // It stays that way on the next visit.
  await page.goto(lite("/hq?at=bench"));
  await expect(page.getByTestId("bench-today")).toContainText("today on Synth");
  // Renaming it at the whiteboard keeps the garage on it.
  const again = await openPanel(page, "board");
  await again.getByLabel("Project name").fill("Synth II");
  await again.getByRole("button", { name: "Save changes" }).click();
  await expect(notices(page)).toContainText("saved.");
  await expect(page.getByTestId("panel-board").locator("[data-active]")).toContainText("Synth II");

  // An old project address opens the garage on that project, only for its owner.
  const [, { id: tracker }] = await query<{ id: string }>("SELECT id FROM lite_projects ORDER BY created_at");
  await page.goto(lite(`/projects/${tracker}`));
  await expect(page).toHaveURL(lite(`/hq?project=${tracker}`));
  await expect(page.getByTestId("bench-today")).toContainText("today on Tracker");
  const other = await (await browser.newContext()).newPage();
  await join(other, "ident!lite-stranger");
  expect((await other.goto(lite(`/projects/${synth}`)))?.status()).toBe(404);
  // Someone else's project in the address is ignored.
  await other.goto(lite(`/hq?at=bench&project=${synth}`));
  await expect(other.getByTestId("panel-bench").getByTestId("garage-no-project")).toBeVisible();
  await expect(other.locator("body")).not.toContainText("Synth");
});

test("asks a narrow window to use a desktop, and shows nothing else", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 800 } })).newPage();
  const scripts: string[] = [];
  await join(page, "ident!lite-narrow");
  page.on("request", (r) => r.resourceType() === "script" && scripts.push(new URL(r.url()).pathname));
  await page.goto(lite("/hq?at=table"));
  await expect(page.getByTestId("garage-desktop-only")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("HQ is built for a desktop.");
  await expect(page.getByTestId("garage-controls")).toHaveCount(0);
  await expect(page.getByTestId("garage-panel")).toHaveCount(0);
  await expect(page.getByTestId("lite-stats")).toHaveCount(0);
  await expect(page.getByTestId("garage-canvas")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole("link", { name: "Back to the city" }).click();
  await expect(page).toHaveURL(lite("/dashboard"));

  // The room's code is its own chunk, and the narrow window never asked for it.
  const wide = await (await browser.newContext()).newPage();
  const wideScripts: string[] = [];
  wide.on("request", (r) => r.resourceType() === "script" && wideScripts.push(new URL(r.url()).pathname));
  await signIn(wide, "ident!lite-narrow", "/hq");
  await expect(wide.getByTestId("garage-controls")).toBeVisible();
  if (await hasWebGL(wide)) {
    await expect(wide.getByTestId("garage-canvas")).toHaveCount(1, { timeout: 25_000 });
    expect(wideScripts.filter((u) => !scripts.includes(u)).length).toBeGreaterThan(0);
  }
});

test("with reduced motion, says the ship was sent and still opens everything", async ({ browser }) => {
  test.slow();
  const sub = "ident!lite-still";
  await setRate(browser);
  const page = await (await browser.newContext({ reducedMotion: "reduce" })).newPage();
  await join(page, sub);
  await startProject(page, sub, "Synth");
  await twoDays(page, sub);
  await page.goto(lite("/hq"));
  await expect(page.getByTestId("garage")).toHaveAttribute("data-mode", (await hasWebGL(page)) ? "still" : "controls");
  if (await hasWebGL(page)) {
    // The box and the monitor show the same content, but nothing moves for it: the view stays where opening the panel put it.
    const canvas = page.getByTestId("garage-canvas");
    await expect(canvas).toHaveCount(1, { timeout: 25_000 });
    const bench = await openPanel(page, "bench");
    await bench.getByLabel("Journal entry").fill("held still");
    await expect(canvas).toHaveAttribute("data-monitor", "held still");
    const packing = await openPanel(page, "table");
    await packing.locator("[data-testid=table-projects] [data-active] a").click();
    await packing.getByLabel("Code URL").fill("https://github.com/orpheus/synth");
    await expect.poll(async () => JSON.parse((await canvas.getAttribute("data-box")) ?? "{}")).toMatchObject({ mode: "pack", open: true, name: "Synth", slip: ["https://github.com/orpheus/synth", ""] });
    await expect(canvas).toHaveAttribute("data-view", "table");
  }
  const table = await packShip(page, { codeUrl: "https://github.com/orpheus/synth", playableUrl: "https://synth.example.com", screenshot: true, description: "first playable version" });
  await table.getByRole("button", { name: "Send ship #1" }).click();
  await expect(notices(page)).toContainText("ship #1 is with the reviewer");
  for (const id of PANELS) await openPanel(page, id);
  if (await hasWebGL(page)) {
    // Nothing is animating: the room stops drawing.
    const canvas = page.getByTestId("garage-canvas");
    await expect(canvas).toHaveCount(1, { timeout: 25_000 });
    await page.waitForTimeout(3000);
    const before = await canvas.getAttribute("data-frames");
    await page.waitForTimeout(1500);
    expect(await canvas.getAttribute("data-frames")).toBe(before);
  }
});

test("the room itself: hovering names an object, clicking opens it, and it stops drawing when nothing changes", async ({ page }) => {
  // Headless browsers draw the room in software, which is slow.
  test.slow();
  await join(page, "ident!lite-room");
  await page.goto(lite("/hq"));
  test.skip(!(await hasWebGL(page)), "needs headless WebGL");
  const canvas = page.getByTestId("garage-canvas");
  await expect(canvas).toHaveCount(1, { timeout: 25_000 });
  await expect(page.getByTestId("garage")).toHaveAttribute("data-room", "on");
  await expect(page.locator(".garage-room")).toHaveAttribute("aria-hidden", "true");
  await expect.poll(async () => Number(await canvas.getAttribute("data-frames")), { timeout: 25_000 }).toBeGreaterThan(0);

  // Where a point in the room lands on screen: the same fixed view the scene uses.
  const box = (await canvas.boundingBox())!;
  const zoom = Math.min(box.width / 19.5, box.height / 15.2);
  const at = ([x, y, z]: [number, number, number]) => {
    const [dx, dy, dz] = [x, y - 1.7, z];
    return { x: box.x + box.width / 2 + (zoom * (dx - dz)) / Math.SQRT2, y: box.y + box.height / 2 - (zoom * (-dx + 2 * dy - dz)) / Math.sqrt(6) };
  };
  const table = at([1.6, 0.9, 1.5]);
  const boxes = at([5.5, 1, -3.7]);
  const floor = at([-1.5, 0, -1.5]);
  const door = at([-6.8, 1.6, 2.6]);

  // No power and nothing moving: once drawn, it stays drawn.
  await page.mouse.move(floor.x, floor.y);
  await page.waitForTimeout(3000);
  const still = await canvas.getAttribute("data-frames");
  await page.waitForTimeout(1500);
  expect(await canvas.getAttribute("data-frames")).toBe(still);

  await page.mouse.move(table.x, table.y);
  await expect(page.getByTestId("garage-tag")).toHaveText("ship your project");
  await expect(control(page, "table")).toHaveClass(/marked/);
  await page.mouse.move(floor.x, floor.y);
  await expect(page.getByTestId("garage-tag")).toHaveCount(0);
  // The floor is nothing: clicking it opens nothing.
  await page.mouse.click(floor.x, floor.y);
  await expect(page.getByTestId("garage-panel")).toBeHidden();
  await page.mouse.move(boxes.x, boxes.y);
  await expect(page.getByTestId("garage-tag")).toHaveText("past ships");
  await page.mouse.click(boxes.x, boxes.y);
  await expect(page.getByRole("dialog", { name: "Past ships" })).toBeVisible();
  await expect(page).toHaveURL(lite("/hq?at=boxes"));
  // The view moved in over the boxes: where they were with the whole room in view is no longer them.
  await page.waitForTimeout(1500);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("garage-panel")).toBeHidden();

  // Closing pulls back out to the whole room. The door leads back to the city, under the cover.
  await expect.poll(async () => (await canvas.boundingBox())!.width).toBe(box.width);
  await page.waitForTimeout(1500);
  await page.mouse.move(door.x, door.y);
  await expect(page.getByTestId("garage-tag")).toHaveText("back to the city");
  await page.mouse.click(door.x, door.y);
  await expect(page).toHaveURL(lite("/dashboard"), { timeout: 20_000 });
});

// See openspec/changes/lite-journal-and-guided-tour/specs/lite-shipping/spec.md.
test("the reviewer sees each day's business and technical time, reads the journal formatted, and can strike a business entry, and Ari decides", async ({ page, browser }) => {
  test.slow();
  const sub = "ident!lite-reviewed";
  const admin = await setRate(browser);
  await join(page, sub);
  await startProject(page, sub, "Synth");
  // One hour two days ago; two hours yesterday, 40 minutes of them recorded with Lapse.
  await query("UPDATE lite_projects SET created_at = now() - interval '3 days'");
  await page.request.post("/test-oauth/hackatime/control", {
    form: {
      json: JSON.stringify({
        sub,
        spans: { project: "big-project", ranges: [[iso(2, "12:00"), iso(2, "13:00")], [iso(1, "12:00"), iso(1, "14:00")]] },
        lapse: [{ project: "big-project", id: "rev-1", range: [iso(1, "12:10"), iso(1, "12:50")] }],
      }),
    },
  });
  // The journal is written the day after; its recording's time still sits on the day it was recorded.
  await page.goto(lite("/hq"));
  const bench = await openPanel(page, "bench");
  await bench.getByRole("radio", { name: /Business/ }).check();
  await bench.getByLabel("Journal entry").fill(`${JOURNAL}\n\n<script>window.pwned = 1</script> ![x](https://tracker.example/p.png)`);
  await bench.getByLabel("Lapse recording (optional)").fill("https://lapse.hackclub.com/timelapse/rev-1");
  await bench.getByRole("button", { name: "Add to today" }).click();
  await expect(notices(page)).toContainText("added to today");
  await expect(bench.getByTestId("lite-days").locator("tbody tr").filter({ hasText: iso(1, "00:00").slice(0, 10) })).toContainText(/2h 00m.*1h 20m.*0h 40m/);
  const table = await packShip(page, { codeUrl: "https://github.com/orpheus/synth", playableUrl: "https://synth.example.com", screenshot: true, description: "first playable version, for people who can't read music" });
  // 1h at 1.00x and 2h at 1.01x, at 10 coins an hour.
  await expect(table.getByTestId("lite-ship-covers")).toContainText("30.20 alt coins if approved");
  await table.getByRole("button", { name: "Send ship #1" }).click();
  await expect(notices(page)).toContainText("ship #1 is with the reviewer");

  await admin.goto(lite("/admin?status=submitted"));
  await admin.getByRole("link", { name: "Synth #1" }).click();
  const yesterday = admin.getByTestId("lite-admin-days").locator("tbody tr").nth(1);
  await expect(admin.getByTestId("lite-admin-days").locator("thead th")).toHaveText(["Day", "Hackatime", "From Lapse", "Business", "Technical", "Struck", "Productive", "Multiplier", "Rate", "Alt coins"]);
  await expect(yesterday.locator("td")).toHaveText([iso(1, "00:00").slice(0, 10), "2h 00m", "0h 40m", "0h 40m", "1h 20m", "—", "Yes", "1.01x", "10.00", "20.20"]);
  await expect(admin.getByTestId("lite-admin-total")).toHaveText("30.20");
  // The entry: its kind, the recording it links to and the time that carries, and the journal formatted and harmless.
  const entry = admin.getByTestId("lite-admin-entry");
  await expect(entry).toHaveCount(1);
  await expect(entry.getByTestId("lite-admin-entry-kind")).toHaveText("business");
  await expect(entry).toContainText("0h 40m from its recording");
  await expect(entry.getByRole("link", { name: "open recording" })).toHaveAttribute("href", "https://lapse.hackclub.com/timelapse/rev-1");
  await expect(entry.getByTestId("journal").getByRole("listitem")).toHaveCount(2);
  await expect(entry.getByTestId("journal")).toContainText("<script>window.pwned = 1</script>");
  await expect(entry.locator("img, script")).toHaveCount(0);
  expect(await admin.evaluate(() => (window as unknown as { pwned?: number }).pwned)).toBeUndefined();

  // Whether it was business or technical work is the participant's call: nobody here can change it.
  await expect(entry.getByRole("button", { name: /Count as/ })).toHaveCount(0);
  // The technical time is with Ari, the business time is reviewed here.
  await sentToAri();
  await admin.reload();
  await expect(admin.getByTestId("lite-ari-state")).toContainText("AR-E2E-");
  await expect(admin.getByTestId("lite-business-state")).toContainText("0h 40m");
  // The participant can't delete an entry that is in a sent ship.
  await page.goto(lite("/hq?at=bench"));
  await expect(page.getByTestId("lite-entry").getByRole("button", { name: "Delete entry" })).toHaveCount(0);

  // Struck: the recording's 40 minutes pay nothing, and nothing else changes.
  await entry.getByRole("button", { name: "Strike this entry" }).click();
  await expect(yesterday.locator("td")).toHaveText([iso(1, "00:00").slice(0, 10), "2h 00m", "0h 40m", "0h 00m", "1h 20m", "0h 40m", "Yes", "1.01x", "10.00", "13.46"]);
  await expect(admin.getByTestId("lite-admin-total")).toHaveText("23.46");
  await entry.getByRole("button", { name: "Count this entry again" }).click();
  await expect(admin.getByTestId("lite-admin-total")).toHaveText("30.20");

  // Ari approves half of the 2h 20m of technical time. Half of each day's technical coins are paid: 5.00 and 6.73.
  await expect(admin.getByTestId("lite-ari-hours")).toContainText("2h 20m of technical time claimed");
  expect((await ariDecides(page, { decision: "approved", approvedSeconds: 4200, note: "half of this follows a tutorial", internal: "REVIEW-INTERNAL see the audit" })).status()).toBe(200);
  await admin.reload();
  await expect(admin.getByTestId("lite-admin-status")).toHaveText("Approved");
  await expect(admin.getByTestId("lite-ari-hours")).toContainText("1h 10m approved");
  await expect(admin.getByTestId("lite-business-state")).toContainText("6.74 alt coins, not reviewed yet");
  await page.goto(lite("/hq"));
  await expect(page.getByTestId("lite-balance")).toHaveText("11.73");
  const boxes = await openPanel(page, "boxes");
  await expect(boxes.getByTestId("lite-ship-approved-hours")).toHaveText("1h 10m of 2h 20m");
  await expect(boxes.getByTestId("lite-ship-coins")).toContainText("11.73 paid · 6.74 for business time still being reviewed");
  await expect(boxes.getByTestId("lite-ship-history")).toContainText("half of this follows a tutorial");
  await expect(page.locator("body")).not.toContainText("REVIEW-INTERNAL");

  // The business time was never Ari's: an admin reviews it here, and it is paid in full.
  await admin.goto(lite("/admin?status=approved"));
  await expect(admin.getByTestId("lite-admin-todo")).toHaveText("business to review");
  await admin.getByRole("link", { name: "Synth #1" }).click();
  await admin.getByTestId("lite-business-reviewed").click();
  await expect(admin.getByTestId("lite-business-state")).toContainText("paid");
  // Settled: the entry can no longer be changed.
  await expect(admin.getByTestId("lite-admin-entry").getByRole("button")).toHaveCount(0);
  await admin.goto(lite("/admin?status=approved"));
  await expect(admin.getByTestId("lite-admin-todo")).toHaveText("—");
  await page.goto(lite("/hq"));
  await expect(page.getByTestId("lite-balance")).toHaveText("18.47");
  const jar = await openPanel(page, "jar");
  await expect(jar.getByTestId("lite-payouts").locator("tbody tr")).toHaveText([/Synth #1 \(business time\).*6\.74/, /Synth #1.*11\.73/]);
});

// See openspec/changes/lite-journal-and-guided-tour/specs/lite-hq-garage/spec.md.
test("the room shows what is typed: a name on the box, the journal on the monitor, and the box packed stage by stage", async ({ page, context }) => {
  test.slow();
  const sub = "ident!lite-mirror";
  await join(page, sub);
  await page.goto(lite("/hq?at=table&start=1"));
  test.skip(!(await hasWebGL(page)), "needs headless WebGL");
  const canvas = page.getByTestId("garage-canvas");
  await expect(canvas).toHaveCount(1, { timeout: 25_000 });
  const boxShown = async () => JSON.parse((await canvas.getAttribute("data-box")) ?? "null");
  // What the room draws is decoration: assistive technology gets the form and nothing else.
  await expect(page.locator(".garage-room")).toHaveAttribute("aria-hidden", "true");

  // Starting a project is done on a box: open and unmarked, the view moved in on it.
  const table = page.getByTestId("panel-table");
  await table.getByRole("link", { name: "Connect Hackatime" }).click();
  await approveAs(page, sub);
  await expect(canvas).toHaveCount(1, { timeout: 25_000 });
  await expect.poll(boxShown).toEqual({ mode: "start", open: true, name: "", hackatimeProject: "" });
  await expect(canvas).toHaveAttribute("data-view", "table:box");
  await table.getByLabel("Project name").pressSequentially("pocket synth");
  await expect.poll(boxShown).toMatchObject({ name: "pocket synth" });
  await table.getByLabel("Project name").fill("");
  await expect.poll(boxShown).toMatchObject({ name: "" });
  await table.getByLabel("Project name").fill("Pocket Synth");
  await table.getByRole("checkbox", { name: /big-project/ }).check();
  await expect.poll(boxShown).toEqual({ mode: "start", open: true, name: "Pocket Synth", hackatimeProject: "big-project" });
  await table.getByLabel("What are you building?").fill("a synth that fits in a browser tab, for people who can't read music");
  await table.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(/\/hq\?at=bench&project=[0-9a-f-]{36}/);

  // At the workbench the box is no longer being worked on, and the monitor waits for the journal.
  await expect(canvas).toHaveCount(1, { timeout: 25_000 });
  await expect(canvas).toHaveAttribute("data-monitor", "start writing…");
  await expect(canvas).not.toHaveAttribute("data-box");
  await expect(canvas).toHaveAttribute("data-view", "bench");
  const bench = page.getByTestId("panel-bench");
  const journal = bench.getByLabel("Journal entry");
  await journal.pressSequentially("talked to three users today");
  await expect(canvas).toHaveAttribute("data-monitor", "talked to three users today");
  // Typed, not formatted: the markdown is shown as it was written.
  await journal.fill("## today\n\n- talked to **three** users");
  await expect(canvas).toHaveAttribute("data-monitor", "## today\n\n- talked to **three** users");
  // A long entry: the most recent lines are the ones in view.
  await journal.fill(Array.from({ length: 30 }, (_, n) => `line ${n + 1}`).join("\n"));
  await expect(canvas).toHaveAttribute("data-monitor", Array.from({ length: 6 }, (_, n) => `line ${n + 25}`).join("\n"));
  // Nothing typed has left the browser.
  expect(await query("SELECT 1 FROM lite_lapse_entries")).toEqual([]);
  // Closing the workbench puts the monitor back as it was; the text is still in the field on reopening.
  await page.keyboard.press("Escape");
  await expect(canvas).not.toHaveAttribute("data-monitor");
  await expect(canvas).toHaveAttribute("data-view", "room");
  await openPanel(page, "bench");
  await expect(journal).toHaveValue(/^line 1\nline 2/);
  await expect(canvas).toHaveAttribute("data-monitor", /line 30$/);

  // Packing: each stage changes the box, and going back undoes it.
  const packing = await openPanel(page, "table");
  await expect(canvas).not.toHaveAttribute("data-monitor");
  await packing.locator("[data-testid=table-projects] [data-active] a").click();
  await expect(canvas).toHaveCount(1, { timeout: 25_000 });
  await expect.poll(boxShown).toEqual({ mode: "pack", open: true, name: "Pocket Synth", slip: null, photo: false, label: "" });
  await expect(canvas).toHaveAttribute("data-view", "table:box");
  await packing.getByLabel("Code URL").fill("https://github.com/orpheus/synth");
  await packing.getByLabel("Playable URL").fill("https://synth.example.com");
  await expect.poll(boxShown).toMatchObject({ slip: ["https://github.com/orpheus/synth", "https://synth.example.com"], photo: false });
  await packing.getByRole("button", { name: "Next" }).click();
  await attachScreenshot(page);
  // The picture is on the box before anything has been uploaded.
  await expect.poll(boxShown).toMatchObject({ photo: true, label: "" });
  expect(await query("SELECT 1 FROM lite_ships")).toEqual([]);
  await packing.getByRole("button", { name: "Next" }).click();
  await packing.getByLabel("Description").pressSequentially("eight keys, one waveform");
  await expect.poll(boxShown).toMatchObject({ open: true, photo: true, label: "eight keys, one waveform" });
  await packing.getByRole("button", { name: "Next" }).click();
  // Sealed: closed and taped, the slip inside, the label and photo still on it.
  await expect.poll(boxShown).toEqual({ mode: "pack", open: false, name: "Pocket Synth", slip: null, photo: true, label: "eight keys, one waveform" });
  await packing.getByRole("button", { name: "Back" }).click();
  await expect.poll(boxShown).toMatchObject({ open: true, slip: ["https://github.com/orpheus/synth", "https://synth.example.com"] });
  await packing.getByRole("button", { name: "Back" }).click();
  await expect.poll(boxShown).toMatchObject({ label: "", photo: true });
  await packing.getByRole("button", { name: "Back" }).click();
  await expect.poll(boxShown).toMatchObject({ photo: false });

  // Without power nothing electrical works: the monitor stays dark, and the journal form works as usual.
  await context.clearCookies({ name: "ff_hackatime" });
  await page.goto(lite("/hq?at=bench"));
  await expect(canvas).toHaveCount(1, { timeout: 25_000 });
  await expect(control(page, "fuse")).toContainText("no power");
  await page.getByTestId("panel-bench").getByLabel("Journal entry").fill("no power, still writing");
  await page.waitForTimeout(500);
  await expect(canvas).not.toHaveAttribute("data-monitor");
  await expect(page.getByTestId("panel-bench").getByLabel("Journal entry")).toHaveValue("no power, still writing");
});

test("without WebGL the room is never drawn, and starting a project, journaling and packing all work from the panels", async ({ browser }) => {
  test.slow();
  const sub = "ident!lite-flat";
  await setRate(browser);
  const page = await (await browser.newContext()).newPage();
  // A browser that can't make a WebGL context.
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind.startsWith("webgl") ? null : (real as (...a: unknown[]) => unknown).call(this, kind, ...rest);
    } as typeof real;
  });
  await join(page, sub);
  await startProject(page, sub, "Synth");
  await expect(page.getByTestId("garage")).toHaveAttribute("data-mode", "controls");
  await expect(page.getByTestId("garage-canvas")).toHaveCount(0);
  await query("UPDATE lite_projects SET created_at = now() - interval '3 days'");
  const bench = page.getByTestId("panel-bench");
  await bench.getByRole("radio", { name: /Technical/ }).check();
  await bench.getByLabel("Journal entry").fill(JOURNAL);
  await bench.getByRole("button", { name: "Add to today" }).click();
  await expect(notices(page)).toContainText("added to today");
  await expect(bench.getByTestId("lite-entry-kind")).toContainText("technical");
  await twoDays(page, sub);
  await page.goto(lite("/hq"));
  const table = await packShip(page, { codeUrl: "https://github.com/orpheus/synth", playableUrl: "https://synth.example.com", screenshot: true, description: "first playable version" });
  await table.getByRole("button", { name: "Send ship #1" }).click();
  await expect(notices(page)).toContainText("ship #1 is with the reviewer");
  await expect(page.getByTestId("garage-canvas")).toHaveCount(0);
});
