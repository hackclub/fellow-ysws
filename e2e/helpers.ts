import { createHmac, randomUUID } from "node:crypto";
import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { Pool } from "pg";
import { E2E_DB } from "./global-setup";
import { ARI_OUTBOUND_SECRET, LITE_URL } from "../playwright.config";

export async function resetDb() {
  const pool = new Pool({ connectionString: E2E_DB });
  await pool.query("TRUNCATE slack_suppressions, outreach_status, slack_dms, slack_poll_cursors, slack_campaigns, funnel_events, sessions, application_members, team_members, applications, teams, aid_claims, users RESTART IDENTITY CASCADE");
  await pool.end();
}

export async function query<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const pool = new Pool({ connectionString: E2E_DB });
  try {
    return (await pool.query(text, params)).rows as T[];
  } finally {
    await pool.end();
  }
}

/** Waits for Lite to have sent the only ship under review to (the mock) Ari, which happens just after the submit. */
export async function sentToAri() {
  const sent = () => query<{ project_id: string; ari_ship_id: string | null }>("SELECT project_id, ari_ship_id FROM lite_ships WHERE status = 'submitted' AND ari_sent_at IS NOT NULL");
  await expect.poll(async () => (await sent()).length, { timeout: 15_000 }).toBe(1);
  return (await sent())[0];
}

type AriVerdict = { decision: "approved" | "changes" | "rejected"; note?: string; internal?: string; approvedSeconds?: number; secret?: string };
/**
 * Ari decides the only ship under review, by a signed delivery to Lite's webhook, exactly as Ari sends one
 * (docs/ari.md). Waits first for Lite to have sent the ship, so the decision carries the id Ari gave it.
 */
export async function ariDecides(page: Page, verdict: AriVerdict) {
  const ship = await sentToAri();
  const raw = JSON.stringify({
    event: `review.${verdict.decision}`,
    decision: verdict.decision,
    id: ship.ari_ship_id,
    external_id: ship.project_id,
    review: {
      note_to_maker: verdict.note ?? "",
      audit_note: verdict.internal ?? "",
      ...(verdict.approvedSeconds === undefined ? {} : { approved_seconds: verdict.approvedSeconds, seconds_breakdown: { hackatime: 0, journals: 0, lapse: 0, program: verdict.approvedSeconds } }),
      reviewer: { email: "ari-reviewer@example.com" },
    },
  });
  const timestamp = String(Math.floor(Date.now() / 1000));
  const delivery = randomUUID();
  const signature = createHmac("sha256", verdict.secret ?? ARI_OUTBOUND_SECRET).update(`${timestamp}.${delivery}.${raw}`).digest("hex");
  return page.request.post(`${LITE_URL}/api/webhooks/ari`, {
    data: raw,
    headers: { "content-type": "application/json", "x-ari-timestamp": timestamp, "x-ari-delivery-id": delivery, "x-ari-signature": signature },
  });
}

/** Approves the mock Hack Club / Hackatime consent screen as the given identity. */
export async function approveAs(page: Page, sub: string) {
  await expect(page.getByRole("heading", { name: /^Mock / })).toBeVisible();
  await page.getByLabel("Hack Club id").fill(sub);
  await page.getByRole("button", { name: "Approve" }).click();
}

export async function signIn(page: Page, sub: string, path = "/apply") {
  // Straight to sign-in: /apply itself asks signed-out visitors a question instead of redirecting.
  await page.goto(`/auth/hackclub/start?next=${encodeURIComponent(path)}`);
  await approveAs(page, sub);
  await expect(page).toHaveURL(new RegExp(`${path}$`));
}

export async function connectHackatime(page: Page, sub: string) {
  await page.getByRole("link", { name: "Connect Hackatime" }).click();
  await approveAs(page, sub);
  await expect(page).toHaveURL(/\/apply$/);
}

export async function setProjects(page: Page, sub: string, projects: { name: string; total_seconds: number }[]) {
  await page.request.post("/test-oauth/hackatime/control", {
    form: { json: JSON.stringify({ sub, projects }) },
  });
}

export async function submitProject(page: Page, sub: string) {
  await fillProject(page, sub);
  await attachScreenshot(page);
  await page.getByRole("button", { name: "Pay 2 hours & submit" }).click();
  await expect(page).toHaveURL(/\/submissions\?submitted=1/);
}

export async function attachScreenshot(page: Page) {
  await page.getByLabel("Screenshot of your project").setInputFiles("test/fixtures/screenshots/shot.png");
}

