import { execFileSync } from "node:child_process";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { LITE_URL } from "../playwright.config";
import { E2E_DB } from "./global-setup";
import { approveAs, closeExtraWindows, query, resetDb } from "./helpers";

// Inside the city's "facebook" building: the frame around the public project pages, the feed, search
// by name, the profile and likes. See openspec/changes/lite-facebook/specs/.

const lite = (path: string) => `${LITE_URL}${path}`;

type Seed = {
  people: { sub: string; name: string; joined?: boolean }[];
  projects: { slug: string; owner: string; name: string; description?: string; ships?: number; minutesAgo?: number; hidden?: boolean; status?: "approved" | "submitted"; journal?: string }[];
  likes?: [string, string][];
};

/** Writes people and projects straight into the test database (see e2e/seed-projects.ts). */
function seed(spec: Seed) {
  execFileSync("npx", ["tsx", "--conditions=react-server", "e2e/seed-projects.ts", JSON.stringify(spec)], { env: { ...process.env, DATABASE_URL: E2E_DB }, stdio: ["ignore", "ignore", "inherit"] });
}

const OWNER = "ident!fb-owner";
const FAN = "ident!fb-fan";
const QUIET = "ident!fb-quiet";

// Eight public projects, newest first as listed, and three that must never be seen.
const NAMES = ["Tiny Synth", "Paper Maps", "Kana Dash", "Frostbyte", "Chai Ledger", "Lantern", "Nordlys", "Samovar"];
const slugOf = (name: string) => name.toLowerCase().replace(/\W+/g, "-");
const SYNTH = slugOf("Tiny Synth");

function seedFeed(over: Partial<Seed> = {}) {
  seed({
    people: [
      { sub: OWNER, name: "Ada Lovelace-Private" },
      { sub: FAN, name: "Zelda Fitzgerald-Private" },
      { sub: QUIET, name: "Quincy Jones-Private" },
      { sub: "ident!fb-other", name: "Grace Hopper-Private" },
      { sub: "ident!fb-visitor", name: "Vera Outsider-Private", joined: false },
    ],
    projects: [
      ...NAMES.map((name, i) => ({ slug: slugOf(name), owner: i === 1 ? "ident!fb-other" : OWNER, name, minutesAgo: i * 10, ...(i === 0 ? { ships: 2, journal: "- called three shop owners\n- **one** said yes <script>window.pwned = 1</script> ![chart](https://tracker.example/p.png)", description: "A synth that fits in a browser tab.\n\nPlays from your keyboard." } : {}) })),
      { slug: "secret-synth", owner: OWNER, name: "Secret Synth", hidden: true },
      { slug: "waiting-synth", owner: OWNER, name: "Waiting Synth", status: "submitted" as const },
    ],
    likes: [[QUIET, SYNTH]],
    ...over,
  });
}

async function signedIn(browser: Browser, sub: string, options: Parameters<Browser["newContext"]>[0] = {}): Promise<Page> {
  const page = await (await browser.newContext(options)).newPage();
  await page.goto(lite("/dashboard"));
  await approveAs(page, sub);
  await expect(page).toHaveURL(lite("/dashboard"));
  return page;
}

/** The same person in a browser with scripting off. */
async function withoutScripts(browser: Browser, from?: BrowserContext): Promise<Page> {
  return (await browser.newContext({ javaScriptEnabled: false, storageState: from ? await from.storageState() : undefined })).newPage();
}

const feed = (page: Page) => page.getByTestId("lite-directory");
const reels = (page: Page) => page.getByTestId("fb-reel");
const reel = (page: Page, name: string) => reels(page).filter({ has: page.getByRole("heading", { name }) });
/** Which project is at the top of the feed's column, once scrolling has come to rest on one. */
async function showing(page: Page): Promise<string | null> {
  return feed(page).evaluate((el) => {
    const top = el.getBoundingClientRect().top;
    const at = [...el.children].find((c) => Math.abs(c.getBoundingClientRect().top - top) < 2);
    return at?.getAttribute("data-slug") ?? null;
  });
}
const expectShowing = (page: Page, name: string) => expect.poll(() => showing(page), { message: `the feed rests on ${name}` }).toBe(slugOf(name));

