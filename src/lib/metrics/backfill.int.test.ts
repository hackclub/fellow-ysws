import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, expect, it } from "vitest";
import { closeDb, db } from "@/db";
import { liteDays, liteShipReviews, liteShips, shipContributions, shipReviews, ships, shipSubmissions } from "@/db/schema";
import { resetDb } from "../../../test/db";
import { makeProgram, makeUser } from "../../../test/factories";
import { makeLiteProject, makeParticipant } from "../../../test/lite-factories";

// Runs the two INSERTs at the end of the migration again, over rows as they were before it.
const backfill = readFileSync("drizzle/0024_daily_metrics.sql", "utf8")
  .split("--> statement-breakpoint")
  .filter((s) => s.includes("INSERT INTO"));

beforeEach(resetDb);
afterAll(closeDb);

const MON = new Date("2026-12-07T10:00:00Z");
const WED = new Date("2026-12-09T10:00:00Z");
const THU = new Date("2026-12-10T10:00:00Z");

it("gives every submitted ship one submission and marks the ones whose first date is lost", async () => {
  expect(backfill).toHaveLength(2);
  const admin = await makeUser();

  const fundShip = async (submittedAt: Date | null, resubmitted = false) => {
    const { applicationId, founder } = await makeProgram();
    const id = randomUUID();
    await db().insert(ships).values({ id, applicationId, contentEnc: "x", savedAt: MON, status: "draft" });
    await db().insert(shipContributions).values({ shipId: id, userId: founder.id, projectEnc: "x", hackatimeIdEnc: "x", loggedSeconds: 40_000, claimedSeconds: 0, putInSeconds: 36_000, readAt: MON });
    if (submittedAt) await db().update(ships).set({ status: "submitted", number: 1, submittedAt }).where(eq(ships.id, id));
    if (resubmitted) await db().insert(shipReviews).values({ id: randomUUID(), shipId: id, decision: "needs_changes", messageEnc: "x", decidedByUserId: admin.id, decidedAt: WED });
    return id;
  };
  const once = await fundShip(MON);
  const twice = await fundShip(THU, true);
  await fundShip(null);

  const u = await makeParticipant();
  const project = await makeLiteProject(u.id, { ships: 0 });
  const liteShip = async (number: number | null, status: "draft" | "submitted" | "rejected" | "approved", submittedAt: Date | null, claimed: number | null = null) => {
    const id = randomUUID();
    await db().insert(liteShips).values({ id, projectId: project.id, number, status, contentEnc: "x", submittedAt, claimedTechnicalSeconds: claimed });
    return id;
  };
  const approved = await liteShip(1, "approved", MON);
  await db().insert(liteDays).values([
    { projectId: project.id, day: "2026-12-05", hackatimeSeconds: 3600, shipId: approved },
    { projectId: project.id, day: "2026-12-06", hackatimeSeconds: 1800, shipId: approved },
  ]);
  const released = await liteShip(2, "rejected", WED, 5000);
  const resent = await liteShip(3, "submitted", THU);
  await db().insert(liteDays).values({ projectId: project.id, day: "2026-12-08", hackatimeSeconds: 7200, shipId: resent });
  await db().insert(liteShipReviews).values({ id: randomUUID(), shipId: resent, decision: "needs_changes", source: "ari", decidedAt: WED });
  await liteShip(null, "draft", null);

  for (const statement of backfill) await db().execute(sql.raw(statement));

  const rows = await db().select().from(shipSubmissions);
  const of = (id: string) => rows.filter((r) => r.fundShipId === id || r.liteShipId === id).map((r) => [r.seconds, r.submittedAt.toISOString(), r.estimated]);
  expect(rows).toHaveLength(5);
  expect(of(once)).toEqual([[36_000, MON.toISOString(), false]]);
  expect(of(twice)).toEqual([[36_000, THU.toISOString(), true]]);
  expect(of(approved)).toEqual([[5400, MON.toISOString(), false]]);
  expect(of(released)).toEqual([[5000, WED.toISOString(), true]]);
  expect(of(resent)).toEqual([[7200, THU.toISOString(), true]]);
});
