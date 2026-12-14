import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb } from "@/db";
import { resetDb } from "../../../test/db";
import { makeUser } from "../../../test/factories";

const { countSignups } = await import("./signups");

beforeEach(resetDb);
afterAll(closeDb);

describe("signup count", () => {
  it("is zero with nobody signed up", async () => {
    expect(await countSignups()).toBe(0);
  });

  it("counts each account once", async () => {
    await makeUser();
    await makeUser();
    await makeUser();
    expect(await countSignups()).toBe(3);
  });
});