test.beforeEach(resetDb);
test.afterEach(closeExtraWindows);

test.describe("the frame", () => {
  test("stands in for the site's navigation, for a visitor and for a participant", async ({ page, browser }) => {
    seedFeed();
    await page.goto(lite("/projects"));
    const frame = page.getByTestId("fb-frame");
    await expect(frame.getByRole("link", { name: "thefacebook, the Fellows Lite projects" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Projects/);
    // No site header and no separate way back: only the frame's own links.
    await expect(page.locator("header.site-header")).toHaveCount(0);
    await expect(page.getByTestId("lite-back")).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link")).toHaveText(["home", "sign in"]);
    await expect(frame.locator('a[href^="/hq"], a[href^="/dashboard"], a[href^="/shop"]')).toHaveCount(0);
    // On the feed the site's footer is put away and the frame carries its links.
    await expect(page.locator("footer.site-footer")).toBeHidden();
    await expect(frame.getByRole("link", { name: "Privacy and terms" })).toBeVisible();

    await frame.getByRole("link", { name: "Tiny Synth" }).first().click();
    await expect(page).toHaveURL(lite(`/p/${SYNTH}`));
    await expect(page.getByTestId("fb-frame")).toBeVisible();
    await expect(page.locator("header.site-header")).toHaveCount(0);
    await expect(page.locator("footer.site-footer")).toBeVisible();

    const fan = await signedIn(browser, FAN);
    await fan.goto(lite("/projects"));
    await expect(fan.getByRole("navigation", { name: "Main" }).getByRole("link")).toHaveText(["home", "my projects", "back to the city"]);
    await expect(fan.getByTestId("lite-back")).toHaveCount(0);
    await fan.getByRole("link", { name: "back to the city" }).click();
    await expect(fan).toHaveURL(lite("/dashboard"));

    // Starting a project is not part of it: that is the garage's packing table.
    await fan.goto(lite("/projects/new"));
    await expect(fan).toHaveURL(lite("/hq?at=table&start=1"));
    await expect(fan.getByTestId("fb-frame")).toHaveCount(0);
  });

  test("offers the join step, not the city, to someone signed in who hasn't joined", async ({ browser }) => {
    seedFeed();
    const page = await (await browser.newContext()).newPage();
    await page.goto(lite("/dashboard"));
    await approveAs(page, "ident!fb-visitor");
    await page.goto(lite("/projects"));
    await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link")).toHaveText(["home", "join"]);
    await expect(reel(page, "Tiny Synth").getByRole("link", { name: "join to like" })).toHaveAttribute("href", `/join?next=%2Fp%2F${SYNTH}`);
    await expect(reel(page, "Tiny Synth").getByRole("button")).toHaveCount(0);
  });

  test("keeps its text readable and fetches nothing from anywhere else", async ({ page }) => {
    seedFeed();
    const elsewhere: string[] = [];
    page.on("request", (r) => {
      const host = new URL(r.url()).hostname;
      if (!["localhost", "lite.localhost"].includes(host) && !r.url().startsWith("data:")) elsewhere.push(r.url());
    });
    for (const path of ["/projects", "/projects?q=synth", `/p/${SYNTH}`]) {
      await page.goto(lite(path));
      await expect(page.getByTestId("fb-frame")).toBeVisible();
      const smallest = await page.getByTestId("fb-frame").evaluate((frame) => {
        const sizes = [...frame.querySelectorAll<HTMLElement>("*")].filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())).map((el) => parseFloat(getComputedStyle(el).fontSize));
        return Math.min(...sizes);
      });
      expect(smallest, path).toBeGreaterThanOrEqual(12);
      expect(await page.getByTestId("fb-frame").locator("img[src^='http']:not([src*='localhost'])").count(), path).toBe(0);
    }
    expect(elsewhere).toEqual([]);
  });

  test("fits a phone, with the search box in reach and one project across the width", async ({ browser }) => {
    seedFeed();
    const page = await (await browser.newContext({ viewport: { width: 390, height: 780 } })).newPage();
    for (const path of ["/projects", "/projects?q=a", `/p/${SYNTH}`]) {
      await page.goto(lite(path));
      await expect(page.getByTestId("fb-frame")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(390);
    }
    await page.goto(lite("/projects"));
    const box = (await reels(page).first().boundingBox())!;
    expect(box.width).toBeGreaterThan(370);
    await expect(reel(page, "Tiny Synth").getByRole("link", { name: "View profile" })).toBeInViewport();
    await page.getByLabel("quick search").fill("lantern");
    await page.getByRole("button", { name: "go" }).click();
    await expect(page.getByTestId("fb-results").getByRole("link", { name: "Lantern" })).toBeVisible();
  });
});

test.describe("the feed", () => {
  test("shows one project at a time, newest approved first, and rests on whole projects", async ({ page }) => {
    seedFeed();
    await page.goto(lite("/projects"));
    // The first part: six of the eight, in order, each as tall as the column.
    await expect(reels(page)).toHaveCount(6);
    await expect(reels(page).getByRole("heading")).toContainText(NAMES.slice(0, 6));
    const column = (await feed(page).boundingBox())!;
    for (const r of await reels(page).all()) expect(Math.abs((await r.boundingBox())!.height - column.height)).toBeLessThan(2);

    const first = reel(page, "Tiny Synth");
    await expect(first.getByTestId("fb-position")).toHaveText("1 of 8");
    await expect(first).toContainText("by Ada · 2 releases · updated");
    await expect(first).toContainText("A synth that fits in a browser tab. Plays from your keyboard.");
    await expect(first).toContainText("no picture yet");
    await expect(first.getByTestId("fb-like-count")).toHaveText("1 fellow likes this");
    await expect(reel(page, "Kana Dash").getByTestId("fb-like-count")).toHaveText("no likes yet");
    await expect(first).toBeInViewport({ ratio: 0.99 });
    await expect(reel(page, "Paper Maps")).not.toBeInViewport();
    // Never a hidden project, or one with nothing approved.
    await expect(page.getByTestId("fb-frame")).not.toContainText(/Secret Synth|Waiting Synth/);

    // Scrolling part of the way comes to rest on the next whole project.
    await feed(page).hover();
    await page.mouse.wheel(0, column.height * 0.7);
    await expectShowing(page, "Paper Maps");
    await expect(reel(page, "Paper Maps")).toBeInViewport({ ratio: 0.99 });
  });

  test("moves one project at a time with the controls and the keyboard, but not while typing", async ({ page }) => {
    seedFeed();
    await page.goto(lite("/projects"));
    await expectShowing(page, "Tiny Synth");
    await reel(page, "Tiny Synth").getByRole("link", { name: "next" }).click();
    await expectShowing(page, "Paper Maps");
    await expect(reel(page, "Paper Maps").getByTestId("fb-position")).toHaveText("2 of 8");
    await page.keyboard.press("j");
    await expectShowing(page, "Kana Dash");
    await page.keyboard.press("ArrowDown");
    await expectShowing(page, "Frostbyte");
    await page.keyboard.press("k");
    await expectShowing(page, "Kana Dash");
    await page.keyboard.press("ArrowUp");
    await expectShowing(page, "Paper Maps");
    await reel(page, "Paper Maps").getByRole("link", { name: "previous" }).click();
    await expectShowing(page, "Tiny Synth");
    // The first project has nothing before it.
    await expect(reel(page, "Tiny Synth").getByRole("link", { name: "previous" })).toHaveCount(0);

    // Letters typed into the search box are letters.
    await page.getByLabel("quick search").pressSequentially("jjk");
    await expect(page.getByLabel("quick search")).toHaveValue("jjk");
    await page.waitForTimeout(400);
    expect(await showing(page)).toBe(SYNTH);
  });

  test("does not animate for someone who asks for reduced motion", async ({ browser }) => {
    seedFeed();
    const page = await (await browser.newContext({ reducedMotion: "reduce" })).newPage();
    await page.goto(lite("/projects"));
    await expectShowing(page, "Tiny Synth");
    // The move is done by the time the click returns: there is nothing to wait for.
    const moved = await reel(page, "Tiny Synth")
      .getByRole("link", { name: "next" })
      .evaluate((a: HTMLElement) => {
        a.click();
        const list = a.closest("ul")!;
        return Math.round(list.scrollTop) === Math.round(list.clientHeight);
      });
    expect(moved).toBe(true);
  });

  test("loads older projects near the end, each once, and says when there are no more", async ({ page }) => {
    seedFeed();
    await page.goto(lite("/projects"));
    await expect(reels(page)).toHaveCount(6);
    for (let i = 0; i < 5; i++) await page.keyboard.press("j");
    await expect(reels(page)).toHaveCount(8);
    expect(await reels(page).evaluateAll((els) => els.map((e) => e.getAttribute("data-slug")))).toEqual(NAMES.map(slugOf));
    await page.keyboard.press("j");
    await page.keyboard.press("j");
    await expectShowing(page, "Samovar");
    await expect(reel(page, "Samovar").getByTestId("fb-position")).toHaveText("8 of 8");
    await expect(page.getByTestId("fb-feed-end")).toHaveText("that's every project. you've reached the first one.");
    await expect(reel(page, "Samovar").getByRole("link", { name: "next" })).toHaveCount(0);
  });

  test("asking for the next project on the last loaded one brings the older ones in", async ({ page }) => {
    seedFeed();
    await page.goto(lite("/projects"));
    // Jump straight to the sixth without passing through the fifth, so nothing has been fetched yet on the way.
    await feed(page).evaluate((el) => el.scrollTo({ top: el.scrollHeight, behavior: "instant" as ScrollBehavior }));
    await expectShowing(page, "Lantern");
    await reel(page, "Lantern").getByRole("link", { name: "next" }).click();
    await expectShowing(page, "Nordlys");
    await expect(reels(page)).toHaveCount(8);
  });

  test("pages through every project by link with scripting off", async ({ browser }) => {
    seedFeed();
    const page = await withoutScripts(browser);
    await page.goto(lite("/projects"));
    await expect(reels(page)).toHaveCount(6);
    // Previous and next are plain anchors to the neighbouring project.
    await expect(reel(page, "Tiny Synth").getByRole("link", { name: "next" })).toHaveAttribute("href", `#p-${slugOf("Paper Maps")}`);
    await page.getByTestId("fb-feed-end").getByRole("link", { name: "older projects" }).click();
    await expect(page).toHaveURL(/\/projects\?after=\d+\.lantern$/);
    await expect(reels(page).getByRole("heading")).toContainText(["Nordlys", "Samovar"]);
    await expect(reels(page)).toHaveCount(2);
    await expect(reel(page, "Nordlys").getByTestId("fb-position")).toHaveText("7 of 8");
    await expect(page.getByTestId("fb-feed-end")).toContainText("that's every project");

    // A cursor that isn't one starts from the top; one past the end says so.
    await page.goto(lite("/projects?after=nonsense"));
    await expect(reels(page)).toHaveCount(6);
    await page.goto(lite("/projects?after=1.a"));
    await expect(page.locator("main")).toContainText("there is nothing older than that");
  });

  test("says so when nothing has been released", async ({ page }) => {
    await page.goto(lite("/projects"));
    await expect(page.getByTestId("fb-frame")).toBeVisible();
    await expect(feed(page)).toHaveCount(0);
    await expect(page.locator("main")).toContainText("nothing has been released yet");
  });
});

test.describe("search", () => {
  test("finds public projects by part of their name, and by nothing else", async ({ page }) => {
    seedFeed();
    await page.goto(lite("/projects"));
    await page.getByLabel("quick search").fill("  SYN ");
    await page.getByLabel("quick search").press("Enter");
    await expect(page).toHaveURL(/\/projects\?q=/);
    const results = page.getByTestId("fb-results");
    // The hidden "Secret Synth" and the unapproved "Waiting Synth" are never found.
    await expect(results.getByRole("listitem")).toHaveCount(1);
    await expect(results).toContainText("by Ada · 2 releases");
    await expect(results).toContainText("1 fellow likes this");
    await expect(results.getByRole("button")).toHaveCount(0);
    await expect(page.getByLabel("quick search")).toHaveValue("SYN");
    await results.getByRole("link", { name: "Tiny Synth" }).click();
    await expect(page).toHaveURL(lite(`/p/${SYNTH}`));

    for (const q of ["Ada", "Lovelace", "browser tab", "release", "Secret Synth", "zzzz"]) {
      await page.goto(lite(`/projects?q=${encodeURIComponent(q)}`));
      await expect(page.getByTestId("fb-no-results"), q).toContainText(`no projects matched “${q}”`);
      await expect(page.getByTestId("fb-results")).toHaveCount(0);
    }
    await page.getByTestId("fb-no-results").getByRole("link", { name: "back to all projects" }).click();
    await expect(page).toHaveURL(lite("/projects"));
    await expect(reels(page)).toHaveCount(6);

    // Nothing but spaces is not a search.
    await page.goto(lite("/projects?q=%20%20"));
    await expect(reels(page)).toHaveCount(6);
    // Far too much text is cut to 80 characters, and the page is still a page.
    await page.goto(lite(`/projects?q=${"x".repeat(500)}`));
    await expect(page.getByTestId("fb-no-results")).toContainText(`“${"x".repeat(80)}”`);
    await expect(page.getByTestId("fb-no-results")).not.toContainText("x".repeat(81));
  });

  test("lists matches newest first", async ({ page }) => {
    seedFeed();
    await page.goto(lite("/projects?q=a"));
    await expect(page.getByTestId("fb-results").locator(".fb-result-name")).toHaveText(NAMES.filter((n) => /a/i.test(n)));
  });
});

test.describe("a project's profile", () => {
  test("lays out what is public in three boxes and shows nothing private", async ({ page }) => {
    seedFeed();
    await page.goto(lite(`/p/${SYNTH}`));
    await expect(page).toHaveTitle("Tiny Synth — Hack Club Fellows Lite");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Tiny Synth’s Profile");
    for (const box of ["Picture", "Information", "The Wall", "Likes"]) await expect(page.getByRole("heading", { level: 2, name: box })).toBeVisible();
    await expect(page.getByTestId("public-owner")).toHaveText("by Ada");
    await expect(page.getByTestId("public-releases")).toHaveText("2 releases");
    await expect(page.getByRole("region", { name: "Information" })).toContainText("Plays from your keyboard.");
    const ships = page.getByTestId("public-ship");
    await expect(ships).toHaveCount(2);
    await expect(ships.nth(0)).toContainText("Ship #2");
    // The journal is markdown, formatted: a list, bold text, and nothing a writer could use against a reader.
    const journal = ships.nth(0).getByTestId("journal");
    await expect(journal.getByRole("listitem")).toHaveCount(2);
    await expect(journal.getByRole("listitem").first()).toHaveText("called three shop owners");
    await expect(journal.locator("strong")).toHaveText("one");
    await expect(journal).toContainText("<script>window.pwned = 1</script>");
    await expect(journal).toContainText("(release 2)");
    await expect(journal.locator("img, script")).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { pwned?: number }).pwned)).toBeUndefined();
    expect(await page.content()).not.toContain("tracker.example");
    await expect(ships.nth(1)).toContainText("Ship #1");
    await expect(ships.nth(0).getByRole("link", { name: "Try it" })).toHaveAttribute("href", `https://${SYNTH}.example.com`);
    await expect(page.locator("body")).not.toContainText(/Lovelace|Private|private\.example|private-hackatime|4242|lapse\.hackclub\.com|alt coins/i);

    // Hidden and unapproved projects have no page.
    for (const slug of ["secret-synth", "waiting-synth", "no-such-project"]) expect((await page.goto(lite(`/p/${slug}`)))?.status(), slug).toBe(404);
  });
});

