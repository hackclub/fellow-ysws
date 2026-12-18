import { expect, test, type Browser, type Page } from "@playwright/test";
import { approveAs, attachScreenshot, connectHackatime, query, resetDb, setProjects, signIn } from "./helpers";

test.beforeEach(resetDb);

async function actor(browser: Browser): Promise<Page> {
  return (await browser.newContext()).newPage();
}

const H = 3600;

/** A founder and one partner, selected after the interview, with the founder's letter opened. */
async function acceptedTeam(browser: Browser) {
  const founderSub = "ident!ship-f";
  const partnerSub = "ident!ship-p";
  const founder = await actor(browser);
  await signIn(founder, founderSub);
  await founder.getByRole("button", { name: "Add partners" }).click();
  const link = await founder.getByLabel("Invite link").inputValue();
  const partner = await actor(browser);
  await partner.goto(link);
  await approveAs(partner, partnerSub);
  await partner.getByRole("button", { name: "Join the team" }).click();
  await expect(partner).toHaveURL(/\/submissions\?joined=1/);

  // Applies on big-project with the mock's default 5h 10m logged.
  await founder.reload();
  await connectHackatime(founder, founderSub);
  await founder.getByRole("checkbox", { name: /big-project/ }).check();
  await founder.getByLabel("Code URL").fill("https://github.com/orpheus/big-project");
  await founder.getByLabel("Playable URL").fill("https://big-project.example.com");
  await founder.getByLabel("Description").fill("it plays music from your keyboard");
  await founder.getByLabel("YouTube link").fill("https://youtu.be/dQw4w9WgXcQ");
  await founder.getByLabel("How'd you hear about us?").fill("slack");
  await attachScreenshot(founder);
  await founder.getByRole("button", { name: "Pay 4 hours & submit" }).click();
  await expect(founder).toHaveURL(/\/submissions\?submitted=1/);

  const admin = await actor(browser);
  await signIn(admin, "ident!e2e-admin", "/admin");
  await admin.getByRole("link", { name: `Test ${founderSub}` }).click();
  await admin.getByRole("radio", { name: /^Approve/ }).check();
  await admin.getByLabel("Justification (required)").fill("reviewed the project and its hours.");
  await admin.getByRole("button", { name: "Record decision" }).click();
  await expect(admin.getByTestId("admin-status")).toHaveText("Interview");

  // Invited to interview isn't accepted yet: no ships.
  await founder.goto("/submissions");
  await expect(founder.getByTestId("ship-section")).toHaveCount(0);

  await admin.getByRole("radio", { name: /^Select/ }).check();
  await admin.getByLabel("Justification (required)").fill("the interview went well.");
  await admin.getByRole("button", { name: "Record decision" }).click();
  await expect(admin.getByTestId("admin-status")).toHaveText("Approved");

  await founder.goto("/submissions");
  await expect(founder.getByTestId("ship-section")).toHaveCount(0);
  await founder.getByRole("link", { name: "View your decision" }).click();
  await expect(founder.getByTestId("decision-letter")).toHaveAttribute("data-outcome", "admitted");
  return { founder, partner, admin, founderSub, partnerSub };
}

async function addHours(page: Page, project: string) {
  await page.goto("/submissions");
  const box = page.getByTestId("add-hours");
  await box.getByRole("checkbox", { name: new RegExp(project) }).check();
  await box.getByRole("button", { name: /^(Add|Refresh) my hours$/ }).click();
  await expect(page).toHaveURL(/\?ship=hours/);
}

