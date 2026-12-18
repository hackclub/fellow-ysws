import { expect, test, type Page } from "@playwright/test";
import { approveAs, query, resetDb, signIn } from "./helpers";

// The mock unified database (src/app/test-oauth) has a record for everyone except Hack Club ids
// starting "ident!new", and names the program "Summer of Making" except for ids starting "ident!noprog".

test.beforeEach(resetDb);

const VIDEO = "https://youtu.be/dQw4w9WgXcQ";

/** Answers yes on the signed-out apply page and fills in the video-only form. */
async function fillAsNew(page: Page, video = VIDEO) {
  await page.goto("/apply");
  await expect(page.getByRole("heading", { name: "Are you new to Hack Club?" })).toBeVisible();
  await page.getByRole("button", { name: "Yes, I'm new" }).click();
  await page.getByLabel("YouTube link").fill(video);
  await page.getByLabel("How'd you hear about us?").fill("a friend");
  await page.getByRole("checkbox", { name: /team behind the idea/ }).check();
}

const draft = (page: Page) => page.evaluate(() => localStorage.getItem("ff_apply_draft"));

test("someone new fills in the video form first, signs in, and is submitted", async ({ page }) => {
  await page.goto("/apply");
  // No sign-in wall: the question comes first.
  await expect(page).toHaveURL(/\/apply$/);
  await page.getByRole("button", { name: "Yes, I'm new" }).click();
  await expect(page.locator("h2.step-title")).toHaveText(["1. Record a 1 minute video.", "2. Tell us how you found us.", "3. The fine print."]);
  await expect(page.getByRole("button", { name: "Continue to sign in" })).toBeDisabled();

  await page.getByLabel("YouTube link").fill(VIDEO);
  // A reload keeps them on the form with what they typed.
  await page.reload();
  await expect(page.getByLabel("YouTube link")).toHaveValue(VIDEO);
  await page.getByLabel("How'd you hear about us?").fill("a friend");
  await page.getByRole("checkbox", { name: /team behind the idea/ }).check();
  // Nothing has reached the server but the anonymous "form started".
  expect(await query("SELECT * FROM users")).toEqual([]);

  await page.getByRole("button", { name: "Continue to sign in" }).click();
  await approveAs(page, "ident!new-walkin");
  await expect(page).toHaveURL(/\/submissions\?submitted=1/);

  expect(await query("SELECT kind, aid_basis FROM applications")).toEqual([{ kind: "aid", aid_basis: "automatic" }]);
  expect(await query("SELECT * FROM aid_claims")).toEqual([]);
  expect(await draft(page)).toBeNull();
  // One "form started" for them, from before they signed in.
  expect(await query("SELECT count(*)::int AS n FROM funnel_events WHERE step = 'form_started' AND user_id IS NOT NULL")).toEqual([{ n: 1 }]);
});

test("someone who says they're new but isn't is asked for a project, with the program named", async ({ page }) => {
  await fillAsNew(page);
  await page.getByRole("button", { name: "Continue to sign in" }).click();
  await approveAs(page, "ident!e2e-oldtimer");
  await expect(page).toHaveURL(/\/apply$/);

  await expect(page.getByTestId("not-new-notice")).toHaveText(
    "it seems that you aren't new to Hack Club since you shipped to Summer of Making. please submit a project alongside your application.",
  );
  await expect(page.locator("h2.step-title").first()).toHaveText("1. Pick a project you've built.");
  await expect(page.getByRole("checkbox", { name: /Request financial aid/ })).not.toBeChecked();
  await expect(page.getByLabel("YouTube link")).toHaveValue(VIDEO);
  await expect(page.getByLabel("How'd you hear about us?")).toHaveValue("a friend");
  expect(await query("SELECT * FROM applications")).toEqual([]);
  expect(await query("SELECT newcomer, newcomer_program FROM users")).toEqual([{ newcomer: false, newcomer_program: "Summer of Making" }]);
});

test("the notice leaves the program out when the record doesn't name one", async ({ page }) => {
  await fillAsNew(page);
  await page.getByRole("button", { name: "Continue to sign in" }).click();
  await approveAs(page, "ident!noprog-1");
  await expect(page.getByTestId("not-new-notice")).toHaveText(
    "it seems that you aren't new to Hack Club. please submit a project alongside your application.",
  );
});

test("a refused automatic submission shows the form with the answers and the reason", async ({ page }) => {
  // The mock YouTube doesn't find video ids starting "private".
  await fillAsNew(page, "https://youtu.be/privateAAAA");
  await page.getByRole("button", { name: "Continue to sign in" }).click();
  await approveAs(page, "ident!new-private");
  await expect(page).toHaveURL(/\/apply$/);
  await expect(page.getByLabel("YouTube link")).toHaveValue("https://youtu.be/privateAAAA");
  await expect(page.getByRole("alert").first()).toBeVisible();
  expect(await query("SELECT * FROM applications")).toEqual([]);
  expect(await draft(page)).not.toBeNull();
  // A reload only fills the form in: the continue press was used up.
  await page.reload();
  await expect(page.getByLabel("YouTube link")).toHaveValue("https://youtu.be/privateAAAA");
  await expect(page.getByRole("button", { name: "Submit application" })).toBeEnabled();
  expect(await query("SELECT * FROM applications")).toEqual([]);
});

test("answering no signs in to the regular application with nothing filled in", async ({ page }) => {
  await fillAsNew(page);
  await page.getByRole("button", { name: "not new? go back" }).click();
  await page.getByRole("link", { name: "No, I've been here before" }).click();
  await approveAs(page, "ident!e2e-regular");
  await expect(page).toHaveURL(/\/apply$/);
  await expect(page.getByTestId("not-new-notice")).toHaveCount(0);
  await expect(page.getByLabel("YouTube link")).toHaveValue("");
});

test("a signed-in applicant never sees the question", async ({ page }) => {
  await signIn(page, "ident!e2e-signedin");
  await page.goto("/apply");
  await expect(page.getByRole("heading", { name: "Are you new to Hack Club?" })).toHaveCount(0);
  await expect(page.locator("h2.step-title").first()).toHaveText("1. Pick a project you've built.");
});

test("saved answers are dropped when the account already has an application", async ({ page, browser }) => {
  // The account applies from another browser first.
  const other = await browser.newContext();
  const first = await other.newPage();
  await fillAsNew(first);
  await first.getByRole("button", { name: "Continue to sign in" }).click();
  await approveAs(first, "ident!new-twice");
  await expect(first).toHaveURL(/\/submissions\?submitted=1/);
  await other.close();

  await fillAsNew(page, "https://youtu.be/aaaaaaaaaaa");
  await page.getByRole("button", { name: "Continue to sign in" }).click();
  await approveAs(page, "ident!new-twice");
  await expect(page).toHaveURL(/\/submissions$/);
  await expect.poll(() => draft(page)).toBeNull();
  expect(await query("SELECT count(*)::int AS n FROM applications")).toEqual([{ n: 1 }]);
});
