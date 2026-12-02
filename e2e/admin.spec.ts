import { expect, test } from "@playwright/test";
import { resetDb, signIn, signOut, submitAid, submitProject } from "./helpers";

test.beforeEach(resetDb);

test("REVIEW is shown to admins and hidden from everyone else", async ({ page }) => {
  await signIn(page, "ident!e2e-regular");
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link", { name: "Review" })).toHaveCount(0);
  const res = await page.goto("/admin");
  expect(res?.status()).toBe(404);
  await signOut(page);

  await signIn(page, "ident!e2e-admin", "/admin");
  await expect(nav.getByRole("link", { name: "Review" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Applications." })).toBeVisible();
});

test("admin detail view shows full aid and project applications", async ({ page }) => {
  await submitAid(page, "ident!e2e-aid");
  await expect(page).toHaveURL(/\/submissions\?submitted=1/);
  await signOut(page);
  await submitProject(page, "ident!e2e-proj");
  await signOut(page);

  await signIn(page, "ident!e2e-admin", "/admin");
  await page.getByLabel("Type").selectOption("aid");
  await page.getByRole("button", { name: "Filter" }).click();
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.getByRole("link", { name: "Test ident!e2e-aid" }).click();
  await expect(page.getByText("first time building anything, huge idea")).toBeVisible();
  await expect(page.getByRole("link", { name: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" })).toBeVisible();
  await expect(page.getByText("a friend")).toBeVisible();
  await expect(page.getByText(/new to hack club ✓ · aid is once only ✓/)).toBeVisible();
  await expect(page.getByTestId("program-link")).toHaveCount(0);

  await page.goto("/admin?kind=project");
  await page.getByRole("link", { name: "Test ident!e2e-proj" }).click();
  await expect(page.getByRole("definition").filter({ hasText: "big-project — 5h 10m logged, 2h 00m credited" })).toBeVisible();
  await expect(page.getByRole("link", { name: "https://github.com/orpheus/big-project" })).toBeVisible();
  await expect(page.getByRole("link", { name: "https://big-project.example.com" })).toBeVisible();
  // only approved project applications link to the program CRM
  await expect(page.getByTestId("program-link")).toHaveCount(0);
});

test("admin previews and queues a Slack campaign from the funnel page", async ({ page }) => {
  await signIn(page, "ident!e2e-lead");
  await signOut(page);
  await signIn(page, "ident!e2e-regular");
  expect((await page.goto("/admin/funnel"))?.status()).toBe(404);
  await signOut(page);

  await signIn(page, "ident!e2e-admin", "/admin/funnel");
  await expect(page.getByTestId("campaigns")).toContainText("no campaigns yet.");
  await expect(page.getByTestId("outreach-status")).toContainText("sender off");
  await page.getByTestId("campaign-segment").selectOption("signed_in_not_started");

  await page.getByTestId("campaign-template").fill("hey {frist_name}");
  await page.getByTestId("campaign-preview").click();
  await expect(page.getByTestId("campaign-error")).toContainText("Unknown placeholder: {frist_name}");
  await expect(page.getByTestId("campaign-send")).toHaveCount(0);

  await page.getByTestId("campaign-template").fill("hey {first_name}, apply here: {apply_url}");
  await page.getByTestId("campaign-preview").click();
  // The lead, the regular user and the admin have all signed in without starting the form.
  await expect(page.getByTestId("campaign-counts")).toHaveText("3 will get it");
  await expect(page.getByTestId("campaign-sample")).toHaveText(/^hey Test, apply here: http:\/\/localhost:\d+\/apply$/);

  // Editing after the preview hides the send button until the next preview.
  await page.getByTestId("campaign-template").fill("hey {first_name}! apply: {apply_url}");
  await expect(page.getByTestId("campaign-send")).toHaveCount(0);
  await page.getByTestId("campaign-preview").click();
  page.once("dialog", (d) => d.accept());
  await page.getByTestId("campaign-send").click();
  await expect(page.getByTestId("campaign-sent")).toHaveText("Queued 3 DMs. They go out about one a second.");
  await expect(page.locator("[data-campaign]")).toHaveCount(1);
  await expect(page.getByTestId("campaign-queued-count")).toHaveText("3");
});