test("an accepted team ships weekly: everyone adds hours, the founder splits, reviews and sync", async ({ browser }) => {
  const { founder, partner, admin, founderSub, partnerSub } = await acceptedTeam(browser);

  // The partner connects their own Hackatime and adds their hours.
  await setProjects(partner, partnerSub, [{ name: "synth", total_seconds: 12 * H }]);
  await partner.goto("/submissions");
  await expect(partner.getByTestId("ship-section")).toBeVisible();
  await partner.getByRole("link", { name: "Connect Hackatime" }).click();
  await approveAs(partner, partnerSub);
  await expect(partner).toHaveURL(/\/submissions$/);
  await addHours(partner, "synth");
  await expect(partner.getByTestId("my-hours")).toContainText("synth: 12h 00m available");
  await expect(partner.getByLabel("Code URL")).toHaveCount(0);

  // The founder's application already claimed 5h 10m on big-project.
  await setProjects(founder, founderSub, [{ name: "big-project", total_seconds: 25 * H + 10 * 60 }]);
  await addHours(founder, "big-project");
  await expect(founder.getByTestId("my-hours")).toContainText("big-project: 20h 00m available");

  const form = founder.getByTestId("ship-working");
  await expect(form.getByRole("heading", { name: "Ship #1" })).toBeVisible();
  await form.getByLabel("Code URL").fill("https://github.com/orpheus/synth");
  await form.getByLabel("Playable URL").fill("https://broken.example.com");
  await form.getByLabel("Description").fill("the keyboard synth, now with a sequencer");
  await attachScreenshot(founder);
  await form.getByLabel(`Hours from Test ${founderSub}`).fill("5");
  await form.getByLabel(`Hours from Test ${partnerSub}`).fill("12");
  // 17h of the 20h two people need.
  await expect(form.getByTestId("ship-total")).toContainText("17h 00m of 20h 00m");
  await expect(form.getByRole("button", { name: "Submit ship #1" })).toBeDisabled();
  await form.getByLabel(`Hours from Test ${founderSub}`).fill("8");
  await form.getByRole("button", { name: "Submit ship #1" }).click();
  await expect(founder).toHaveURL(/\?ship=submitted/);
  await expect(founder.getByTestId("ship-history").getByTestId("ship-status")).toHaveText("Under review");

  const [{ id: first }] = await query<{ id: string }>("SELECT id FROM ships WHERE number = 1");
  // Not an admin: the ship page doesn't exist for them.
  expect((await founder.goto(`/admin/ships/${first}`))?.status()).toBe(404);

  // Needs changes, then the founder fixes it and resubmits the same ship.
  await admin.goto("/admin?kind=ship&status=submitted");
  await expect(admin.getByTestId("feed-ship")).toHaveCount(1);
  await admin.getByRole("link", { name: `Test ${founderSub}` }).click();
  await expect(admin.getByTestId("ship-admin-total")).toContainText("20h 00m of 20h 00m");
  await admin.getByRole("radio", { name: /^Needs changes/ }).check();
  await admin.getByLabel("Note to the team (required)").fill("the playable link is down");
  await admin.getByRole("button", { name: "Record review" }).click();
  await expect(admin.getByTestId("ship-admin-status")).toHaveText("Needs changes");

  await founder.goto("/submissions");
  await expect(founder.getByTestId("ship-changes-note")).toContainText("the playable link is down");
  await founder.getByLabel("Playable URL").fill("https://synth.example.com");
  await founder.getByRole("button", { name: "Submit ship #1" }).click();
  await expect(founder).toHaveURL(/\?ship=submitted/);

  await admin.goto(`/admin/ships/${first}`);
  await admin.getByRole("radio", { name: /^Approve/ }).check();
  await admin.getByLabel("Justification (required)").fill("real prototype; the sequencer is new work.");
  await admin.getByRole("button", { name: "Record review" }).click();
  await expect(admin.getByTestId("ship-admin-status")).toHaveText("Approved");

  await admin.goto("/admin");
  await admin.getByRole("button", { name: "Sync to Airtable" }).click();
  await expect(admin.getByText(/synced \d+ reviews? to airtable/)).toBeVisible();
  const records = await query<{ put_in_seconds: number; airtable_record_id: string | null }>(
    "SELECT put_in_seconds, airtable_record_id FROM ship_contributions c JOIN ships s ON s.id = c.ship_id WHERE s.number = 1 ORDER BY put_in_seconds",
  );
  expect(records.map((r) => r.put_in_seconds)).toEqual([8 * H, 12 * H]);
  expect(records.every((r) => r.airtable_record_id?.startsWith("rec"))).toBe(true);

  // Ship #2: the partner logs more, both refresh. 12h of the founder's 20h are still available.
  await setProjects(partner, partnerSub, [{ name: "synth", total_seconds: 30 * H }]);
  await addHours(partner, "synth");
  await expect(partner.getByTestId("my-hours")).toContainText("synth: 18h 00m available");
  await addHours(founder, "big-project");
  await expect(founder.getByTestId("my-hours")).toContainText("big-project: 12h 00m available");
  await expect(founder.getByLabel("Code URL")).toHaveValue("https://github.com/orpheus/synth");
  await founder.getByRole("button", { name: "Submit ship #2" }).click();
  await expect(founder).toHaveURL(/\?ship=submitted/);

  const [{ id: second }] = await query<{ id: string }>("SELECT id FROM ships WHERE number = 2");
  await admin.goto(`/admin/ships/${second}`);
  await admin.getByRole("radio", { name: /^Reject/ }).check();
  await admin.getByLabel("Why it's rejected (required)").fill("the playable link is a placeholder");
  await admin.getByRole("button", { name: "Record review" }).click();
  await expect(admin.getByTestId("ship-admin-status")).toHaveText("Rejected");

  // Every member sees why; the rejected ship used up nothing, and ship #3 can start.
  await partner.goto("/submissions");
  const latest = partner.getByTestId("ship-card").first();
  await expect(latest).toContainText("Ship #2");
  await expect(latest.getByTestId("ship-message")).toHaveText("why it was rejected: the playable link is a placeholder");
  await addHours(partner, "synth");
  await expect(partner.getByTestId("my-hours")).toContainText("synth: 18h 00m available");
  await founder.goto("/submissions");
  await expect(founder.getByTestId("ship-working").getByRole("heading", { name: "Ship #3" })).toBeVisible();

  // Ships are permanent.
  const [{ n }] = await query<{ n: number }>("SELECT count(*)::int AS n FROM ships WHERE number IS NOT NULL");
  expect(n).toBe(2);
});