export async function fillProject(page: Page, sub: string) {
  await signIn(page, sub);
  await connectHackatime(page, sub);
  await page.getByRole("checkbox", { name: /big-project/ }).check();
  await page.getByLabel("Code URL").fill("https://github.com/orpheus/big-project");
  await page.getByLabel("Playable URL").fill("https://big-project.example.com");
  await page.getByLabel("Description").fill("it plays music from your keyboard");
  await page.getByLabel("YouTube link").fill("https://youtu.be/dQw4w9WgXcQ");
  await page.getByLabel("How'd you hear about us?").fill("slack");
}

export async function submitAid(page: Page, sub: string, videoUrl = "https://youtu.be/dQw4w9WgXcQ") {
  await signIn(page, sub);
  await fillAndSubmitAid(page, videoUrl);
}

/** Fills the aid form on the current /apply page and submits it. */
export async function fillAndSubmitAid(page: Page, videoUrl = "https://youtu.be/dQw4w9WgXcQ") {
  await page.getByRole("checkbox", { name: /Request financial aid/ }).check();
  await page.getByLabel("YouTube link").fill(videoUrl);
  await page.getByLabel("Why are you asking for financial aid?").fill("first time building anything, huge idea");
  await page.getByLabel("How'd you hear about us?").fill("a friend");
  await page.getByRole("checkbox", { name: /entirely new to hack club/ }).check();
  await page.getByRole("checkbox", { name: /only ask for financial aid once/ }).check();
  await page.getByRole("checkbox", { name: /team behind the idea/ }).check();
  await page.getByRole("button", { name: "Submit application" }).click();
}

export async function signOut(page: Page) {
  await page.goto("/submissions");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/$/);
}

/**
 * Closes the windows a test opened for itself with `browser.newContext()`. Left open they keep
 * drawing (the Lite coin never stops turning), and in a headless browser that slows every later test.
 */
export async function closeExtraWindows({ browser, context }: { browser: Browser; context: BrowserContext }) {
  await Promise.all(browser.contexts().filter((c) => c !== context).map((c) => c.close()));
}

/** Skips the Lite tour, which otherwise holds the page: asks to skip, then confirms. Retries until the page is live. */
export async function skipTour(page: Page) {
  // The tour is for a desktop: a narrow window never starts one.
  if ((page.viewportSize()?.width ?? 1280) < 900) return;
  await expect(async () => {
    const yes = page.getByRole("button", { name: "Yes, skip it" });
    if (!(await yes.isVisible())) await page.getByRole("button", { name: "Skip the tour" }).click({ timeout: 1000 });
    await yes.click({ timeout: 1000 });
    await expect(page.getByTestId("lite-tour")).toHaveCount(0, { timeout: 1000 });
  }).toPass();
}

// ---------- the Lite garage (HQ) ----------

export type GaragePanel = "bench" | "table" | "board" | "boxes" | "shelf" | "jar" | "calendar" | "fuse";

/** Opens one of the garage's panels from its control, once the page can be used, and returns the panel. */
export async function openPanel(page: Page, id: GaragePanel) {
  // The garage says "pending" until its scripts have run; a click before that does nothing.
  await expect(page.getByTestId("garage")).not.toHaveAttribute("data-mode", "pending");
  const panel = page.getByTestId(`panel-${id}`);
  if (!(await panel.isVisible())) await page.locator(`.garage-control[data-object="${id}"]`).click();
  await expect(panel).toBeVisible();
  return panel;
}

/** Goes from the packing table's first stage to its last, filling in what is given on the way. */
export async function packShip(page: Page, fill: { codeUrl?: string; playableUrl?: string; screenshot?: boolean; description?: string } = {}) {
  const table = await openPanel(page, "table");
  // The table opens on the list of projects: pick the one on the bench.
  const pick = table.locator("[data-testid=table-projects] [data-active] a");
  if (await pick.isVisible()) await pick.click();
  const stage = table.getByTestId("pack-stage");
  await expect(stage).toContainText("1 of 4");
  if (fill.codeUrl !== undefined) await table.getByLabel("Code URL").fill(fill.codeUrl);
  if (fill.playableUrl !== undefined) await table.getByLabel("Playable URL").fill(fill.playableUrl);
  await table.getByRole("button", { name: "Next" }).click();
  await expect(stage).toContainText("2 of 4");
  if (fill.screenshot) await attachScreenshot(page);
  await table.getByRole("button", { name: "Next" }).click();
  await expect(stage).toContainText("3 of 4");
  if (fill.description !== undefined) await table.getByLabel("Description").fill(fill.description);
  await table.getByRole("button", { name: "Next" }).click();
  await expect(stage).toContainText("4 of 4");
  return table;
}
