import { expect, test, type Page } from "@playwright/test";
import { LITE_URL } from "../playwright.config";
import { approveAs, closeExtraWindows, openPanel, query, resetDb } from "./helpers";

// How HQ is laid out and set: a masthead, the controls in a bar, today's band, and a panel beside the room.
// See openspec/changes/lite-hq-workshop-look.

test.beforeEach(resetDb);
test.afterEach(closeExtraWindows);
test.use({ viewport: { width: 1440, height: 900 } });

const lite = (path: string) => `${LITE_URL}${path}`;
const control = (page: Page, id: string) => page.locator(`.garage-control[data-object="${id}"]`);
const box = async (page: Page, selector: string) => (await page.locator(selector).boundingBox())!;
/** Set LOOK_SHOTS to a folder to keep a picture of each state this spec passes through. */
const shot = async (page: Page, name: string) => {
  if (!process.env.LOOK_SHOTS) return;
  // Long enough for the room to load, draw and finish moving.
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${process.env.LOOK_SHOTS}/${name}.png` });
};

const iso = (daysAgo: number, hhmm: string) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return `${d.toISOString().slice(0, 10)}T${hhmm}:00Z`;
};

/** Signs in and joins, in UTC, with the tour already seen. */
async function join(page: Page, sub: string) {
  await page.goto(lite("/dashboard"));
  await approveAs(page, sub);
  await page.getByRole("button", { name: "Join Fellows Lite" }).click();
  await expect(page).toHaveURL(lite("/dashboard"));
  await query("UPDATE lite_participants SET timezone = 'UTC', tour_seen_at = now()");
}

async function startProject(page: Page, sub: string) {
  await page.goto(lite("/hq?at=table&start=1"));
  const table = page.getByTestId("panel-table");
  await table.getByRole("link", { name: "Connect Hackatime" }).click();
  await approveAs(page, sub);
  await table.getByLabel("Project name").fill("Synth");
  await table.getByLabel("What are you building?").fill("Synth: something small that people around me asked for");
  await table.getByRole("checkbox", { name: /big-project/ }).check();
  await table.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(/\/hq\?at=bench&project=[0-9a-f-]{36}/);
}

/** The colours of the page around the room: the name, the bar, the band and the panel. */
const chrome = (page: Page) =>
  page.evaluate(() => {
    const of = (selector: string, property: "color" | "backgroundColor") => getComputedStyle(document.querySelector(selector)!)[property];
    return {
      desk: of(".garage-desk", "backgroundColor"),
      name: of(".garage-name", "color"),
      control: of('.garage-control[data-object="jar"]', "color"),
      band: of(".garage-today", "backgroundColor"),
      panel: of(".garage-panel", "backgroundColor"),
      panelInk: of(".garage-panel", "color"),
    };
  });

test("HQ has a masthead naming Fellows Lite, the controls in a bar, today's band, and the panel beside the room", async ({ page }) => {
  await join(page, "ident!lite-look");
  await page.goto(lite("/hq"));
  await expect(page.getByTestId("garage")).not.toHaveAttribute("data-mode", "pending");

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Hack Club Fellows Lite™");
  await expect(page.locator(".garage-line")).toHaveText("the workshop. your company, one day at a time.");
  await expect(page.getByTestId("garage")).not.toContainText(/fellows fund/i);
  await expect(page.locator(".garage-figures")).toContainText("0.00 alt coins");
  await expect(page.getByTestId("lite-stats")).toContainText("0 / 30 min");
  await expect(page.getByTestId("lite-read")).toHaveText("hackatime not read yet");

  // Top to bottom: masthead, bar, room, with today's band along the room's foot. The two rows above the room are thin,
  // so the room has most of the window, and with nothing open its full width.
  const [mast, bar, band, floor] = [await box(page, ".garage-mast"), await box(page, ".garage-controls"), await box(page, ".garage-today"), await box(page, ".garage-floor")];
  expect(mast.y + mast.height).toBeLessThanOrEqual(bar.y + 1);
  expect(bar.y + bar.height).toBeLessThanOrEqual(floor.y + 1);
  expect(floor.y).toBeLessThan(110);
  expect(floor.height).toBeGreaterThan(780);
  expect(Math.round(band.y + band.height)).toBe(Math.round(floor.y + floor.height));
  expect(band.height).toBeLessThan(44);
  expect(floor.width).toBeGreaterThan(1430);
  await shot(page, "closed-condition-0");

  // An open panel sits to the right of the room, not over it, and its control is the current one.
  const calendar = await openPanel(page, "calendar");
  await expect(calendar.getByTestId("garage-condition")).toContainText("the room is at 0 of 7");
  await expect(control(page, "calendar")).toHaveAttribute("aria-current", "true");
  await expect(page.locator(".garage-control[aria-current]")).toHaveCount(1);
  const [room, panel] = [await box(page, ".garage-floor"), await box(page, ".garage-panel")];
  expect(room.x + room.width).toBeLessThanOrEqual(panel.x + 1);
  expect(room.width).toBeGreaterThan(860);
  expect(panel.x + panel.width).toBeCloseTo(1440, 0);
  await shot(page, "calendar-condition-0");
  const dark = await chrome(page);
  expect(dark).toMatchObject({ desk: "rgb(255, 255, 255)", panel: "rgb(255, 255, 255)", panelInk: "rgb(17, 20, 23)" });

  // A panel longer than the window scrolls on its own: the page never does, and the band stays put.
  await startProject(page, "ident!lite-look");
  await expect(page.getByTestId("panel-bench")).toBeVisible();
  const still = (await box(page, ".garage-today")).y;
  const scroll = await page.evaluate(() => {
    const p = document.querySelector(".garage-panel")!;
    p.scrollTop = 400;
    return { panel: p.scrollTop, tall: p.scrollHeight > p.clientHeight, page: document.documentElement.scrollHeight - window.innerHeight };
  });
  expect(scroll.tall).toBe(true);
  expect(scroll.panel).toBeGreaterThan(0);
  // The desk itself ends at the foot of the window; only the site's footer is below it.
  const desk = await box(page, ".garage-desk");
  expect(Math.round(desk.y + desk.height)).toBe(900);
  expect(scroll.page).toBeGreaterThanOrEqual(0);
  expect((await box(page, ".garage-today")).y).toBe(still);
  await shot(page, "workbench");

  // A week of productive days: the room is at its best, and the page around it is set exactly as it was in the dark.
  await query("UPDATE lite_projects SET created_at = now() - interval '9 days'");
  await page.request.post("/test-oauth/hackatime/control", {
    form: { json: JSON.stringify({ sub: "ident!lite-look", spans: { project: "big-project", ranges: [7, 6, 5, 4, 3, 2, 1].map((d) => [iso(d, "12:00"), iso(d, "13:00")]) } }) },
  });
  await page.goto(lite("/hq?at=calendar"));
  await expect(page.getByTestId("garage-condition")).toContainText("the room is at 7 of 7");
  await expect(page.locator(".room-steps span[data-on]")).toHaveCount(7);
  expect(await chrome(page)).toEqual(dark);
  await shot(page, "calendar-condition-7");
  for (const id of ["board", "shelf", "jar", "boxes", "fuse", "table"] as const) {
    await openPanel(page, id);
    await shot(page, id);
  }
});

test("each control says what it opens when the room can't be drawn, and keeps it for screen readers when it can", async ({ browser, page }) => {
  await join(page, "ident!lite-look-flat");
  const opens = (p: Page) => control(p, "table").locator(".garage-control-opens");

  await page.goto(lite("/hq"));
  await expect(page.getByTestId("garage")).not.toHaveAttribute("data-mode", "pending");
  await expect(opens(page)).toHaveText("start your project here");
  if ((await page.getByTestId("garage").getAttribute("data-room")) === "on") expect((await opens(page).boundingBox())!.height).toBeLessThanOrEqual(1);
  // Without power the fuse box always says so.
  expect((await control(page, "fuse").locator(".garage-control-opens").boundingBox())!.height).toBeGreaterThan(8);

  // A browser that can't make a WebGL context.
  const flat = await (await browser.newContext({ storageState: await page.context().storageState(), viewport: { width: 1440, height: 900 } })).newPage();
  await flat.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind.startsWith("webgl") ? null : (real as (...a: unknown[]) => unknown).call(this, kind, ...rest);
    } as typeof real;
  });
  await flat.goto(lite("/hq"));
  await expect(flat.getByTestId("garage")).toHaveAttribute("data-room", "off");
  await expect(opens(flat)).toBeVisible();
  expect((await opens(flat).boundingBox())!.height).toBeGreaterThan(8);
  await expect(flat.getByRole("navigation", { name: "Garage" }).locator(".garage-control-name")).toHaveText(["workbench", "packing table", "whiteboard", "boxes", "trophy shelf", "alt coin jar", "calendar", "fuse box", "garage door"]);
  await shot(flat, "no-webgl");
});
