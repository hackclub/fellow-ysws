import { expect, test, type Browser, type Page } from "@playwright/test";
import { approveAs, attachScreenshot, connectHackatime, resetDb, signIn } from "./helpers";

test.beforeEach(resetDb);

async function actor(browser: Browser): Promise<Page> {
  return (await browser.newContext()).newPage();
}

/**
 * A founder and one partner, selected after the interview, with the founder's letter opened.
 * Returns the three signed-in pages and the application id.
 */
async function acceptedTeam(browser: Browser, tag: string) {
  const founderSub = `ident!pf-${tag}`;
  const partnerSub = `ident!pp-${tag}`;
  const founder = await actor(browser);
  await signIn(founder, founderSub);
  await founder.getByRole("button", { name: "Add partners" }).click();
  const link = await founder.getByLabel("Invite link").inputValue();

  const partner = await actor(browser);
  await partner.goto(link);
  await approveAs(partner, partnerSub);
  await partner.getByRole("button", { name: "Join the team" }).click();
  await expect(partner).toHaveURL(/\/submissions\?joined=1/);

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
  await admin.getByRole("radio", { name: /^Select/ }).check();
  await admin.getByLabel("Justification (required)").fill("the interview went well.");
  await admin.getByRole("button", { name: "Record decision" }).click();
  await expect(admin.getByTestId("admin-status")).toHaveText("Approved");
  const applicationId = admin.url().split("/").pop()!;

  await founder.goto("/submissions");
  await founder.getByRole("link", { name: "View your decision" }).click();
  await expect(founder.getByTestId("decision-letter")).toHaveAttribute("data-outcome", "admitted");
  // Opening the letter sets a cookie a moment after it appears; the program section needs it.
  await expect.poll(async () => (await founder.context().cookies()).some((c) => c.name === "ff_decision_seen")).toBe(true);
  await founder.goto("/submissions");
  return { founder, partner, admin, applicationId, founderSub, partnerSub };
}

test("a partner asks for a connection and talks it through with an admin, mirrored to slack", async ({ browser }) => {
  const { partner, admin, applicationId, founderSub, partnerSub } = await acceptedTeam(browser, "thread");

  // the admin application page links to the CRM, and the team isn't flagged yet
  await admin.getByTestId("program-link").getByRole("link").click();
  await expect(admin).toHaveURL(new RegExp(`/admin/program/${applicationId}$`));
  await admin.goto("/admin/program");
  await expect(admin.getByTestId("program-list").locator("tr[data-flagged]")).toHaveCount(0);

  // the partner opens a resource request from their portal
  await partner.goto("/submissions");
  await expect(partner.getByTestId("program-section")).toBeVisible();
  await expect(partner.getByRole("link", { name: "Leave the program" })).toHaveCount(0);
  await partner.getByRole("button", { name: "Request a resource or connection" }).click();
  await partner.getByLabel("What do you need?").fill("an intro to a game publisher, please");
  await partner.getByRole("button", { name: "Send request" }).click();
  await expect(partner).toHaveURL(/\/submissions\/requests\/[0-9a-f-]{36}$/);
  const threadUrl = partner.url();
  await expect(partner.getByTestId("message")).toHaveText([/an intro to a game publisher, please/]);

  // the admin sees the team flagged, opens the request and replies
  await admin.goto("/admin/program");
  const row = admin.getByTestId("program-list").locator("tr[data-flagged]");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(`Test ${founderSub}`);
  await expect(row).toContainText("1 unread request");
  await row.getByRole("link", { name: `Test ${founderSub}` }).click();
  await admin.getByRole("link", { name: "Resource / connection request" }).click();
  await admin.getByLabel("Reply").fill("on it, introducing you this week");
  await admin.getByRole("button", { name: "Send" }).click();
  await expect(admin.getByTestId("message")).toHaveCount(2);
  await expect(admin.getByTestId("slack-status")).toHaveText(/sent to slack/);
  await admin.goto("/admin/program");
  await expect(admin.getByTestId("program-list").locator("tr[data-flagged]")).toHaveCount(0);

  // the partner sees the reply from the program team, and answers
  await partner.goto("/submissions");
  await expect(partner.getByTestId("team-thread").getByLabel("new reply")).toBeVisible();
  await partner.goto(threadUrl);
  await expect(partner.getByTestId("message").nth(1)).toContainText("Fellows Fund team");
  await expect(partner.getByTestId("message").nth(1)).toContainText("on it, introducing you this week");
  await partner.getByLabel("Reply").fill(`thanks! — ${partnerSub}`);
  await partner.getByRole("button", { name: "Send" }).click();
  await expect(partner.getByTestId("message")).toHaveCount(3);

  await admin.goto("/admin/program");
  await expect(admin.getByTestId("program-list").locator("tr[data-flagged]")).toHaveCount(1);
});

