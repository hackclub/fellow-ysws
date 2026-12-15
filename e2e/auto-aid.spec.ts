import { expect, test } from "@playwright/test";
import { query, resetDb, signIn, signOut } from "./helpers";

// The mock unified database (src/app/test-oauth) has a record for everyone except Hack Club ids
// starting "ident!new". Those people are new to Hack Club, so their team gets aid automatically.

test.beforeEach(resetDb);

test("someone new to Hack Club gets financial aid without asking, and the reviewer sees why", async ({ page }) => {
  await signIn(page, "ident!new-founder");
  expect(await query("SELECT newcomer FROM users")).toEqual([{ newcomer: true }]);

  await expect(page.getByRole("checkbox", { name: /Use financial aid/ })).toBeChecked();
  await expect(page.getByTestId("aid-explainer")).toContainText("you're new to hack club, so the fee is waived");
  await expect(page.locator("h2.step-title")).toHaveText([
    "1. Record a 1 minute video.",
    "2. Tell us how you found us.",
    "3. Bring your team.",
    "4. The fine print.",
  ]);
  await expect(page.getByLabel("Why are you asking for financial aid?")).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: /entirely new to hack club/ })).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: /only ask for financial aid once/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Connect Hackatime" })).toHaveCount(0);

  await page.getByLabel("YouTube link").fill("https://youtu.be/dQw4w9WgXcQ");
  await page.getByLabel("How'd you hear about us?").fill("a friend");
  await page.getByRole("checkbox", { name: /team behind the idea/ }).check();
  await page.getByRole("button", { name: "Submit application" }).click();
  await expect(page).toHaveURL(/\/submissions\?submitted=1/);

  expect(await query("SELECT kind, aid_basis FROM applications")).toEqual([{ kind: "aid", aid_basis: "automatic" }]);
  expect(await query("SELECT newcomer FROM application_members")).toEqual([{ newcomer: true }]);
  // Automatic aid doesn't use up the one request a person can make themselves.
  expect(await query("SELECT * FROM aid_claims")).toEqual([]);
  await signOut(page);

  await signIn(page, "ident!e2e-admin", "/admin");
  await page.getByRole("link", { name: "Test ident!new-founder" }).click();
  await expect(page.getByTestId("aid-basis")).toHaveText("automatic: someone on the team is new to hack club");
  await expect(page.getByTestId("aid-newcomers")).toHaveText("Test ident!new-founder");
  await expect(page.getByText("Why aid")).toHaveCount(0);
  // Reviewed like any other application.
  await expect(page.getByTestId("admin-status")).toBeVisible();
});

test("someone new can untick aid and pay with a project instead", async ({ page }) => {
  await signIn(page, "ident!new-payer");
  await page.getByRole("checkbox", { name: /Use financial aid/ }).uncheck();
  await expect(page.locator("h2.step-title").first()).toHaveText("1. Pick a project you've built.");
  await expect(page.getByRole("link", { name: "Connect Hackatime" })).toBeVisible();
});

test("someone already known to Hack Club sees the form as it always was", async ({ page }) => {
  await signIn(page, "ident!e2e-known");
  expect(await query("SELECT newcomer FROM users")).toEqual([{ newcomer: false }]);

  const aid = page.getByRole("checkbox", { name: /Request financial aid/ });
  await expect(aid).not.toBeChecked();
  await expect(page.getByText(/you can only ask for aid once/)).toBeVisible();
  await aid.check();
  await expect(page.locator("h2.step-title")).toHaveText([
    "1. Record a 1 minute video.",
    "2. Tell us why you need aid.",
    "3. Bring your team.",
    "4. The fine print.",
  ]);
  await expect(page.getByLabel("Why are you asking for financial aid?")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /entirely new to hack club/ })).toBeVisible();
});
