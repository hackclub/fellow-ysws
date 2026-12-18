import { expect, test, type Page } from "@playwright/test";
import { LITE_URL } from "../playwright.config";
import { approveAs, resetDb } from "./helpers";

test.beforeEach(resetDb);

test("landing page shows every section in order and leads to apply", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("We back teenage hackers like you.");
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.locator(".landing-hero .landing-eyebrow").first()).toHaveText("Ten weeks. Funded. 5% acceptance rate.");
  // The deadline sits under the buttons, above the Slack pill.
  await expect(page.locator(".landing-actions + [data-testid=hero-deadline] + div [data-testid=slack-pill]")).toBeVisible();
  await expect(page.getByTestId("hero-deadline")).toHaveText("Apply by January 15 at 11:59 pm EST.");
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Why Fellows?", "How it works:", "Fund or Lite?", "Who is behind this?", "Asked and answered:", "Ready?"]);
  await expect(page.getByTestId("hero-photo")).toHaveAttribute("src", "/fellows/san-francisco.jpeg");
  await expect.poll(() => page.getByTestId("hero-photo").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expect(page.getByRole("list", { name: "Past fellows" })).toBeVisible();
  await expect(page.locator("#why-section li")).toHaveCount(5);
  await expect(page.locator(".bg-orbs")).toHaveCount(1);

  const steps = page.locator("#how .cards > li");
  await expect(steps).toHaveCount(3);
  await expect(steps.nth(0)).toContainText("2 hours™");
  await expect(steps.nth(1)).toContainText("Weeks 1–9");
  await expect(steps.nth(2)).toContainText("San Francisco");

  await expect(page.getByRole("columnheader")).toHaveText(["FELLOWS FUND™", "FELLOWS LITE™"]);
  await expect(page.locator(".landing-compare tbody tr")).toHaveCount(6);
  await expect(page.getByRole("row", { name: /who gets in/i }).getByRole("cell").first()).toHaveText("you apply. some get an interview. 5% are accepted.");

  for (const name of [/pacific crest trail/, /github hq/, /lisa su/, "The Wall Street Journal", "CBS News", "NASA.gov"]) {
    await expect(page.locator("#behind").getByRole("link", { name })).toHaveAttribute("href", /^https:\/\//);
  }

  const cta = page.locator(".landing-hero").getByRole("link", { name: "Apply to FELLOWS FUND™" });
  await expect(cta).toHaveAttribute("href", "/apply");
  await expect(page.locator("#ready").getByRole("link")).toHaveText(["Apply to FELLOWS FUND™", "Start with FELLOWS LITE™"]);
  await cta.click();
  // /apply asks signed-out visitors whether they're new before any sign-in
  await expect(page).toHaveURL(/\/apply$/);
  await expect(page.getByRole("heading", { name: "Are you new to Hack Club?" })).toBeVisible();
});

test("hero offers the Slack twice: a button, and a pill with three faces", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Join the Slack" })).toHaveAttribute("href", /^https:\/\/slack\.hackclub\.com\//);
  const pill = page.getByTestId("slack-pill");
  await expect(pill).toHaveAccessibleName("join 100k+ teenagers who build, on slack");
  await expect(pill).toHaveAttribute("href", /^https:\/\/slack\.hackclub\.com\//);
  const faces = pill.locator("img");
  await expect(faces).toHaveCount(3);
  for (const face of await faces.all()) {
    expect(await face.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    expect(await face.evaluate((img) => getComputedStyle(img).borderRadius)).toBe("50%");
  }
  await expect(pill.locator(".landing-faces-count")).toHaveText("100k+");
});

test("FAQ has the eight questions, with the first answered up front", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#faq .accordion-trigger > span:first-child")).toHaveText([
    "What is Fellows Fund™?",
    "When is the deadline?",
    "How selective is it?",
    "Am I too early?",
    "Why does it cost 2 hours per person?",
    "What happens in San Francisco?",
    "What is financial aid?",
    "What is Hack Club?",
  ]);
  const first = page.getByRole("button", { name: /What is Fellows Fund/ });
  await expect(first).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#faq .accordion-trigger[aria-expanded=true]")).toHaveCount(1);
  const fee = page.getByRole("button", { name: /Why does it cost 2 hours/ });
  await expect(fee).toHaveAttribute("aria-expanded", "false");
  await fee.click();
  await expect(fee).toHaveAttribute("aria-expanded", "true");
});