test("an admin sets a funded milestone, confirms it and records the payout; the team sees it", async ({ browser }) => {
  const { founder, admin, applicationId } = await acceptedTeam(browser, "milestone");

  await admin.goto(`/admin/program/${applicationId}`);
  await admin.getByLabel("Title").fill("Ship a playable v1");
  await admin.getByLabel("Goal").fill("someone outside the team plays it start to finish");
  await admin.getByLabel("Funding (USD, optional)").fill("200");
  await admin.getByRole("button", { name: "Add milestone" }).click();
  const milestone = admin.getByTestId("milestone");
  await expect(milestone).toContainText("$200");
  await expect(milestone).toContainText("Open");

  await founder.reload();
  await expect(founder.getByTestId("team-milestone")).toContainText(/Ship a playable v1.*\$200.*Open/);

  await milestone.getByRole("button", { name: "Mark hit" }).click();
  await expect(milestone).toContainText("hit · owed");
  await expect(milestone).toContainText("confirmed by Test ident!e2e-admin");
  await milestone.getByRole("button", { name: "Record payout" }).click();
  await milestone.getByLabel("Internal note (optional)").fill("sent via hcb grant");
  await milestone.getByRole("button", { name: "Mark paid" }).click();
  await expect(milestone).toContainText("Paid");
  await expect(milestone).toContainText("paid $200");
  await expect(milestone).toContainText("sent via hcb grant");

  await founder.reload();
  await expect(founder.getByTestId("team-milestone")).toContainText("Paid");
  await expect(founder.getByTestId("program-section")).not.toContainText("sent via hcb grant");

  // notes stay on the admin side
  await admin.getByLabel("Add a note").fill("great energy on the call");
  await admin.getByRole("button", { name: "Add note" }).click();
  await expect(admin.getByTestId("note")).toContainText("great energy on the call");
  await founder.reload();
  await expect(founder.locator("body")).not.toContainText("great energy on the call");
});

test("the founder leaves the program with a reason; the team and admins see it", async ({ browser }) => {
  const { founder, partner, admin, applicationId, founderSub } = await acceptedTeam(browser, "leave");

  await partner.goto("/submissions/leave");
  await expect(partner).toHaveURL(/\/submissions$/);

  await founder.getByRole("link", { name: "Leave the program" }).click();
  await expect(founder).toHaveURL(/\/submissions\/leave$/);
  const leave = founder.getByRole("button", { name: "Leave the program" });
  await founder.getByLabel("Why are you leaving?").fill("we're pivoting to something else");
  await expect(leave).toBeDisabled();
  await founder.getByRole("checkbox", { name: /cannot unship this project or ship it anywhere else/ }).check();
  await leave.click();
  await expect(founder).toHaveURL(/\/submissions\?program=left$/);
  await expect(founder.getByTestId("program-left")).toBeVisible();
  await expect(founder.getByRole("button", { name: /Request a/ })).toHaveCount(0);

  await partner.goto("/submissions");
  await expect(partner.getByTestId("program-left")).toBeVisible();

  await admin.goto("/admin/program");
  const row = admin.getByTestId("program-list").locator("tr[data-flagged]");
  await expect(row).toContainText(`Test ${founderSub}`);
  await expect(row).toContainText("founder left");
  await row.getByRole("link").click();
  await expect(admin.getByTestId("program-exit")).toContainText("we're pivoting to something else");
  await expect(admin.getByRole("button", { name: "Add milestone" })).toHaveCount(0);
  await admin.goto("/admin/program");
  await expect(admin.getByTestId("program-list").locator("tr[data-flagged]")).toHaveCount(0);
  await expect(admin.getByTestId("program-list")).toContainText("left");
  expect(applicationId).toMatch(/^[0-9a-f-]{36}$/);
});
