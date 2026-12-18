import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, db } from "@/db";
import { liteProjects, liteShips } from "@/db/schema";
import { resetDb } from "../../../test/db";
import { approveShip, makeEntry, makeLiteProject, makeParticipant, type MadeProject } from "../../../test/lite-factories";
import { likeProject } from "./likes";
import { parseCursor, publicProject, publicProjectsPage, searchPublicProjects, searchQuery, SEARCH_RESULTS_MAX } from "./public";

// See openspec/changes/lite-facebook/specs/lite-project-feed/spec.md.

beforeEach(resetDb);
afterAll(closeDb);

const T0 = Date.UTC(2026, 10, 1, 12);
/** A moment `n` minutes after the start of the test's clock: a later ship has a higher number. */
const at = (n: number) => new Date(T0 + n * 60_000);
const slugs = (ps: { slug: string }[]) => ps.map((p) => p.slug);

/** Reads the whole feed in parts of `size`, the way a browser does. */
async function readAll(size: number, between?: (part: number) => Promise<void>) {
  const seen: string[] = [];
  let after: string | null = null;
  for (let part = 0; part < 50; part++) {
    const page = await publicProjectsPage(after, size, null);
    seen.push(...slugs(page.projects));
    if (!page.next) return seen;
    after = page.next;
    await between?.(part);
  }
  throw new Error("the feed never ended");
}

describe("the feed", () => {
  it("is ordered by each project's latest approved ship, newest first", async () => {
    const owner = await makeParticipant();
    const old = await makeLiteProject(owner.id, { approvedAt: at(1) });
    const newest = await makeLiteProject(owner.id, { approvedAt: at(3) });
    const middle = await makeLiteProject(owner.id, { approvedAt: at(2) });
    // A second ship moves an old project to the front.
    const revived = await makeLiteProject(owner.id, { approvedAt: at(0) });
    await approveShip(revived.id, 2, at(4));

    const page = await publicProjectsPage(null, 10, null);
    expect(slugs(page.projects)).toEqual(slugs([revived, newest, middle, old]));
    expect(page).toMatchObject({ next: null, total: 4, start: 1 });
    expect(page.projects[0]).toMatchObject({ lastShippedAt: at(4), ships: [{ number: 2 }, { number: 1 }] });
  });

  it("leaves out hidden projects and projects with nothing approved", async () => {
    const owner = await makeParticipant();
    const shown = await makeLiteProject(owner.id);
    await makeLiteProject(owner.id, { hidden: true });
    await makeLiteProject(owner.id, { ships: 0 });
    await makeLiteProject(owner.id, { shipStatus: "submitted" });
    await makeLiteProject(owner.id, { shipStatus: "rejected" });

    const page = await publicProjectsPage(null, 10, null);
    expect(slugs(page.projects)).toEqual([shown.slug]);
    expect(page.total).toBe(1);
  });

  it("continues in parts with nothing repeated or skipped, and says where each part stands", async () => {
    const owner = await makeParticipant();
    const made: MadeProject[] = [];
    for (let i = 0; i < 7; i++) made.push(await makeLiteProject(owner.id, { approvedAt: at(i) }));
    const newestFirst = slugs(made).reverse();

    const first = await publicProjectsPage(null, 3, null);
    expect(slugs(first.projects)).toEqual(newestFirst.slice(0, 3));
    expect(first).toMatchObject({ total: 7, start: 1 });
    const second = await publicProjectsPage(first.next, 3, null);
    expect(slugs(second.projects)).toEqual(newestFirst.slice(3, 6));
    expect(second).toMatchObject({ total: 7, start: 4 });
    const third = await publicProjectsPage(second.next, 3, null);
    expect(slugs(third.projects)).toEqual(newestFirst.slice(6));
    expect(third).toMatchObject({ next: null, total: 7, start: 7 });

    expect(await readAll(2)).toEqual(newestFirst);
    // Exactly a part's worth: the last part is full and still knows it is the last.
    expect((await publicProjectsPage(null, 7, null)).next).toBeNull();
  });

  it("orders projects approved at the same moment the same way every time", async () => {
    const owner = await makeParticipant();
    for (let i = 0; i < 5; i++) await makeLiteProject(owner.id, { approvedAt: at(1) });
    const whole = slugs((await publicProjectsPage(null, 10, null)).projects);
    expect(await readAll(2)).toEqual(whole);
    expect(new Set(whole).size).toBe(5);
  });

  it("shows each older project once when ships are approved while someone is browsing", async () => {
    const owner = await makeParticipant();
    const made: MadeProject[] = [];
    for (let i = 0; i < 6; i++) made.push(await makeLiteProject(owner.id, { approvedAt: at(i) }));
    const newestFirst = slugs(made).reverse();

    const seen = await readAll(2, async (part) => {
      // After the first part: a brand new project appears, and one already seen ships again.
      if (part !== 0) return;
      await makeLiteProject(owner.id, { approvedAt: at(100) });
      await approveShip(made[5].id, 2, at(101));
    });
    expect(seen).toEqual(newestFirst);
  });

  it("starts from the top when the cursor isn't one", async () => {
    const owner = await makeParticipant();
    const p = await makeLiteProject(owner.id);
    for (const bad of ["", "nonsense", "12.", ".slug", "1e3.slug", "12.UPPER", "12.a b", "9".repeat(16) + ".x", "1.x'; DROP TABLE users;--", undefined, null]) {
      expect(parseCursor(bad)).toBeNull();
      expect(slugs((await publicProjectsPage(bad, 5, null)).projects)).toEqual([p.slug]);
    }
    expect(parseCursor("1798000000000.tiny-synth-a1b2c3")).toEqual({ ms: "1798000000000", slug: "tiny-synth-a1b2c3" });
  });

  it("is empty when nothing is public", async () => {
    expect(await publicProjectsPage(null, 5, null)).toEqual({ projects: [], next: null, total: 0, start: 1 });
  });
});