test("points people who aren't ready at Fellows Lite", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("hero-callout")).toContainText("Not ready yet?");
  await expect(page.getByTestId("hero-callout").getByRole("link", { name: "FELLOWS LITE™" })).toHaveAttribute("href", LITE_URL);
  await expect(page.locator("#ready").getByRole("link", { name: "Start with FELLOWS LITE™" })).toHaveAttribute("href", LITE_URL);
  await page.getByTestId("compare-note").getByRole("link", { name: "start with FELLOWS LITE™" }).click();
  await expect(page).toHaveURL(`${LITE_URL}/`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("We back every teenage hacker. Including you.");
});

test("nav shows four links to visitors and adds Submissions once signed in", async ({ page }) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link")).toHaveText(["Apply", "How it works", "Fund or Lite?", "FAQ"]);

  await page.goto("/auth/hackclub/start?next=%2Fapply");
  await approveAs(page, "ident!nav");
  await expect(page).toHaveURL(/\/apply$/);
  await expect(nav.getByRole("link")).toHaveText(["Apply", "How it works", "Fund or Lite?", "FAQ", "Submissions"]);
  await expect(nav.getByRole("link", { name: "Apply" })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "FAQ" })).not.toHaveAttribute("aria-current", "page");

  // a section link works from another page
  await nav.getByRole("link", { name: "How it works" }).click();
  await expect(page).toHaveURL(/\/#how$/);
  await expect(page.getByRole("heading", { name: "How it works:" })).toBeInViewport();
});

test("footer has one line about Hack Club and three columns", async ({ page }) => {
  await page.goto("/docs");
  const footer = page.locator("footer");
  await expect(footer).toContainText("a project by Hack Club, a 501(c)(3) nonprofit and network of 100k+ technical high schoolers. come say hi on slack.");
  await expect(footer.locator("nav h3")).toHaveText(["Fellows", "Community", "Hack Club"]);
  await expect(footer.locator("nav div").first().getByRole("link")).toHaveText(["Apply to FELLOWS FUND™", "FELLOWS LITE™", "Docs", "FAQ"]);
  await expect(footer.getByRole("link", { name: "FELLOWS LITE™" })).toHaveAttribute("href", LITE_URL);
  await expect(footer.getByRole("link", { name: "Privacy and terms" })).toBeVisible();
});

test.describe("layout", () => {
  const sites = [
    { name: "Fund", url: "/" },
    { name: "Lite", url: `${LITE_URL}/` },
  ];
  const box = async (page: Page, selector: string) => (await page.locator(selector).first().boundingBox())!;
  const noSidewaysScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

  for (const site of sites) {
    test(`${site.name} hero fits a desktop screen, two columns`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.goto(site.url);
      for (const selector of ["h1", ".landing-actions .button", ".landing-actions .button.quiet", "[data-testid=slack-pill]"]) {
        const b = await box(page, selector);
        expect(b.y + b.height, selector).toBeLessThanOrEqual(720);
      }
      const text = await box(page, ".landing-hero-text");
      const photo = await box(page, "[data-testid=hero-photo]");
      expect(photo.x).toBeGreaterThan(text.x + text.width - 1);
      // the callout sits over the photo's lower corner without covering the buttons or the pill
      const callout = await box(page, "[data-testid=hero-callout]");
      const pill = await box(page, "[data-testid=slack-pill]");
      expect(callout.x).toBeGreaterThanOrEqual(pill.x + pill.width);
      expect(await noSidewaysScroll(page)).toBe(true);
    });

    test(`${site.name} home page stacks into one column on a phone`, async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 667 });
      await page.goto(site.url);
      const text = await box(page, ".landing-hero-text");
      const photo = await box(page, "[data-testid=hero-photo]");
      const callout = await box(page, "[data-testid=hero-callout]");
      expect(photo.y).toBeGreaterThanOrEqual(text.y + text.height);
      expect(callout.y).toBeGreaterThanOrEqual(photo.y + photo.height);
      const h1 = await box(page, "h1");
      expect(h1.y + h1.height).toBeLessThanOrEqual(667);
      // every comparison cell is on screen width, labelled with its program
      const cell = page.locator(".landing-compare tbody td").first();
      const c = (await cell.boundingBox())!;
      expect(c.x).toBeGreaterThanOrEqual(0);
      expect(c.x + c.width).toBeLessThanOrEqual(375);
      expect(await cell.evaluate((td) => getComputedStyle(td, "::before").content)).toMatch(/FELLOWS (FUND|LITE)™/);
      expect(await noSidewaysScroll(page)).toBe(true);
    });
  }
});
