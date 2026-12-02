import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, db } from "@/db";
import {
  applications,
  CREDITED_SECONDS,
  programExits,
  programMilestones,
  shipContributions,
  shipReviews,
  ships,
  slackCampaigns,
  slackDms,
  teamMembers,
  teams,
  users,
} from "@/db/schema";
import { resetDb } from "../../test/db";

async function makeUser() {
  const id = randomUUID();
  await db().insert(users).values({ id, hcIdHash: `h-${id}`, piiEnc: "x" });
  return id;
}

const projectApp = (userId: string) => ({
  id: randomUUID(),
  userId,
  kind: "project" as const,
  contentEnc: "x",
  hackatimeSecondsSnapshot: 9000,
  creditedSeconds: CREDITED_SECONDS,
});

/** drizzle wraps driver errors; the Postgres constraint name lives on `cause`. */
async function constraintOf(p: Promise<unknown>): Promise<string | undefined> {
  try {
    await p;
  } catch (e) {
    const err = e as { cause?: { constraint?: string }; constraint?: string };
    return err.cause?.constraint ?? err.constraint;
  }
  return undefined;
}

beforeEach(resetDb);
afterAll(closeDb);

describe("database constraints", () => {
  it("refuses a second live application for the same user", async () => {
    const u = await makeUser();
    await db().insert(applications).values(projectApp(u));
    expect(await constraintOf(db().insert(applications).values(projectApp(u)))).toBe(
      "applications_one_live_per_user",
    );
  });

  it("allows a new live application once the old one is superseded", async () => {
    const u = await makeUser();
    const admin = await makeUser();
    const old = projectApp(u);
    await db().insert(applications).values(old);
    await db()
      .update(applications)
      .set({ status: "rejected_malformed", noteEnc: "n", decidedAt: new Date(), decidedByUserId: admin })
      .where(eq(applications.id, old.id));
    const next = projectApp(u);
    await db().transaction(async (tx) => {
      await tx.update(applications).set({ supersededById: old.id }).where(eq(applications.id, old.id));
      await tx.insert(applications).values(next);
      await tx.update(applications).set({ supersededById: next.id }).where(eq(applications.id, old.id));
    });
    const rows = await db().select().from(applications).where(eq(applications.userId, u));
    expect(rows).toHaveLength(2);
  });

  it("refuses a rejection without a note", async () => {
    const u = await makeUser();
    const admin = await makeUser();
    const a = projectApp(u);
    await db().insert(applications).values(a);
    for (const status of ["rejected_cut", "rejected_malformed"] as const) {
      expect(
        await constraintOf(
          db()
            .update(applications)
            .set({ status, decidedAt: new Date(), decidedByUserId: admin })
            .where(eq(applications.id, a.id)),
        ),
      ).toBe("applications_rejection_needs_note");
    }
  });

  it("refuses project applications under 2 hours and aid applications with hours", async () => {
    const u = await makeUser();
    expect(
      await constraintOf(db().insert(applications).values({ ...projectApp(u), hackatimeSecondsSnapshot: 7199 })),
    ).toBe("applications_hours_match_kind");
    expect(
      await constraintOf(db().insert(applications).values({ ...projectApp(u), kind: "aid" })),
    ).toBe("applications_hours_match_kind");
  });

  it("accepts a fee that is a multiple of 2 hours and covered by the snapshot", async () => {
    // 2h (the old flat fee) and 8h (a team of 4) both pass.
    await db().insert(applications).values(projectApp(await makeUser()));
    await db()
      .insert(applications)
      .values({ ...projectApp(await makeUser()), hackatimeSecondsSnapshot: 8 * 3600, creditedSeconds: 8 * 3600 });
  });

  it("refuses a fee that isn't a multiple of 2 hours or exceeds the snapshot", async () => {
    expect(
      await constraintOf(db().insert(applications).values({ ...projectApp(await makeUser()), creditedSeconds: 3 * 3600 })),
    ).toBe("applications_hours_match_kind");
    expect(
      await constraintOf(
        db()
          .insert(applications)
          .values({ ...projectApp(await makeUser()), hackatimeSecondsSnapshot: 5 * 3600, creditedSeconds: 6 * 3600 }),
      ),
    ).toBe("applications_hours_match_kind");
  });

  it("allows a person to be active on only one team", async () => {
    const founderA = await makeUser();
    const founderB = await makeUser();
    const partner = await makeUser();
    const team = (founder: string) => ({ id: randomUUID(), founderUserId: founder, inviteTokenHash: randomUUID(), inviteTokenEnc: "x" });
    const [a, b] = [team(founderA), team(founderB)];
    await db().insert(teams).values([a, b]);
    await db().insert(teamMembers).values({ teamId: a.id, userId: partner, role: "partner" });
    expect(
      await constraintOf(db().insert(teamMembers).values({ teamId: b.id, userId: partner, role: "partner" })),
    ).toBe("team_members_one_active_team");
    // Once released, the same person can join another team.
    await db().update(teamMembers).set({ releasedAt: new Date() }).where(eq(teamMembers.userId, partner));
    await db().insert(teamMembers).values({ teamId: b.id, userId: partner, role: "partner" });
  });

  describe("program CRM", () => {
    async function approvedApp() {
      const u = await makeUser();
      const app = { ...projectApp(u), status: "approved" as const, decidedAt: new Date(), decidedByUserId: u };
      await db().insert(applications).values(app);
      return { appId: app.id, userId: u };
    }
    const milestone = (appId: string, userId: string, extra: Partial<typeof programMilestones.$inferInsert> = {}) => ({
      id: randomUUID(),
      applicationId: appId,
      contentEnc: "x",
      createdByUserId: userId,
      ...extra,
    });

    it("refuses a paid milestone with no amount", async () => {
      const { appId, userId } = await approvedApp();
      const at = new Date();
      expect(
        await constraintOf(
          db()
            .insert(programMilestones)
            .values(milestone(appId, userId, { state: "paid", hitAt: at, hitByUserId: userId, paidAt: at, paidByUserId: userId, paidAmountCents: 0 })),
        ),
      ).toBe("program_milestones_paid_needs_amount");
    });

    it("refuses a hit milestone without who and when", async () => {
      const { appId, userId } = await approvedApp();
      expect(await constraintOf(db().insert(programMilestones).values(milestone(appId, userId, { state: "hit" })))).toBe(
        "program_milestones_hit_recorded",
      );
    });

    it("refuses a negative amount", async () => {
      const { appId, userId } = await approvedApp();
      expect(await constraintOf(db().insert(programMilestones).values(milestone(appId, userId, { amountCents: -1 })))).toBe(
        "program_milestones_amount_nonneg",
      );
    });

    it("allows only one exit per application", async () => {
      const { appId, userId } = await approvedApp();
      const exit = { applicationId: appId, founderUserId: userId, reasonEnc: "x", acknowledgedAt: new Date() };
      await db().insert(programExits).values(exit);
      expect(await constraintOf(db().insert(programExits).values(exit))).toBe("program_exits_pkey");
    });
  });

  describe("slack outreach", () => {
    it("keeps at most one queued review update per person", async () => {
      const u = await makeUser();
      await db().insert(slackDms).values({ userId: u, kind: "review_update" });
      expect(await constraintOf(db().insert(slackDms).values({ userId: u, kind: "review_update" }))).toBe(
        "slack_dms_one_queued_review",
      );
      await db().update(slackDms).set({ state: "sent" });
      await db().insert(slackDms).values({ userId: u, kind: "review_update" });
    });

    it("sends one welcome per person", async () => {
      const u = await makeUser();
      await db().insert(slackDms).values({ userId: u, kind: "welcome", state: "sent" });
      expect(await constraintOf(db().insert(slackDms).values({ userId: u, kind: "welcome" }))).toBe("slack_dms_one_welcome");
    });

    it("sends one DM per person per campaign, and campaign rows need a campaign", async () => {
      const u = await makeUser();
      const campaign = { id: randomUUID(), segment: "signed_in_not_started" as const, template: "hi", createdByUserId: u };
      await db().insert(slackCampaigns).values(campaign);
      await db().insert(slackDms).values({ userId: u, kind: "campaign", campaignId: campaign.id });
      expect(
        await constraintOf(db().insert(slackDms).values({ userId: u, kind: "campaign", campaignId: campaign.id })),
      ).toBe("slack_dms_one_per_campaign");
      expect(await constraintOf(db().insert(slackDms).values({ userId: u, kind: "campaign" }))).toBe(
        "slack_dms_campaign_kind",
      );
    });
  });

  describe("ships are permanent", () => {
    async function acceptedApp() {
      const founder = await makeUser();
      const decider = await makeUser();
      const app = { ...projectApp(founder), status: "approved" as const, decidedAt: new Date(), decidedByUserId: decider };
      await db().insert(applications).values(app);
      return { appId: app.id, founder, decider };
    }
    const now = () => new Date();
    async function ship(appId: string, status: "draft" | "submitted" | "approved" | "rejected" | "needs_changes", number: number | null, by: string) {
      const id = randomUUID();
      const reviewed = status === "approved" || status === "rejected" || status === "needs_changes";
      await db().insert(ships).values({
        id,
        applicationId: appId,
        number,
        status,
        contentEnc: "c",
        savedAt: now(),
        submittedAt: status === "draft" ? null : now(),
        reviewedAt: reviewed ? now() : null,
        reviewedByUserId: reviewed ? by : null,
        messageEnc: status === "rejected" || status === "needs_changes" ? "m" : null,
        justificationEnc: status === "approved" ? "j" : null,
      });
      return id;
    }
    /** The trigger's message, from the wrapped driver error. */
    async function refusal(p: Promise<unknown>): Promise<string> {
      try {
        await p;
        return "";
      } catch (e) {
        return String((e as { cause?: { message?: string } }).cause?.message ?? (e as Error).message);
      }
    }

    it("refuses deleting a submitted ship, its hours or its reviews, but deletes a draft", async () => {
      const { appId, founder, decider } = await acceptedApp();
      const submitted = await ship(appId, "submitted", 1, decider);
      await db().insert(shipReviews).values({ id: randomUUID(), shipId: submitted, decision: "needs_changes", messageEnc: "m", decidedByUserId: decider });
      expect(await refusal(db().delete(ships).where(eq(ships.id, submitted)))).toMatch(/can't be deleted/);
      expect(await refusal(db().delete(shipReviews).where(eq(shipReviews.shipId, submitted)))).toMatch(/permanent/);

      const draft = await ship(appId, "draft", null, decider);
      await db().insert(shipContributions).values({
        shipId: draft, userId: founder, projectEnc: "p", hackatimeIdEnc: "h", loggedSeconds: 10, claimedSeconds: 0, putInSeconds: 10, readAt: now(),
      });
      await db().delete(shipContributions).where(eq(shipContributions.shipId, draft));
      await db().delete(ships).where(eq(ships.id, draft));
      expect(await db().select().from(ships).where(eq(ships.id, draft))).toHaveLength(0);
    });

    it("refuses changing an approved or rejected ship, or hours on a submitted one", async () => {
      const { appId, founder, decider } = await acceptedApp();
      const draft = await ship(appId, "draft", null, decider);
      await db().insert(shipContributions).values({
        shipId: draft, userId: founder, projectEnc: "p", hackatimeIdEnc: "h", loggedSeconds: 50, claimedSeconds: 0, putInSeconds: 20, readAt: now(),
      });
      await db().update(ships).set({ status: "submitted", number: 1, submittedAt: now() }).where(eq(ships.id, draft));
      expect(await refusal(db().update(shipContributions).set({ putInSeconds: 30 }).where(eq(shipContributions.shipId, draft)))).toMatch(/can't change/);
      expect(await refusal(db().update(ships).set({ contentEnc: "changed" }).where(eq(ships.id, draft)))).toMatch(/under review/);

      await db().update(ships).set({ status: "approved", reviewedAt: now(), reviewedByUserId: decider, justificationEnc: "j" }).where(eq(ships.id, draft));
      expect(await refusal(db().update(ships).set({ contentEnc: "changed" }).where(eq(ships.id, draft)))).toMatch(/can't change/);
      expect(await refusal(db().update(ships).set({ status: "rejected", messageEnc: "m" }).where(eq(ships.id, draft)))).toMatch(/can't change/);
      // The Airtable columns and the outreach seen marker may still change.
      await db().update(shipContributions).set({ airtableRecordId: "rec1", airtableSyncedAt: now() }).where(eq(shipContributions.shipId, draft));
      await db().update(ships).set({ messageSeenAt: now() }).where(eq(ships.id, draft));
      expect(await refusal(db().insert(shipContributions).values({
        shipId: draft, userId: decider, projectEnc: "p", hackatimeIdEnc: "h", loggedSeconds: 1, claimedSeconds: 0, readAt: now(),
      }))).toMatch(/only be added/);
    });

    it("allows one draft and one ship in review per application", async () => {
      const { appId, decider } = await acceptedApp();
      await ship(appId, "draft", null, decider);
      expect(await constraintOf(ship(appId, "draft", null, decider))).toBe("ships_one_draft");
      await ship(appId, "submitted", 1, decider);
      expect(await constraintOf(ship(appId, "needs_changes", 2, decider))).toBe("ships_one_in_review");
      await ship(appId, "rejected", 3, decider);
      expect(await constraintOf(ship(appId, "approved", 3, decider))).toBe("ships_number_per_application");
    });

    it("refuses putting in more than is available", async () => {
      const { appId, founder, decider } = await acceptedApp();
      const draft = await ship(appId, "draft", null, decider);
      expect(
        await constraintOf(
          db().insert(shipContributions).values({
            shipId: draft, userId: founder, projectEnc: "p", hackatimeIdEnc: "h", loggedSeconds: 50, claimedSeconds: 20, putInSeconds: 31, readAt: now(),
          }),
        ),
      ).toBe("ship_contributions_hours");
    });
  });
});
