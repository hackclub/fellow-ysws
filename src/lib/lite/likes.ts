import "server-only";
import { inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { liteParticipants, liteProjectLikes, liteProjects, liteShips } from "@/db/schema";

// Likes on public projects. See openspec/changes/lite-facebook/design.md decision 8.
// Every rule is part of the one statement that writes, so there is no gap between checking and
// writing: the liker has joined Lite, the project is public right now (not hidden, with an approved
// ship), and it isn't their own. Who liked a project is never read back out, only how many did.

const SLUG = /^[a-z0-9-]{1,60}$/;
const UUID = /^[0-9a-f-]{36}$/i;

/** The public project with this slug that this person may like: nothing when it is hidden, unapproved, their own, or they haven't joined. */
const likeable = (userId: string, slug: string) => sql`
  SELECT p.id FROM ${liteProjects} p
  JOIN ${liteParticipants} lp ON lp.user_id = ${userId}
  WHERE p.slug = ${slug} AND p.hidden_at IS NULL AND p.user_id <> ${userId}
    AND EXISTS (SELECT 1 FROM ${liteShips} s WHERE s.project_id = p.id AND s.status = 'approved' AND s.decided_at IS NOT NULL)`;

/**
 * Likes a public project. False when there is nothing to like: the answer is the same for a project
 * that is hidden, has nothing approved, is the liker's own or doesn't exist, and for someone who
 * hasn't joined. Liking twice leaves one like.
 */
export async function likeProject(userId: string, slug: string): Promise<boolean> {
  if (!UUID.test(userId) || !SLUG.test(slug)) return false;
  const r = await db().execute(sql`
    WITH target AS (${likeable(userId, slug)}),
    done AS (INSERT INTO ${liteProjectLikes} (project_id, user_id) SELECT id, ${userId}::uuid FROM target ON CONFLICT DO NOTHING)
    SELECT id FROM target`);
  return r.rows.length > 0;
}

/** Takes a like back. False under the same conditions as `likeProject`. Unliking twice changes nothing. */
export async function unlikeProject(userId: string, slug: string): Promise<boolean> {
  if (!UUID.test(userId) || !SLUG.test(slug)) return false;
  const r = await db().execute(sql`
    WITH target AS (${likeable(userId, slug)}),
    done AS (DELETE FROM ${liteProjectLikes} WHERE user_id = ${userId}::uuid AND project_id IN (SELECT id FROM target))
    SELECT id FROM target`);
  return r.rows.length > 0;
}

export type Likes = { count: number; mine: boolean };
const NONE: Likes = { count: 0, mine: false };

/** How many likes each of these projects has, and whether the viewer's is among them. The likers themselves are never selected. */
export async function likesFor(projectIds: string[], viewerId: string | null): Promise<(projectId: string) => Likes> {
  if (!projectIds.length) return () => NONE;
  const rows = await db()
    .select({
      projectId: liteProjectLikes.projectId,
      count: sql<number>`count(*)::int`,
      mine: viewerId ? sql<boolean>`bool_or(${liteProjectLikes.userId} = ${viewerId}::uuid)` : sql<boolean>`false`,
    })
    .from(liteProjectLikes)
    .where(inArray(liteProjectLikes.projectId, projectIds))
    .groupBy(liteProjectLikes.projectId);
  const byId = new Map(rows.map((r) => [r.projectId, { count: r.count, mine: r.mine }]));
  return (id) => byId.get(id) ?? NONE;
}