describe("likes on the public reads", () => {
  it("carry the count and what the viewer has to do with the project, on the feed, in search and on the page", async () => {
    const owner = await makeParticipant();
    const fan = await makeParticipant();
    const other = await makeParticipant();
    const p = await makeLiteProject(owner.id, { name: "Tiny Synth" });
    await likeProject(fan.id, p.slug);
    await likeProject(other.id, p.slug);

    const reads = async (viewer: string | null) => [
      (await publicProjectsPage(null, 5, viewer)).projects[0],
      (await searchPublicProjects("synth", viewer))!.projects[0],
      (await publicProject(p.slug, viewer))!,
    ];
    for (const r of await reads(fan.id)) expect(r).toMatchObject({ likes: 2, likedByViewer: true, ownedByViewer: false });
    for (const r of await reads(owner.id)) expect(r).toMatchObject({ likes: 2, likedByViewer: false, ownedByViewer: true });
    for (const r of await reads(null)) expect(r).toMatchObject({ likes: 2, likedByViewer: false, ownedByViewer: false });
    // Nothing that is read says who liked it.
    const everything = JSON.stringify(await reads(owner.id));
    for (const id of [fan.id, other.id, owner.id, fan.hcId, other.hcId]) expect(everything).not.toContain(id);
  });

  it("don't change the order", async () => {
    const owner = await makeParticipant();
    const fan = await makeParticipant();
    const older = await makeLiteProject(owner.id, { name: "Loved thing", approvedAt: at(1) });
    const newer = await makeLiteProject(owner.id, { name: "New thing", approvedAt: at(2) });
    await likeProject(fan.id, older.slug);

    expect(slugs((await publicProjectsPage(null, 5, null)).projects)).toEqual([newer.slug, older.slug]);
    expect(slugs((await searchPublicProjects("thing", null))!.projects)).toEqual([newer.slug, older.slug]);
  });
});

