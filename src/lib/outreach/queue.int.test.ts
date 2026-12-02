import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, db } from "@/db";
import { slackDms } from "@/db/schema";
import { hcIdHash } from "@/lib/crypto";
import { resetDb } from "../../../test/db";
import { makeUser } from "../../../test/factories";
import { enqueue, isSuppressed, suppress, suppressionsOf, unsuppressDeleted } from "./queue";

beforeEach(resetDb);
afterAll(closeDb);

describe("outreach queue", () => {
  it("collapses queued review updates, but queues a new one after the last was sent", async () => {
    const { id } = await makeUser();
    await enqueue(db(), [{ userId: id, kind: "review_update" }]);
    await enqueue(db(), [{ userId: id, kind: "review_update" }]);
    expect(await db().select().from(slackDms)).toHaveLength(1);
    await db().update(slackDms).set({ state: "sent" }).where(eq(slackDms.userId, id));
    await enqueue(db(), [{ userId: id, kind: "review_update" }]);
    const rows = await db().select({ state: slackDms.state }).from(slackDms);
    expect(rows.map((r) => r.state).sort()).toEqual(["queued", "sent"]);
  });

  it("queues nothing when the surrounding transaction rolls back", async () => {
    const { id } = await makeUser();
    await db()
      .transaction(async (tx) => {
        await enqueue(tx, [{ userId: id, kind: "welcome" }]);
        throw new Error("rollback");
      })
      .catch(() => {});
    expect(await db().select().from(slackDms)).toHaveLength(0);
  });

  it("lifts a delete suppression but never a STOP", async () => {
    const { hcId } = await makeUser();
    const h = hcIdHash(hcId);
    await suppress(db(), h, "deleted");
    expect(await isSuppressed(db(), h)).toBe(true);
    await unsuppressDeleted(db(), h);
    expect(await isSuppressed(db(), h)).toBe(false);

    await suppress(db(), h, "stop");
    await suppress(db(), h, "deleted");
    await unsuppressDeleted(db(), h);
    expect([...(await suppressionsOf(db(), h))]).toEqual(["stop"]);
  });
});
