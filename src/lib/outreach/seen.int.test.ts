import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, db } from "@/db";
import { applications, ships } from "@/db/schema";
import { resetDb } from "../../../test/db";
import { makeProgram, makeUser } from "../../../test/factories";
import { markDecisionSeen, markShipMessageSeen } from "./seen";

beforeEach(resetDb);
afterAll(closeDb);

const seenAt = async (id: string) =>
  (await db().select({ s: applications.decisionSeenAt }).from(applications).where(eq(applications.id, id)))[0].s;

async function reviewedShip(applicationId: string, reviewerId: string, status: "needs_changes" | "rejected", number: number) {
  const id = randomUUID();
  const now = new Date();
  await db().insert(ships).values({
    id,
    applicationId,
    number,
    status,
    contentEnc: "x",
    savedAt: now,
    submittedAt: now,
    reviewedAt: now,
    reviewedByUserId: reviewerId,
    messageEnc: "x",
  });
  return id;
}

describe("seen markers", () => {
  it("marks a decision seen when any member opens it, once", async () => {
    const p = await makeProgram({ partners: 1, status: "rejected_malformed" });
    await markDecisionSeen(p.partners[0].id, p.applicationId);
    const first = await seenAt(p.applicationId);
    expect(first).toBeInstanceOf(Date);
    await markDecisionSeen(p.founder.id, p.applicationId);
    expect(await seenAt(p.applicationId)).toEqual(first);
  });

  it("ignores people who aren't on the application, such as an admin", async () => {
    const p = await makeProgram({ status: "rejected_malformed" });
    const outsider = await makeUser();
    await markDecisionSeen(outsider.id, p.applicationId);
    expect(await seenAt(p.applicationId)).toBeNull();
  });

  it("doesn't mark an undecided application", async () => {
    const p = await makeProgram({ status: "submitted" });
    await markDecisionSeen(p.founder.id, p.applicationId);
    expect(await seenAt(p.applicationId)).toBeNull();
  });

  it("marks a ship's note or rejection seen only for the founder", async () => {
    const p = await makeProgram({ partners: 1 });
    const reviewer = await makeUser();
    const changes = await reviewedShip(p.applicationId, reviewer.id, "needs_changes", 2);
    const rejected = await reviewedShip(p.applicationId, reviewer.id, "rejected", 1);
    const seenOf = async (id: string) => (await db().select().from(ships).where(eq(ships.id, id)))[0].messageSeenAt;
    await markShipMessageSeen(p.partners[0].id, p.applicationId);
    await markShipMessageSeen(reviewer.id, p.applicationId);
    expect(await seenOf(changes)).toBeNull();
    await markShipMessageSeen(p.founder.id, p.applicationId);
    expect(await seenOf(changes)).toBeInstanceOf(Date);
    expect(await seenOf(rejected)).toBeInstanceOf(Date);
  });
});