test("a member adds hours from several Hackatime projects together", async ({ browser }) => {
  const { partner, founder, partnerSub } = await acceptedTeam(browser);
  // Their work is spread over two Hackatime projects, neither with 10 hours on its own.
  await setProjects(partner, partnerSub, [
    { name: "synth", total_seconds: 7 * H },
    { name: "synth-api", total_seconds: 6 * H },
    { name: "homework", total_seconds: 9 * H },
  ]);
  await partner.goto("/submissions");
  await partner.getByRole("link", { name: "Connect Hackatime" }).click();
  await approveAs(partner, partnerSub);
  const box = partner.getByTestId("add-hours");
  await expect(box.getByRole("checkbox")).toHaveCount(3);
  await box.getByRole("checkbox", { name: /^synth 7h/ }).check();
  await box.getByRole("checkbox", { name: /synth-api/ }).check();
  await expect(box.getByTestId("project-total")).toHaveText("2 projects picked: 13h 00m logged.");
  await box.getByRole("button", { name: "Add my hours" }).click();
  await expect(partner).toHaveURL(/\?ship=hours/);
  await expect(partner.getByTestId("my-hours")).toContainText("synth and synth-api: 13h 00m available, 13h 00m in this ship");
  await expect(partner.getByTestId("my-hours-breakdown")).toHaveText("synth 7h 00m + synth-api 6h 00m.");
  // Both stay ticked, ready to refresh.
  await expect(partner.getByTestId("add-hours").getByRole("checkbox", { name: /synth-api/ })).toBeChecked();
  await expect(partner.getByTestId("add-hours").getByRole("checkbox", { name: /homework/ })).not.toBeChecked();

  // The founder sees the two as one amount to split.
  await founder.goto("/submissions");
  await expect(founder.getByTestId("ship-split")).toContainText("synth and synth-api · 13h 00m available");
});

test("the public docs explain weekly ships", async ({ page }) => {
  await page.goto("/docs");
  await expect(page.getByRole("heading", { name: "Shipping your prototype" })).toBeVisible();
  await expect(page.locator("#ship-your-prototype")).toContainText("at least 10 hours of new hackatime time per person");
  await expect(page.locator("#ship-your-prototype")).toContainText("ships are permanent");
});
