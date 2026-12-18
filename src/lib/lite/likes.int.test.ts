import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, db } from "@/db";
import { liteParticipants, liteProjectLikes, liteProjects, users } from "@/db/schema";
import { resetDb } from "../../../test/db";
import { makeUser } from "../../../test/factories";
import { makeLiteProject, makeParticipant } from "../../../test/lite-factories";
import { likeProject, likesFor, unlikeProject } from "./likes";

// See openspec/changes/lite-facebook/specs/lite-project-likes/spec.md.

beforeEach(resetDb);
afterAll(closeDb);

const rows = () => db().select().from(liteProjectLikes);
const count = async (projectId: string, viewer: string | null = null) => (await likesFor([projectId], viewer))(projectId);

describe("liking a public project", () => {
  it("adds one like, shown to the liker as theirs and to others as a count", async () => {
    const owner = await makeParticipant();
    const fan = await makeParticipant();
    const other = await makeParticipant();
    const p = await makeLiteProject(owner.id);

    expect(await likeProject(fan.id, p.slug)).toBe(true);
    expect(await count(p.id, fan.id)).toEqual({ count: 1, mine: true });
    expect(await count(p.id, other.id)).toEqual({ count: 1, mine: false });
    expect(await count(p.id)).toEqual({ count: 1, mine: false });
  });

  it("counts a like once however many times it is sent, even at the same moment", async () => {
    const owner = await makeParticipant();
    const fan = await makeParticipant();
    const p = await makeLiteProject(owner.id);

    expect(await Promise.all([likeProject(fan.id, p.slug), likeProject(fan.id, p.slug), likeProject(fan.id, p.slug)])).toEqual([true, true, true]);
    expect(await likeProject(fan.id, p.slug)).toBe(true);
    expect(await count(p.id, fan.id)).toEqual({ count: 1, mine: true });
  });

  it("counts each participant's like", async () => {
    const owner = await makeParticipant();
    const fans = [await makeParticipant(), await makeParticipant(), await makeParticipant()];
    const p = await makeLiteProject(owner.id);
    const quiet = await makeLiteProject(owner.id);
    for (const f of fans) await likeProject(f.id, p.slug);

    const likes = await likesFor([p.id, quiet.id], fans[0].id);
    expect(likes(p.id)).toEqual({ count: 3, mine: true });
    expect(likes(quiet.id)).toEqual({ count: 0, mine: false });
    expect((await likesFor([], fans[0].id))(p.id)).toEqual({ count: 0, mine: false });
  });
});

describe("taking a like back", () => {
  it("removes it, and doing so twice changes nothing more", async () => {
    const owner = await makeParticipant();
    const fan = await makeParticipant();
    const other = await makeParticipant();
    const p = await makeLiteProject(owner.id);
    await likeProject(fan.id, p.slug);
    await likeProject(other.id, p.slug);

    expect(await unlikeProject(fan.id, p.slug)).toBe(true);
    expect(await unlikeProject(fan.id, p.slug)).toBe(true);
    expect(await count(p.id, fan.id)).toEqual({ count: 1, mine: false });
    // And it can be given again.
    expect(await likeProject(fan.id, p.slug)).toBe(true);
    expect(await count(p.id, fan.id)).toEqual({ count: 2, mine: true });
  });
});

describe("what is refused", () => {
  it("someone who hasn't joined", async () => {
    const owner = await makeParticipant();
    const outsider = await makeUser();
    const p = await makeLiteProject(owner.id);

    expect(await likeProject(outsider.id, p.slug)).toBe(false);
    expect(await rows()).toEqual([]);
    // The table itself refuses them too, whatever the code above it does.
    await expect(db().insert(liteProjectLikes).values({ projectId: p.id, userId: outsider.id })).rejects.toThrow();
  });

  it("the owner's own project", async () => {
    const owner = await makeParticipant();
    const p = await makeLiteProject(owner.id);

    expect(await likeProject(owner.id, p.slug)).toBe(false);
    expect(await rows()).toEqual([]);
  });

  it("a hidden project, a project with nothing approved and a project that doesn't exist, all in the same way", async () => {
    const owner = await makeParticipant();
    const fan = await makeParticipant();
    const hidden = await makeLiteProject(owner.id, { hidden: true });
    const unapproved = await makeLiteProject(owner.id, { ships: 0 });
    const inReview = await makeLiteProject(owner.id, { shipStatus: "submitted" });
    const rejected = await makeLiteProject(owner.id, { shipStatus: "rejected" });

    for (const slug of [hidden.slug, unapproved.slug, inReview.slug, rejected.slug, "no-such-project", "NOT A SLUG", ""]) {
      expect(await likeProject(fan.id, slug)).toBe(false);
      expect(await unlikeProject(fan.id, slug)).toBe(false);
    }
    expect(await likeProject("not-a-user", hidden.slug)).toBe(false);
    expect(await rows()).toEqual([]);
  });
});

describe("what happens to likes later", () => {
  it("they are kept while a project is hidden and are there when it is shown again", async () => {
    const owner = await makeParticipant();
    const fan = await makeParticipant();
    const p = await makeLiteProject(owner.id);
    await likeProject(fan.id, p.slug);

    await db().update(liteProjects).set({ hiddenAt: new Date() }).where(eq(liteProjects.id, p.id));
    expect(await rows()).toHaveLength(1);
    expect(await likeProject((await makeParticipant()).id, p.slug)).toBe(false);

    await db().update(liteProjects).set({ hiddenAt: null }).where(eq(liteProjects.id, p.id));
    expect(await count(p.id, fan.id)).toEqual({ count: 1, mine: true });
  });

  it("they go with the participant who gave them, and with the project", async () => {
    const owner = await makeParticipant();
    const leaver = await makeParticipant();
    const deleted = await makeParticipant();
    const stays = await makeParticipant();
    const p = await makeLiteProject(owner.id);
    const gone = await makeLiteProject(owner.id);
    for (const f of [leaver, deleted, stays]) await likeProject(f.id, p.slug);
    await likeProject(stays.id, gone.slug);

    await db().delete(liteParticipants).where(eq(liteParticipants.userId, leaver.id));
    expect((await count(p.id)).count).toBe(2);
    await db().delete(users).where(eq(users.id, deleted.id));
    expect((await count(p.id)).count).toBe(1);
    await db().delete(liteProjects).where(eq(liteProjects.id, gone.id));
    expect(await rows()).toEqual([{ projectId: p.id, userId: stays.id, createdAt: expect.any(Date) }]);
  });
});