describe("search", () => {
  it("matches part of a project's name in any case, newest first", async () => {
    const owner = await makeParticipant();
    const synth = await makeLiteProject(owner.id, { name: "Tiny Synth", approvedAt: at(1) });
    const big = await makeLiteProject(owner.id, { name: "SYNTHWAVE radio", approvedAt: at(2) });
    await makeLiteProject(owner.id, { name: "Paper Maps", approvedAt: at(3) });

    for (const q of ["syn", "SYN", "  Synth  ", "nth"]) expect(slugs((await searchPublicProjects(q, null))!.projects)).toEqual([big.slug, synth.slug]);
    expect(await searchPublicProjects("tiny synth", null)).toMatchObject({ query: "tiny synth", more: false, projects: [{ slug: synth.slug, name: "Tiny Synth" }] });
  });

  it("matches the name only: not the description, the maker, a ship or the slug", async () => {
    const owner = await makeParticipant("ident!zelda");
    const p = await makeLiteProject(owner.id, { name: "Paper Maps", description: "a quokka atlas" });

    for (const q of ["quokka", "zelda", "Name", "ship 1 notes", "github", p.slug.slice(0, 4), "ht-"]) {
      expect((await searchPublicProjects(q, null))!.projects, q).toEqual([]);
    }
    expect((await searchPublicProjects("paper", null))!.projects).toHaveLength(1);
  });

  it("never finds a hidden project or one with nothing approved", async () => {
    const owner = await makeParticipant();
    const hidden = await makeLiteProject(owner.id, { name: "Secret Synth", hidden: true });
    await makeLiteProject(owner.id, { name: "Draft Synth", ships: 0 });
    await makeLiteProject(owner.id, { name: "Waiting Synth", shipStatus: "submitted" });

    expect((await searchPublicProjects("synth", null))!.projects).toEqual([]);
    expect((await searchPublicProjects("Secret Synth", null))!.projects).toEqual([]);
    // Shown again, it is found again.
    await db().update(liteProjects).set({ hiddenAt: null }).where(eq(liteProjects.id, hidden.id));
    expect(slugs((await searchPublicProjects("synth", null))!.projects)).toEqual([hidden.slug]);
  });

  it("has nothing to search for when the box is empty", async () => {
    await makeLiteProject((await makeParticipant()).id);
    for (const q of ["", "   ", "\t\n", null, undefined]) expect(await searchPublicProjects(q, null)).toBeNull();
  });

  it("runs on the first 80 characters", async () => {
    const owner = await makeParticipant();
    const name = "a".repeat(80);
    const p = await makeLiteProject(owner.id, { name });

    expect(searchQuery("x".repeat(500))).toHaveLength(80);
    const found = (await searchPublicProjects(name + "b".repeat(420), null))!;
    expect(found.query).toBe(name);
    expect(slugs(found.projects)).toEqual([p.slug]);
  });

  it("treats what was typed as text, not as a pattern", async () => {
    const owner = await makeParticipant();
    const p = await makeLiteProject(owner.id, { name: "100% (real) [beta] a.b" });
    await makeLiteProject(owner.id, { name: "plain" });

    for (const q of ["100%", "(real)", "[beta]", "a.b"]) expect(slugs((await searchPublicProjects(q, null))!.projects)).toEqual([p.slug]);
    for (const q of ["%", "_", ".*", "a*b", "' OR 1=1 --"]) expect(slugs((await searchPublicProjects(q, null))!.projects)).toEqual(q === "%" ? [p.slug] : []);
  });

  it("lists the 50 newest matches and says when there were more", async () => {
    const owner = await makeParticipant();
    const made: MadeProject[] = [];
    for (let i = 0; i < SEARCH_RESULTS_MAX + 2; i++) made.push(await makeLiteProject(owner.id, { name: `Clock ${i}`, approvedAt: at(i) }));

    const found = (await searchPublicProjects("clock", null))!;
    expect(found.more).toBe(true);
    expect(slugs(found.projects)).toEqual(slugs(made).reverse().slice(0, SEARCH_RESULTS_MAX));
    expect((await searchPublicProjects("clock 1", null))!.more).toBe(false);
  });
});

describe("journals on a public page", () => {
  it("gives each approved ship's entries as the markdown that was typed, with their kind, newest first", async () => {
    const owner = await makeParticipant();
    const project = await makeLiteProject(owner.id, { ships: 1 });
    const [ship] = await db().select().from(liteShips).where(eq(liteShips.projectId, project.id));
    const hostile = "## what i did\n\n- called a shop <script>alert(1)</script>\n- ![x](https://tracker.example/p.png)";
    await makeEntry(project, "2026-10-30", { kind: "technical", journal: "rewired the oscillator", shipId: ship.id });
    await makeEntry(project, "2026-10-31", { kind: "business", journal: hostile, seconds: 2400, shipId: ship.id });
    const page = (await publicProject(project.slug))!;
    // Stored and handed over exactly as written: formatting, and refusing what it mustn't show, is the page's job.
    expect(page.ships[0].journal).toEqual([
      { day: "2026-10-31", kind: "business", text: hostile },
      { day: "2026-10-30", kind: "technical", text: "rewired the oscillator" },
    ]);
    expect(JSON.stringify(page)).not.toContain("lapse.hackclub.com");
  });

  it("leaves out struck entries and entries no approved ship covers", async () => {
    const owner = await makeParticipant();
    const project = await makeLiteProject(owner.id, { ships: 1 });
    const [ship] = await db().select().from(liteShips).where(eq(liteShips.projectId, project.id));
    await makeEntry(project, "2026-10-30", { journal: "struck by the reviewer", shipId: ship.id, struck: true });
    await makeEntry(project, "2026-10-31", { journal: "written after the ship, not covered yet" });
    expect((await publicProject(project.slug))!.ships[0].journal).toEqual([]);
  });
});
