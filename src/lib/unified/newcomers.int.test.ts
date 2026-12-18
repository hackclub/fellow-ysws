import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { closeDb, db } from "@/db";
import { users } from "@/db/schema";
import { encrypt, hcIdHash } from "@/lib/crypto";
import { piiBinding } from "@/lib/auth/session";
import { resetDb } from "../../../test/db";
import { makeUser } from "../../../test/factories";
import { fake, installFakeProviders } from "../../../test/fake-providers";
import { disableUnified, enableUnified } from "../../../test/unified";
import { ensureNewcomerChecked, newcomerCheckOf, teamNewcomers } from "./newcomers";

beforeEach(async () => {
  await resetDb();
  fake.reset();
  installFakeProviders();
  enableUnified();
});
afterEach(disableUnified);
afterAll(closeDb);

// test/factories.ts gives every user the email `<hcId>@x.dev`.
const emailOf = (u: { hcId: string }) => `${u.hcId}@x.dev`.toLowerCase();

async function stored(id: string) {
  const [row] = await db().select({ newcomer: users.newcomer, at: users.newcomerCheckedAt }).from(users).where(eq(users.id, id));
  return row;
}

describe("ensureNewcomerChecked", () => {
  it("stores someone with no record as new, with the time", async () => {
    const u = await makeUser();
    const before = Date.now();
    await ensureNewcomerChecked(u.id);
    const row = await stored(u.id);
    expect(row.newcomer).toBe(true);
    expect(row.at!.getTime()).toBeGreaterThanOrEqual(before - 1000);
  });

  it("stores someone with a record as not new", async () => {
    const u = await makeUser();
    fake.unifiedEmails.add(emailOf(u));
    await ensureNewcomerChecked(u.id);
    expect((await stored(u.id)).newcomer).toBe(false);
  });

  it.each(["status", "down", "malformed"] as const)("stores nothing when the lookup fails (%s), then picks it up later", async (how) => {
    const u = await makeUser();
    if (how === "status") fake.unifiedFailStatus = 429;
    if (how === "down") fake.unifiedDown = true;
    if (how === "malformed") fake.unifiedMalformed = true;
    await ensureNewcomerChecked(u.id);
    expect(await stored(u.id)).toEqual({ newcomer: null, at: null });
    expect(await teamNewcomers(db(), [u.id])).toEqual([]);

    fake.unifiedFailStatus = null;
    fake.unifiedDown = false;
    fake.unifiedMalformed = false;
    await ensureNewcomerChecked(u.id);
    expect((await stored(u.id)).newcomer).toBe(true);
  });

  it("stores nothing and asks nothing for someone with no email", async () => {
    const id = randomUUID();
    const pii = { hcId: "ident!noemail", name: "No Email", email: null, slackId: null };
    await db().insert(users).values({ id, hcIdHash: hcIdHash(pii.hcId), piiEnc: encrypt(pii, piiBinding(id)) });
    await ensureNewcomerChecked(id);
    expect(await stored(id)).toEqual({ newcomer: null, at: null });
    expect(fake.unifiedCalls).toEqual([]);
  });

  it("never looks the same person up twice, even after they get a record", async () => {
    const u = await makeUser();
    await ensureNewcomerChecked(u.id);
    const first = await stored(u.id);
    fake.unifiedEmails.add(emailOf(u));
    await ensureNewcomerChecked(u.id);
    expect(fake.unifiedCalls).toHaveLength(1);
    expect(await stored(u.id)).toEqual(first);
  });

  it("keeps one result when two checks run at once", async () => {
    const u = await makeUser();
    await Promise.all([ensureNewcomerChecked(u.id), ensureNewcomerChecked(u.id)]);
    const first = await stored(u.id);
    expect(first.newcomer).toBe(true);
    await ensureNewcomerChecked(u.id);
    expect(await stored(u.id)).toEqual(first);
  });

  it("does nothing when the unified database isn't configured", async () => {
    disableUnified();
    const u = await makeUser();
    await ensureNewcomerChecked(u.id);
    expect(await stored(u.id)).toEqual({ newcomer: null, at: null });
    expect(fake.unifiedCalls).toEqual([]);
  });

  it("doesn't throw for a user that doesn't exist", async () => {
    await expect(ensureNewcomerChecked(randomUUID())).resolves.toBeUndefined();
  });
});

describe("newcomerCheckOf", () => {
  it("says new, known with the program shipped to, or unchecked", async () => {
    enableUnified({ UNIFIED_PROGRAM_FIELD: "Program" });
    const [fresh, known, quiet, unchecked] = [await makeUser(), await makeUser(), await makeUser(), await makeUser()];
    fake.unifiedEmails.add(emailOf(known));
    fake.unifiedPrograms.set(emailOf(known), "Summer of Making");
    fake.unifiedEmails.add(emailOf(quiet));
    for (const u of [fresh, known, quiet]) await ensureNewcomerChecked(u.id);
    expect(await newcomerCheckOf(db(), fresh.id)).toEqual({ result: "new", program: null });
    expect(await newcomerCheckOf(db(), known.id)).toEqual({ result: "known", program: "Summer of Making" });
    expect(await newcomerCheckOf(db(), quiet.id)).toEqual({ result: "known", program: null });
    expect(await newcomerCheckOf(db(), unchecked.id)).toEqual({ result: "unchecked", program: null });
    expect(await newcomerCheckOf(db(), randomUUID())).toEqual({ result: "unchecked", program: null });
  });
});

describe("teamNewcomers", () => {
  it("returns only the people stored as new", async () => {
    const [fresh, known, unknown] = [await makeUser(), await makeUser(), await makeUser()];
    fake.unifiedEmails.add(emailOf(known));
    await ensureNewcomerChecked(fresh.id);
    await ensureNewcomerChecked(known.id);
    expect(await teamNewcomers(db(), [fresh.id, known.id, unknown.id])).toEqual([fresh.id]);
    expect(await teamNewcomers(db(), [known.id, unknown.id])).toEqual([]);
    expect(await teamNewcomers(db(), [])).toEqual([]);
  });
});