test.describe("likes", () => {
  const likesOf = async (slug: string) => (await query<{ n: number }>("SELECT count(*)::int AS n FROM lite_project_likes l JOIN lite_projects p ON p.id = l.project_id WHERE p.slug = $1", [slug]))[0].n;

  test("a participant likes and unlikes from the feed, in place", async ({ browser }) => {
    seedFeed();
    const page = await signedIn(browser, FAN);
    await page.goto(lite("/projects"));
    await page.keyboard.press("j");
    await page.keyboard.press("j");
    await expectShowing(page, "Kana Dash");
    const kana = reel(page, "Kana Dash");
    await expect(kana.getByTestId("fb-like-count")).toHaveText("no likes yet");

    await kana.getByRole("button", { name: "Like this project" }).click();
    await expect(kana.getByTestId("fb-like-count")).toHaveText("1 fellow likes this");
    await expect(kana.getByRole("button", { name: "Unlike this project" })).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => likesOf(slugOf("Kana Dash"))).toBe(1);
    // The feed is where it was, on the same page.
    expect(await showing(page)).toBe(slugOf("Kana Dash"));
    await expect(page).toHaveURL(lite("/projects"));

    // It is still there after a reload, and can be taken back.
    await page.reload();
    await expect(reel(page, "Kana Dash").getByRole("button", { name: "Unlike this project" })).toBeVisible();
    await reel(page, "Kana Dash").getByRole("button", { name: "Unlike this project" }).click();
    await expect(reel(page, "Kana Dash").getByTestId("fb-like-count")).toHaveText("no likes yet");
    await expect.poll(() => likesOf(slugOf("Kana Dash"))).toBe(0);

    // Pressing it many times in a row still leaves one like or none.
    const synth = reel(page, "Tiny Synth");
    await synth.getByRole("button", { name: "Like this project" }).click();
    await expect(synth.getByTestId("fb-like-count")).toHaveText("2 fellows like this");
    await expect.poll(() => likesOf(SYNTH)).toBe(2);
  });

  test("works as a plain form with scripting off, from the profile and from the feed", async ({ browser }) => {
    seedFeed();
    const signed = await signedIn(browser, FAN);
    const page = await withoutScripts(browser, signed.context());

    await page.goto(lite(`/p/${SYNTH}`));
    const likes = page.getByRole("region", { name: "Likes" });
    await expect(likes.getByTestId("fb-like-count")).toHaveText("1 fellow likes this");
    await likes.getByRole("button", { name: "Like this project" }).click();
    await expect(page).toHaveURL(lite(`/p/${SYNTH}`));
    await expect(likes.getByTestId("fb-like-count")).toHaveText("2 fellows like this");
    await likes.getByRole("button", { name: "Unlike this project" }).click();
    await expect(page).toHaveURL(lite(`/p/${SYNTH}`));
    await expect(likes.getByTestId("fb-like-count")).toHaveText("1 fellow likes this");

    // From the feed it comes back to the project that was liked.
    await page.goto(lite("/projects"));
    await reel(page, "Frostbyte").getByRole("button", { name: "Like this project" }).click();
    await expect(page).toHaveURL(lite(`/projects#p-${slugOf("Frostbyte")}`));
    await expect(reel(page, "Frostbyte").getByTestId("fb-like-count")).toHaveText("1 fellow likes this");
    await expect(reel(page, "Frostbyte")).toBeInViewport({ ratio: 0.9 });
    expect(await likesOf(slugOf("Frostbyte"))).toBe(1);
  });

  test("a visitor sees the count and a way to sign in that comes back to the project", async ({ page }) => {
    seedFeed();
    await page.goto(lite(`/p/${SYNTH}`));
    const likes = page.getByRole("region", { name: "Likes" });
    await expect(likes.getByTestId("fb-like-count")).toHaveText("1 fellow likes this");
    await expect(likes.getByRole("button")).toHaveCount(0);
    await likes.getByRole("link", { name: "sign in to like" }).click();
    await approveAs(page, FAN);
    await expect(page).toHaveURL(lite(`/p/${SYNTH}`));
    await page.getByRole("region", { name: "Likes" }).getByRole("button", { name: "Like this project" }).click();
    await expect(page.getByRole("region", { name: "Likes" }).getByTestId("fb-like-count")).toHaveText("2 fellows like this");
  });

  test("the owner sees the count, no button, and never who liked it", async ({ browser }) => {
    seedFeed({ likes: [[QUIET, SYNTH], [FAN, SYNTH]] });
    const page = await signedIn(browser, OWNER);
    await page.goto(lite(`/p/${SYNTH}`));
    const likes = page.getByRole("region", { name: "Likes" });
    await expect(likes.getByTestId("fb-like-count")).toHaveText("2 fellows like this");
    await expect(likes.getByRole("button")).toHaveCount(0);
    await expect(likes.getByRole("link")).toHaveCount(0);
    await page.goto(lite("/projects"));
    await expect(reel(page, "Tiny Synth").getByRole("button", { name: /like/i })).toHaveCount(0);
    // Someone else's project, in the same feed, can be liked.
    await expect(reel(page, "Paper Maps").getByRole("button", { name: "Like this project" })).toBeVisible();
    for (const path of ["/projects", `/p/${SYNTH}`, "/projects?q=synth"]) {
      await page.goto(lite(path));
      await expect(page.getByTestId("fb-frame")).toBeVisible();
      // The whole page source, not just what is drawn: nothing sent to the browser names a liker.
      const source = await page.content();
      const at = source.search(/Zelda|Fitzgerald|Quincy|Jones|ident!fb-(fan|quiet)/);
      expect(at < 0 ? null : source.slice(Math.max(0, at - 80), at + 80), path).toBeNull();
    }
  });

  test("a like sent for a project that can't be liked changes nothing and leaves the feed in order", async ({ browser }) => {
    seedFeed({ likes: [[QUIET, slugOf("Samovar")], [FAN, slugOf("Samovar")]] });
    const signed = await signedIn(browser, OWNER);
    const page = await withoutScripts(browser, signed.context());
    await page.goto(lite(`/p/${slugOf("Paper Maps")}`));
    // The form is real, so its target can be changed by hand: the owner's own project, a hidden one, one that doesn't exist.
    for (const slug of [SYNTH, "secret-synth", "waiting-synth", "no-such-project"]) {
      await page.goto(lite(`/p/${slugOf("Paper Maps")}`));
      await page.locator('[data-testid="fb-like"] input[name="slug"]').evaluate((el: HTMLInputElement, s) => (el.value = s), slug);
      await page.getByRole("region", { name: "Likes" }).getByRole("button").click();
      await expect(page).toHaveURL(lite("/projects"));
    }
    expect(await query("SELECT 1 FROM lite_project_likes l JOIN lite_projects p ON p.id = l.project_id WHERE p.slug <> $1", [slugOf("Samovar")])).toEqual([]);
    // The most liked project is the oldest, and it is still last.
    await page.goto(lite("/projects?q=a"));
    await expect(page.getByTestId("fb-results").locator(".fb-result-name").last()).toHaveText("Samovar");
  });
});
