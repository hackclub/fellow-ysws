import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { applicationMembers, applications, users } from "@/db/schema";
import { encrypt, hcIdHash } from "@/lib/crypto";
import { createSession, loadUser, piiBinding } from "@/lib/auth/session";
import type { ApplicationInput, ApplicationStatus } from "@/lib/applications/shared";
import { noteBinding } from "@/lib/applications/service";

export const testAddress = { line1: "15 Falls Rd", line2: null, city: "Shelburne", state: "VT", postalCode: "05482", country: "US" };

export async function makeUser(
  hcId = `ident!${randomUUID().slice(0, 8)}`,
  opts: { address?: typeof testAddress | null; slackId?: string | null } = {},
) {
  const id = randomUUID();
  const pii = { hcId, name: `Name ${hcId}`, email: `${hcId}@x.dev`, slackId: opts.slackId ?? null, address: opts.address === undefined ? testAddress : opts.address };
  await db().insert(users).values({ id, hcIdHash: hcIdHash(hcId), piiEnc: encrypt(pii, piiBinding(id)) });
  return { id, hcId };
}

/** Creates the allowlisted admin (test/setup-env.ts) and signs them in on the test cookie jar. */
export async function signInAsAdmin(opts: { slackId?: string | null } = {}) {
  const { id } = await makeUser("ident!admin1", { slackId: opts.slackId });
  await createSession(id);
  return (await loadUser(id))!;
}

export const projectInput: ApplicationInput = {
  kind: "project",
  hackatimeProject: "big-project",
  codeUrl: "https://github.com/orpheus/big-project",
  playableUrl: "https://big-project.example.com",
  description: "PLAINTEXT-DESCRIPTION",
  videoUrl: "https://youtu.be/dQw4w9WgXcQ",
  heardFrom: "slack",
  ackScreenshot: true,
};

export const aidInput: ApplicationInput = {
  kind: "aid",
  videoUrl: "https://youtu.be/dQw4w9WgXcQ",
  aidReason: "PLAINTEXT-AID-REASON",
  heardFrom: "a friend",
  ackNewToHackClub: true,
  ackOnceOnly: true,
  ackVideoContents: true,
};

/** Directly records a decision (the admin service is tested separately). */
export async function forceDecision(appId: string, status: Exclude<ApplicationStatus, "submitted">, adminId: string) {
  await db()
    .update(applications)
    .set({
      status,
      decidedAt: new Date(),
      decidedByUserId: adminId,
      noteEnc: status === "approved" ? null : encrypt("PLAINTEXT-NOTE", noteBinding(appId)),
    })
    .where(eq(applications.id, appId));
}

/**
 * An accepted team, inserted directly (the review flow is tested elsewhere): an approved project
 * application with the founder and partners frozen on it. Slack ids are optional per person.
 */
export async function makeProgram(
  opts: { partners?: number; slackIds?: (string | null)[]; status?: ApplicationStatus; kind?: "project" | "aid" } = {},
) {
  const { partners = 0, slackIds = [], status = "approved", kind = "project" } = opts;
  const people = [];
  for (let i = 0; i <= partners; i++) people.push(await makeUser(undefined, { slackId: slackIds[i] ?? null }));
  const decider = await makeUser();
  const id = randomUUID();
  await db()
    .insert(applications)
    .values({
      id,
      userId: people[0].id,
      kind,
      aidBasis: kind === "aid" ? "self_reported" : null,
      status,
      contentEnc: "x",
      hackatimeSecondsSnapshot: kind === "project" ? 7200 * (partners + 1) : null,
      creditedSeconds: kind === "project" ? 7200 * (partners + 1) : null,
      noteEnc: status.startsWith("rejected") ? "x" : null,
      decidedAt: status === "submitted" ? null : new Date(),
      decidedByUserId: status === "submitted" ? null : decider.id,
    });
  await db()
    .insert(applicationMembers)
    .values(people.map((p, i) => ({ applicationId: id, userId: p.id, role: i === 0 ? ("founder" as const) : ("partner" as const) })));
  return { applicationId: id, founder: people[0], partners: people.slice(1) };
}
