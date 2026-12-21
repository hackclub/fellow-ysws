import { sql } from "drizzle-orm";
import { SECONDS_PER_APPLICANT } from "../lib/hackatime-shared";
import {
  bigserial,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

// Columns ending in `_enc` hold AES-256-GCM ciphertext (see src/lib/crypto.ts).
// Everything else is operational metadata and stays in plaintext.

export const users = pgTable("users", {
  id: uuid("id").primaryKey(),
  hcIdHash: text("hc_id_hash").notNull().unique(),
  /** { hcId, name, email, slackId } */
  piiEnc: text("pii_enc").notNull(),
  hackatimeConnectedAt: timestamp("hackatime_connected_at", { withTimezone: true }),
  /** The user's Hackatime account id, from the latest Hackatime connection. */
  hackatimeIdEnc: text("hackatime_id_enc"),
  /**
   * New to Hack Club: no record for their email in the unified database when they were looked up
   * (src/lib/unified). NULL until a lookup succeeds, which counts as "not new". Set once, never refreshed.
   */
  newcomer: boolean("newcomer"),
  newcomerCheckedAt: timestamp("newcomer_checked_at", { withTimezone: true }),
  /** For someone who isn't new: the program their record names, when the lookup could read one. */
  newcomerProgram: text("newcomer_program"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  check("users_newcomer_checked", sql`(${t.newcomer} IS NULL) = (${t.newcomerCheckedAt} IS NULL)`),
]);

export const sessions = pgTable(
  "sessions",
  {
    idHash: text("id_hash").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const applicationKind = pgEnum("application_kind", ["project", "aid"]);
export const applicationStatus = pgEnum("application_status", [
  "submitted",
  /** Passed the first review; waiting on a second-round interview before the final decision. */
  "interview",
  "approved",
  "rejected_cut",
  "rejected_malformed",
  "rejected_fraud",
]);

/** Why an aid application pays no fee: someone on the team is new to Hack Club, or the founder asked. */
export const aidBasis = pgEnum("aid_basis", ["automatic", "self_reported"]);

/** One person's share of the fee. A project application credits a positive multiple of it. */
export const CREDITED_SECONDS = SECONDS_PER_APPLICANT;

/** Founder plus up to 3 partners. */
export const TEAM_MAX_MEMBERS = 4;

export const teamRole = pgEnum("team_role", ["founder", "partner"]);

/** Who pays the project-path fee: the founder for everyone, or each person from their own project. */
export const feeMode = pgEnum("fee_mode", ["founder_pays", "each_pays"]);

/**
 * A founder's team, formed before submit. Open while `locked_at` and `dissolved_at` are NULL.
 * `version` bumps on every membership or invite-link change so submit can detect a stale form.
 */
export const teams = pgTable(
  "teams",
  {
    id: uuid("id").primaryKey(),
    founderUserId: uuid("founder_user_id")
      .notNull()
      .references(() => users.id),
    /** Keyed hash of the invite token, for lookup. */
    inviteTokenHash: text("invite_token_hash").notNull().unique(),
    /** The invite token itself, encrypted so the founder can see the link again. */
    inviteTokenEnc: text("invite_token_enc").notNull(),
    version: integer("version").notNull().default(0),
    feeMode: feeMode("fee_mode").notNull().default("founder_pays"),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    dissolvedAt: timestamp("dissolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("teams_founder_idx").on(t.founderUserId)],
);

/** Live team membership. Rows are released (never deleted) so history survives. */
export const teamMembers = pgTable(
  "team_members",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    role: teamRole("role").notNull(),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
    releasedAt: timestamp("released_at", { withTimezone: true }),
    /** A partner's own project for "each pays" mode (PartnerProjectContent). Kept across mode switches. */
    projectEnc: text("project_enc"),
    /** The project's logged time when the partner saved it. */
    projectSeconds: integer("project_seconds"),
    /** The partner's Hackatime account id when they saved it. */
    projectHackatimeIdEnc: text("project_hackatime_id_enc"),
    projectSavedAt: timestamp("project_saved_at", { withTimezone: true }),
  },
  (t) => [
    check(
      "team_members_project_complete",
      sql`(${t.projectEnc} IS NULL AND ${t.projectSeconds} IS NULL AND ${t.projectHackatimeIdEnc} IS NULL AND ${t.projectSavedAt} IS NULL)
        OR (${t.projectEnc} IS NOT NULL AND ${t.projectSeconds} >= ${sql.raw(String(CREDITED_SECONDS))} AND ${t.projectHackatimeIdEnc} IS NOT NULL AND ${t.projectSavedAt} IS NOT NULL)`,
    ),
    // A person is active on at most one team, as founder or partner.
    uniqueIndex("team_members_one_active_team")
      .on(t.userId)
      .where(sql`${t.releasedAt} IS NULL`),
    index("team_members_team_idx").on(t.teamId),
  ],
);

export const applications = pgTable(
  "applications",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    kind: applicationKind("kind").notNull(),
    feeMode: feeMode("fee_mode").notNull().default("founder_pays"),
    /** Aid applications only. `automatic` ones have no aid reason and didn't use the founder's aid request. */
    aidBasis: aidBasis("aid_basis"),
    status: applicationStatus("status").notNull().default("submitted"),
    /** Form contents; shape depends on `kind` (see src/lib/applications/types.ts). */
    contentEnc: text("content_enc").notNull(),
    hackatimeSecondsSnapshot: integer("hackatime_seconds_snapshot"),
    /** Hackatime account id at submission (project applications), for review tools like Telescreen. */
    hackatimeIdEnc: text("hackatime_id_enc"),
    creditedSeconds: integer("credited_seconds"),
    noteEnc: text("note_enc"),
    /** Reviewer's internal justification (approved and cut: synced to Airtable; fraud: kept for the record). */
    justificationEnc: text("justification_enc"),
    /** Set once the review is pushed to the YSWS Airtable table. */
    airtableRecordId: text("airtable_record_id"),
    airtableSyncedAt: timestamp("airtable_synced_at", { withTimezone: true }),
    decidedByUserId: uuid("decided_by_user_id").references(() => users.id),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    /**
     * Round two (after the interview). The columns above stay the first-pass record, so the
     * justification Airtable received at the invite is never overwritten.
     */
    finalDecidedByUserId: uuid("final_decided_by_user_id").references(() => users.id),
    finalDecidedAt: timestamp("final_decided_at", { withTimezone: true }),
    finalNoteEnc: text("final_note_enc"),
    finalJustificationEnc: text("final_justification_enc"),
    supersededById: uuid("superseded_by_id").references((): AnyPgColumn => applications.id),
    teamId: uuid("team_id").references(() => teams.id),
    /** First time a member opened the latest decision. Reset on every decision (Slack outreach segments). */
    decisionSeenAt: timestamp("decision_seen_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // One live application per user.
    uniqueIndex("applications_one_live_per_user")
      .on(t.userId)
      .where(sql`${t.supersededById} IS NULL`),
    index("applications_status_kind_idx").on(t.status, t.kind),
    check(
      "applications_rejection_needs_note",
      sql`${t.status} NOT IN ('rejected_cut', 'rejected_malformed') OR ${t.noteEnc} IS NOT NULL OR ${t.finalNoteEnc} IS NOT NULL`,
    ),
    check(
      "applications_decision_recorded",
      sql`(${t.status} = 'submitted') = (${t.decidedAt} IS NULL AND ${t.decidedByUserId} IS NULL)`,
    ),
    check(
      "applications_final_decision_recorded",
      sql`(${t.finalDecidedAt} IS NULL) = (${t.finalDecidedByUserId} IS NULL) AND (${t.finalDecidedAt} IS NULL OR ${t.status} IN ('approved', 'rejected_cut', 'rejected_fraud'))`,
    ),
    check(
      "applications_hours_match_kind",
      sql`(${t.kind} = 'project' AND ${t.creditedSeconds} >= ${sql.raw(String(CREDITED_SECONDS))} AND ${t.creditedSeconds} % ${sql.raw(String(CREDITED_SECONDS))} = 0 AND ${t.hackatimeSecondsSnapshot} >= ${t.creditedSeconds})
        OR (${t.kind} = 'aid' AND ${t.hackatimeSecondsSnapshot} IS NULL AND ${t.creditedSeconds} IS NULL)`,
    ),
    check("applications_aid_basis_matches_kind", sql`(${t.kind} = 'aid') = (${t.aidBasis} IS NOT NULL)`),
    check(
      "applications_only_rejected_superseded",
      sql`${t.supersededById} IS NULL OR ${t.status} IN ('rejected_malformed', 'rejected_cut', 'rejected_fraud')`,
    ),
  ],
);

/** Who was on each application when it was submitted. Solo applications have one founder row. */
export const applicationMembers = pgTable(
  "application_members",
  {
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    role: teamRole("role").notNull(),
    /** A partner's frozen project on an "each pays" application. NULL for founders and founder-pays apps. */
    contentEnc: text("content_enc"),
    hackatimeSecondsSnapshot: integer("hackatime_seconds_snapshot"),
    creditedSeconds: integer("credited_seconds"),
    hackatimeIdEnc: text("hackatime_id_enc"),
    airtableRecordId: text("airtable_record_id"),
    airtableSyncedAt: timestamp("airtable_synced_at", { withTimezone: true }),
    /** Whether this person was known to be new to Hack Club when the application was submitted. */
    newcomer: boolean("newcomer").notNull().default(false),
  },
  (t) => [
    primaryKey({ columns: [t.applicationId, t.userId] }),
    check(
      "application_members_project_complete",
      sql`(${t.contentEnc} IS NULL AND ${t.hackatimeSecondsSnapshot} IS NULL AND ${t.creditedSeconds} IS NULL AND ${t.hackatimeIdEnc} IS NULL AND ${t.airtableRecordId} IS NULL)
        OR (${t.contentEnc} IS NOT NULL AND ${t.role} = 'partner' AND ${t.creditedSeconds} = ${sql.raw(String(CREDITED_SECONDS))} AND ${t.hackatimeSecondsSnapshot} >= ${t.creditedSeconds} AND ${t.hackatimeIdEnc} IS NOT NULL)`,
    ),
    index("application_members_user_idx").on(t.userId),
  ],
);

/** Users banned from the program after a fraud rejection. Never deleted. */
export const programBans = pgTable("program_bans", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id),
  applicationId: uuid("application_id").references(() => applications.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** One row per Hack Club identity that has ever submitted an aid application. Never deleted. */
export const aidClaims = pgTable("aid_claims", {
  hcIdHash: text("hc_id_hash").primaryKey(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// --- Program CRM: accepted teams (approved project applications) after selection. ---
// Everything hangs off the approved application, which is never superseded.

export const programMilestoneState = pgEnum("program_milestone_state", ["open", "hit", "paid"]);
export const programThreadKind = pgEnum("program_thread_kind", ["meeting", "resource"]);
/** `closed` is terminal and only set when the team leaves the program. */
export const programThreadState = pgEnum("program_thread_state", ["open", "resolved", "closed"]);
export const programMessageRole = pgEnum("program_message_role", ["team", "admin"]);
export const programSlackStatus = pgEnum("program_slack_status", ["sent", "skipped", "failed"]);

/** A funding goal an admin sets for a team. No amount = an unpaid milestone. */
export const programMilestones = pgTable(
  "program_milestones",
  {
    id: uuid("id").primaryKey(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applications.id),
    /** { title, goal } */
    contentEnc: text("content_enc").notNull(),
    amountCents: integer("amount_cents"),
    state: programMilestoneState("state").notNull().default("open"),
    hitAt: timestamp("hit_at", { withTimezone: true }),
    hitByUserId: uuid("hit_by_user_id").references(() => users.id),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    paidByUserId: uuid("paid_by_user_id").references(() => users.id),
    paidAmountCents: integer("paid_amount_cents"),
    /** Internal note on the payout. Never shown to the team. */
    paidNoteEnc: text("paid_note_enc"),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("program_milestones_app_idx").on(t.applicationId),
    check("program_milestones_amount_nonneg", sql`${t.amountCents} IS NULL OR ${t.amountCents} >= 0`),
    check("program_milestones_paid_amount_nonneg", sql`${t.paidAmountCents} IS NULL OR ${t.paidAmountCents} >= 0`),
    check(
      "program_milestones_hit_recorded",
      sql`(${t.state} = 'open') = (${t.hitAt} IS NULL AND ${t.hitByUserId} IS NULL)
        AND (${t.hitAt} IS NULL) = (${t.hitByUserId} IS NULL)`,
    ),
    check(
      "program_milestones_paid_recorded",
      sql`(${t.state} = 'paid') = (${t.paidAt} IS NOT NULL AND ${t.paidByUserId} IS NOT NULL AND ${t.paidAmountCents} IS NOT NULL)
        AND (${t.state} = 'paid' OR (${t.paidAt} IS NULL AND ${t.paidByUserId} IS NULL AND ${t.paidAmountCents} IS NULL AND ${t.paidNoteEnc} IS NULL))`,
    ),
    check("program_milestones_paid_needs_amount", sql`${t.state} <> 'paid' OR ${t.amountCents} IS NOT NULL`),
  ],
);

/** Admin-only notes on a team. Append-only. */
export const programNotes = pgTable(
  "program_notes",
  {
    id: uuid("id").primaryKey(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applications.id),
    authorUserId: uuid("author_user_id")
      .notNull()
      .references(() => users.id),
    bodyEnc: text("body_enc").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("program_notes_app_idx").on(t.applicationId, t.createdAt)],
);

/** A meeting or resource request a team member opened. Read markers are per thread, per side. */
export const programThreads = pgTable(
  "program_threads",
  {
    id: uuid("id").primaryKey(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applications.id),
    kind: programThreadKind("kind").notNull(),
    state: programThreadState("state").notNull().default("open"),
    openedByUserId: uuid("opened_by_user_id")
      .notNull()
      .references(() => users.id),
    lastTeamMessageAt: timestamp("last_team_message_at", { withTimezone: true }),
    lastAdminMessageAt: timestamp("last_admin_message_at", { withTimezone: true }),
    adminReadAt: timestamp("admin_read_at", { withTimezone: true }),
    teamReadAt: timestamp("team_read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("program_threads_app_idx").on(t.applicationId)],
);

export const programMessages = pgTable(
  "program_messages",
  {
    id: uuid("id").primaryKey(),
    threadId: uuid("thread_id")
      .notNull()
      .references(() => programThreads.id),
    authorUserId: uuid("author_user_id")
      .notNull()
      .references(() => users.id),
    authorRole: programMessageRole("author_role").notNull(),
    bodyEnc: text("body_enc").notNull(),
    /** Admin messages only: what happened when mirroring to Slack. */
    slackStatus: programSlackStatus("slack_status"),
    /** Non-PII detail: a skip reason, a Slack error code, or how many members weren't reached. */
    slackDetail: text("slack_detail"),
    slackTs: text("slack_ts"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("program_messages_thread_idx").on(t.threadId, t.createdAt),
    check("program_messages_slack_admin_only", sql`${t.authorRole} = 'admin' OR ${t.slackStatus} IS NULL`),
  ],
);

/** The founder took the team out of the program. One per application, never deleted. */
export const programExits = pgTable("program_exits", {
  applicationId: uuid("application_id")
    .primaryKey()
    .references(() => applications.id),
  founderUserId: uuid("founder_user_id")
    .notNull()
    .references(() => users.id),
  reasonEnc: text("reason_enc").notNull(),
  acknowledgedAt: timestamp("acknowledged_at", { withTimezone: true }).notNull(),
  /** When an admin first opened the team page after the exit (clears the flag). */
  adminSeenAt: timestamp("admin_seen_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// --- Ships: an accepted team's prototype, shipped again and again (openspec/changes/weekly-ships). ---
// Submitted ships are permanent: triggers in drizzle/0013_weekly_ships.sql refuse to delete them or
// rewrite them after review.

/** draft and needs_changes can change; submitted waits for review; approved and rejected are final. */
export const shipStatus = pgEnum("ship_status", ["draft", "submitted", "needs_changes", "approved", "rejected"]);
export const shipDecision = pgEnum("ship_decision", ["approve", "needs_changes", "reject"]);

/** One ship of an approved application (project or aid). The founder writes it; every member adds hours. */
export const ships = pgTable(
  "ships",
  {
    id: uuid("id").primaryKey(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applications.id, { onDelete: "restrict" }),
    /** #1, #2, ... per application. Assigned at the first submit; a resubmission keeps it. */
    number: integer("number"),
    status: shipStatus("status").notNull().default("draft"),
    /** ShipContent */
    contentEnc: text("content_enc").notNull(),
    savedAt: timestamp("saved_at", { withTimezone: true }).notNull(),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    /** The latest review (every review is in ship_reviews). */
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewedByUserId: uuid("reviewed_by_user_id").references(() => users.id),
    /** Latest "needs changes" note or rejection message. Shown to the team. */
    messageEnc: text("message_enc"),
    /** Approval justification. Synced to Airtable, never shown to the team. */
    justificationEnc: text("justification_enc"),
    /** First time the founder saw the latest needs-changes note or rejection (outreach segments). */
    messageSeenAt: timestamp("message_seen_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("ships_status_idx").on(t.status),
    uniqueIndex("ships_number_per_application").on(t.applicationId, t.number),
    uniqueIndex("ships_one_draft").on(t.applicationId).where(sql`${t.status} = 'draft'`),
    uniqueIndex("ships_one_in_review")
      .on(t.applicationId)
      .where(sql`${t.status} IN ('submitted', 'needs_changes')`),
    check("ships_numbered", sql`(${t.status} = 'draft') = (${t.number} IS NULL)`),
    check("ships_submitted_recorded", sql`(${t.status} = 'draft') = (${t.submittedAt} IS NULL)`),
    check(
      "ships_review_recorded",
      sql`(${t.reviewedAt} IS NULL) = (${t.reviewedByUserId} IS NULL)
        AND (${t.status} NOT IN ('approved', 'needs_changes', 'rejected') OR ${t.reviewedAt} IS NOT NULL)`,
    ),
    check("ships_approved_justified", sql`${t.status} <> 'approved' OR ${t.justificationEnc} IS NOT NULL`),
    check("ships_message_recorded", sql`${t.status} NOT IN ('needs_changes', 'rejected') OR ${t.messageEnc} IS NOT NULL`),
  ],
);

/** One member's hours on one ship, read from their own Hackatime. The founder chooses `put_in`. */
export const shipContributions = pgTable(
  "ship_contributions",
  {
    shipId: uuid("ship_id")
      .notNull()
      .references(() => ships.id, { onDelete: "restrict" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    /** The Hackatime project name. */
    projectEnc: text("project_enc").notNull(),
    hackatimeIdEnc: text("hackatime_id_enc").notNull(),
    loggedSeconds: integer("logged_seconds").notNull(),
    /** Already claimed on that account and project when the hours were read. */
    claimedSeconds: integer("claimed_seconds").notNull(),
    putInSeconds: integer("put_in_seconds").notNull().default(0),
    readAt: timestamp("read_at", { withTimezone: true }).notNull(),
    airtableRecordId: text("airtable_record_id"),
    airtableSyncedAt: timestamp("airtable_synced_at", { withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.shipId, t.userId] }),
    index("ship_contributions_user_idx").on(t.userId),
    check(
      "ship_contributions_hours",
      sql`${t.loggedSeconds} >= 0 AND ${t.claimedSeconds} >= 0 AND ${t.putInSeconds} >= 0
        AND ${t.putInSeconds} <= greatest(${t.loggedSeconds} - ${t.claimedSeconds}, 0)`,
    ),
  ],
);

/** Every review of a ship, in order. Append-only. */
export const shipReviews = pgTable(
  "ship_reviews",
  {
    id: uuid("id").primaryKey(),
    shipId: uuid("ship_id")
      .notNull()
      .references(() => ships.id, { onDelete: "restrict" }),
    decision: shipDecision("decision").notNull(),
    messageEnc: text("message_enc"),
    justificationEnc: text("justification_enc"),
    decidedByUserId: uuid("decided_by_user_id")
      .notNull()
      .references(() => users.id),
    decidedAt: timestamp("decided_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("ship_reviews_ship_idx").on(t.shipId, t.decidedAt),
    check(
      "ship_reviews_decision_recorded",
      sql`(${t.decision} = 'approve' AND ${t.justificationEnc} IS NOT NULL)
        OR (${t.decision} IN ('needs_changes', 'reject') AND ${t.messageEnc} IS NOT NULL)`,
    ),
  ],
);

export const PROGRAMS = ["fund", "lite"] as const;
export type Program = (typeof PROGRAMS)[number];

export const funnelStep = pgEnum("funnel_step", [
  "visit",
  "signed_in",
  "hackatime_connected",
  "form_started",
  "submitted",
  "decided",
  /** The round-two decision after an interview. */
  "interviewed",
]);

export const funnelEvents = pgTable(
  "funnel_events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    anonId: text("anon_id"),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    step: funnelStep("step").notNull(),
    /** Which program it happened in. Every reader filters on it: Lite people must never look like Fund people. */
    program: text("program", { enum: PROGRAMS }).notNull().default("fund"),
    /** Non-PII detail: { kind } for submitted, { decision } for decided. */
    meta: jsonb("meta").$type<Record<string, string>>(),
    /** Makes repeated recording idempotent, e.g. one visit per anon id per day. */
    dedupeKey: text("dedupe_key").unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("funnel_step_time_idx").on(t.step, t.createdAt),
    index("funnel_anon_idx").on(t.anonId),
    check("funnel_events_program_valid", sql`${t.program} IN ('fund', 'lite')`),
  ],
);

// --- Slack outreach: DMs to participants, sent as the token owner by the in-app worker. ---
// No message bodies or reply text are stored; campaign templates hold placeholders, not names.

export const slackDmKind = pgEnum("slack_dm_kind", ["welcome", "review_update", "campaign", "stop_confirm"]);
export const slackDmState = pgEnum("slack_dm_state", ["queued", "sending", "sent", "skipped", "failed"]);
export const slackSuppressionReason = pgEnum("slack_suppression_reason", ["stop", "deleted"]);
export const outreachSegment = pgEnum("outreach_segment", [
  "signed_in_not_started",
  "started_not_submitted",
  "app_needs_changes_unseen",
  "prototype_needs_changes_unseen",
  "approved_no_prototype",
]);

export const slackCampaigns = pgTable("slack_campaigns", {
  id: uuid("id").primaryKey(),
  segment: outreachSegment("segment").notNull(),
  /** Optional first-sign-in range [from, to). */
  dateFrom: timestamp("date_from", { withTimezone: true }),
  dateTo: timestamp("date_to", { withTimezone: true }),
  template: text("template").notNull(),
  createdByUserId: uuid("created_by_user_id")
    .notNull()
    .references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** The outbox: one row per DM to one participant. */
export const slackDms = pgTable(
  "slack_dms",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    kind: slackDmKind("kind").notNull(),
    campaignId: uuid("campaign_id").references(() => slackCampaigns.id),
    state: slackDmState("state").notNull().default("queued"),
    sendAfter: timestamp("send_after", { withTimezone: true }).notNull().defaultNow(),
    attempts: integer("attempts").notNull().default(0),
    /** Skip reason or Slack error code. Never the token or message text. */
    detail: text("detail"),
    channelId: text("channel_id"),
    slackTs: text("slack_ts"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("slack_dms_due_idx").on(t.state, t.sendAfter),
    index("slack_dms_user_idx").on(t.userId),
    uniqueIndex("slack_dms_one_per_campaign").on(t.campaignId, t.userId),
    uniqueIndex("slack_dms_one_welcome").on(t.userId).where(sql`${t.kind} = 'welcome'`),
    uniqueIndex("slack_dms_one_stop_confirm").on(t.userId).where(sql`${t.kind} = 'stop_confirm'`),
    uniqueIndex("slack_dms_one_queued_review").on(t.userId).where(sql`${t.kind} = 'review_update' AND ${t.state} = 'queued'`),
    check("slack_dms_campaign_kind", sql`(${t.kind} = 'campaign') = (${t.campaignId} IS NOT NULL)`),
    check("slack_dms_attempts", sql`${t.attempts} >= 0`),
  ],
);

/** Opt-outs, keyed on the stable Hack Club identity. `stop` is never deleted. */
export const slackSuppressions = pgTable(
  "slack_suppressions",
  {
    hcIdHash: text("hc_id_hash").notNull(),
    reason: slackSuppressionReason("reason").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.hcIdHash, t.reason] })],
);

/** DM channels the worker has sent to, and how far their replies have been checked for STOP. */
export const slackPollCursors = pgTable(
  "slack_poll_cursors",
  {
    channelId: text("channel_id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    /** Newest message ts already checked; replies after it are read on the next poll. */
    oldestTs: text("oldest_ts").notNull(),
    lastSentAt: timestamp("last_sent_at", { withTimezone: true }).notNull(),
    lastPolledAt: timestamp("last_polled_at", { withTimezone: true }),
  },
  (t) => [index("slack_poll_cursors_sent_idx").on(t.lastSentAt)],
);

/** Single row (id = 1): worker health for the admin funnel page. */
export const outreachStatus = pgTable(
  "outreach_status",
  {
    id: integer("id").primaryKey(),
    lastTickAt: timestamp("last_tick_at", { withTimezone: true }),
    lastPollError: text("last_poll_error"),
    lastPollErrorAt: timestamp("last_poll_error_at", { withTimezone: true }),
    lastSendError: text("last_send_error"),
    lastSendErrorAt: timestamp("last_send_error_at", { withTimezone: true }),
  },
  (t) => [check("outreach_status_single_row", sql`${t.id} = 1`)],
);

// --- Fellows Lite: a separate program with no application. Nothing above this line knows about it. ---
// See openspec/changes/fellows-lite/design.md. Days are calendar dates in the participant's timezone.

/** Someone who joined Lite. The timezone decides where their days begin and is fixed at joining. */
export const liteParticipants = pgTable("lite_participants", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  timezone: text("timezone").notNull(),
  joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  /** When they finished or skipped the dashboard tour; null means it still starts by itself. */
  tourSeenAt: timestamp("tour_seen_at", { withTimezone: true }),
  /** When they dismissed the getting-started checklist. */
  checklistDismissedAt: timestamp("checklist_dismissed_at", { withTimezone: true }),
  /** The project their garage shows. Null until they choose one: the garage then picks the one worked on most recently. */
  activeProjectId: uuid("active_project_id").references((): AnyPgColumn => liteProjects.id, { onDelete: "set null" }),
});

/** A solo project. Its Hackatime project is chosen at creation and never changes. */
export const liteProjects = pgTable(
  "lite_projects",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    slug: text("slug").notNull().unique(),
    nameEnc: text("name_enc").notNull(),
    descriptionEnc: text("description_enc").notNull(),
    hackatimeProjectEnc: text("hackatime_project_enc").notNull(),
    hackatimeIdEnc: text("hackatime_id_enc").notNull(),
    /** Keyed hash of the Hackatime account id and project name, so one can't be linked twice. */
    hackatimeKey: text("hackatime_key").notNull(),
    hiddenAt: timestamp("hidden_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("lite_projects_one_link_per_owner").on(t.userId, t.hackatimeKey), index("lite_projects_user_idx").on(t.userId)],
);

export const liteShipStatus = pgEnum("lite_ship_status", ["draft", "submitted", "needs_changes", "approved", "rejected"]);
export const liteShipDecision = pgEnum("lite_ship_decision", ["approve", "needs_changes", "reject"]);

/** One ship of a project. Numbered at first submit; permanent from then on. */
export const liteShips = pgTable(
  "lite_ships",
  {
    id: uuid("id").primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => liteProjects.id, { onDelete: "cascade" }),
    number: integer("number"),
    status: liteShipStatus("status").notNull().default("draft"),
    /** ShipContent (see src/lib/applications/shared.ts). */
    contentEnc: text("content_enc").notNull(),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    /** The last day this submission covers: the day before it was submitted. */
    throughDay: date("through_day", { mode: "string" }),
    /** The reviewer's note (needs changes) or message (rejected), shown to the participant. */
    messageEnc: text("message_enc"),
    /** The reviewer's internal reason for approving. Never shown to the participant. */
    justificationEnc: text("justification_enc"),
    decidedByUserId: uuid("decided_by_user_id").references(() => users.id),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    // --- Ari reviews the ship (docs/ari.md). The first five are the outbox for sending it there. ---
    /** Ari's id for this submission (AR-…), from its answer to the send. Cleared by every submit. */
    ariShipId: text("ari_ship_id"),
    /** When Ari accepted this submission. Null: not sent yet, or refused. */
    ariSentAt: timestamp("ari_sent_at", { withTimezone: true }),
    ariAttempts: integer("ari_attempts").notNull().default(0),
    /** When to try sending again. Null with no `ari_sent_at`: Ari refused it for good, or nothing was tried. */
    ariNextAttemptAt: timestamp("ari_next_attempt_at", { withTimezone: true }),
    /** Why the last send failed: an HTTP status and the field Ari named, or an error name. Never a secret or a body. */
    ariError: text("ari_error"),
    /** Something Ari reported after deciding (review.reverted, review.requeued, review.fraud:failed). Never changes the ship by itself. */
    ariFlag: text("ari_flag"),
    ariFlagAt: timestamp("ari_flag_at", { withTimezone: true }),
    /** The technical seconds this submission covers, frozen at submit: what Ari was asked to approve. */
    claimedTechnicalSeconds: integer("claimed_technical_seconds"),
    /** What Ari approved of them. Null: approved in full, or not approved. */
    approvedTechnicalSeconds: integer("approved_technical_seconds"),
    /** A Lite admin has looked at the business entries this ship covers. */
    businessReviewedAt: timestamp("business_reviewed_at", { withTimezone: true }),
    businessReviewedByUserId: uuid("business_reviewed_by_user_id").references(() => users.id),
    /** When the business time was paid, or found to be nothing. Set once, after Ari approved and the review above. */
    businessPaidAt: timestamp("business_paid_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("lite_ships_ari_due_idx").on(t.ariNextAttemptAt).where(sql`${t.status} = 'submitted' AND ${t.ariSentAt} IS NULL`),
    check("lite_ships_business_review_recorded", sql`(${t.businessReviewedAt} IS NULL) = (${t.businessReviewedByUserId} IS NULL)`),
    check("lite_ships_ari_seconds_nonneg", sql`coalesce(${t.claimedTechnicalSeconds}, 0) >= 0 AND coalesce(${t.approvedTechnicalSeconds}, 0) >= 0`),
    uniqueIndex("lite_ships_one_draft").on(t.projectId).where(sql`${t.status} = 'draft'`),
    uniqueIndex("lite_ships_one_in_review").on(t.projectId).where(sql`${t.status} IN ('submitted', 'needs_changes')`),
    uniqueIndex("lite_ships_number").on(t.projectId, t.number),
    index("lite_ships_status_idx").on(t.status, t.submittedAt),
    check("lite_ships_numbered_once_submitted", sql`(${t.status} = 'draft') = (${t.number} IS NULL)`),
    check("lite_ships_number_positive", sql`${t.number} IS NULL OR ${t.number} > 0`),
  ],
);

export const LITE_REVIEW_SOURCES = ["admin", "ari"] as const;

/** Every review of every submission. Append-only. */
export const liteShipReviews = pgTable(
  "lite_ship_reviews",
  {
    id: uuid("id").primaryKey(),
    shipId: uuid("ship_id")
      .notNull()
      .references(() => liteShips.id, { onDelete: "cascade" }),
    decision: liteShipDecision("decision").notNull(),
    messageEnc: text("message_enc"),
    justificationEnc: text("justification_enc"),
    /** Who decided: an admin of this app before Ari took over, Ari since. */
    source: text("source", { enum: LITE_REVIEW_SOURCES }).notNull().default("admin"),
    /** The admin who decided. Null when Ari did. */
    decidedByUserId: uuid("decided_by_user_id").references(() => users.id),
    /** Ari's reviewer, as Ari names them. */
    reviewerEnc: text("reviewer_enc"),
    decidedAt: timestamp("decided_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("lite_ship_reviews_ship_idx").on(t.shipId, t.decidedAt),
    check("lite_ship_reviews_source_valid", sql`${t.source} IN ('admin', 'ari')`),
    check("lite_ship_reviews_admin_named", sql`${t.source} <> 'admin' OR ${t.decidedByUserId} IS NOT NULL`),
  ],
);

/** A project's Hackatime time on one day, and how much of it was recorded with Lapse. `ship_id` is set while a ship covers the day. */
export const liteDays = pgTable(
  "lite_days",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => liteProjects.id, { onDelete: "cascade" }),
    day: date("day", { mode: "string" }).notNull(),
    hackatimeSeconds: integer("hackatime_seconds").notNull().default(0),
    /** The part of `hackatime_seconds` that came from Lapse recordings, linked from an entry or not. */
    lapseSeconds: integer("lapse_seconds").notNull().default(0),
    syncedAt: timestamp("synced_at", { withTimezone: true }),
    shipId: uuid("ship_id").references(() => liteShips.id),
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.day] }),
    index("lite_days_ship_idx").on(t.shipId),
    check("lite_days_seconds_range", sql`${t.hackatimeSeconds} >= 0 AND ${t.hackatimeSeconds} <= 90000`),
    check("lite_days_lapse_range", sql`${t.lapseSeconds} >= 0 AND ${t.lapseSeconds} <= ${t.hackatimeSeconds}`),
  ],
);

export const LITE_ENTRY_KINDS = ["business", "technical"] as const;
export type LiteEntryKind = (typeof LITE_ENTRY_KINDS)[number];

/**
 * A journal entry: what the participant did, learned and thought, marked business or technical,
 * with the Lapse recording it is about if there is one. Its time comes from Hackatime
 * (`lite_lapse_time`); `minutes` is only set on entries from before that, which still pay what they stated.
 */
export const liteLapseEntries = pgTable(
  "lite_lapse_entries",
  {
    id: uuid("id").primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => liteProjects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** The day it was added, in the participant's timezone. Never backdated. */
    day: date("day", { mode: "string" }).notNull(),
    /** The participant's choice, unless a reviewer changed it (`kind_set_at`). */
    kind: text("kind", { enum: LITE_ENTRY_KINDS }).notNull().default("business"),
    kindSetByUserId: uuid("kind_set_by_user_id").references(() => users.id),
    kindSetAt: timestamp("kind_set_at", { withTimezone: true }),
    urlEnc: text("url_enc"),
    /** Keyed hash of the link, so no recording is used twice by anyone. */
    urlKey: text("url_key").unique(),
    minutes: integer("minutes"),
    journalEnc: text("journal_enc").notNull(),
    /** Set by a reviewer: the entry pays nothing and doesn't count toward a productive day. */
    struckAt: timestamp("struck_at", { withTimezone: true }),
    struckByUserId: uuid("struck_by_user_id").references(() => users.id),
    shipId: uuid("ship_id").references(() => liteShips.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("lite_lapse_project_day_idx").on(t.projectId, t.day),
    index("lite_lapse_ship_idx").on(t.shipId),
    check("lite_lapse_minutes_range", sql`${t.minutes} BETWEEN 1 AND 480`),
    check("lite_lapse_strike_recorded", sql`(${t.struckAt} IS NULL) = (${t.struckByUserId} IS NULL)`),
    check("lite_lapse_kind_valid", sql`${t.kind} IN ('business', 'technical')`),
    check("lite_lapse_kind_recorded", sql`(${t.kindSetAt} IS NULL) = (${t.kindSetByUserId} IS NULL)`),
    check("lite_lapse_link_whole", sql`(${t.urlEnc} IS NULL) = (${t.urlKey} IS NULL)`),
  ],
);

/** The time an entry carries on one day: its recording's time on the entry's project, as Hackatime reports it. */
export const liteLapseTime = pgTable(
  "lite_lapse_time",
  {
    entryId: uuid("entry_id")
      .notNull()
      .references(() => liteLapseEntries.id, { onDelete: "cascade" }),
    day: date("day", { mode: "string" }).notNull(),
    seconds: integer("seconds").notNull(),
  },
  (t) => [primaryKey({ columns: [t.entryId, t.day] }), check("lite_lapse_time_range", sql`${t.seconds} > 0 AND ${t.seconds} <= 90000`)],
);

/** The hourly rate, in hundredths of a coin. Append-only: a new row is a new rate from `effective_at`. */
export const liteRates = pgTable(
  "lite_rates",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    coinsPerHour: integer("coins_per_hour").notNull(),
    effectiveAt: timestamp("effective_at", { withTimezone: true }).notNull().defaultNow(),
    setByUserId: uuid("set_by_user_id")
      .notNull()
      .references(() => users.id),
  },
  (t) => [index("lite_rates_effective_idx").on(t.effectiveAt), check("lite_rates_nonneg", sql`${t.coinsPerHour} >= 0`)],
);

/** What of a day a ledger row paid. `all` is a whole day, as every row was before Ari reviewed ships. */
export const LITE_LEDGER_PARTS = ["all", "technical", "business"] as const;
export type LiteLedgerPart = (typeof LITE_LEDGER_PARTS)[number];

/**
 * A payment for a day: its technical time when Ari approves the ship, its business time once that
 * time has also been reviewed here. Written once and never changed or deleted: the hours, rate and
 * multiplier are frozen here so later rate changes and streak resets can't touch them.
 */
export const liteLedger = pgTable(
  "lite_ledger",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    projectId: uuid("project_id")
      .notNull()
      .references(() => liteProjects.id),
    shipId: uuid("ship_id")
      .notNull()
      .references(() => liteShips.id),
    day: date("day", { mode: "string" }).notNull(),
    part: text("part", { enum: LITE_LEDGER_PARTS }).notNull().default("all"),
    /** Technical seconds paid for. On a deflated approval this is still what the ship claimed: the streak counts it. */
    hackatimeSeconds: integer("hackatime_seconds").notNull(),
    /** Business seconds paid for. */
    lapseSeconds: integer("lapse_seconds").notNull(),
    /** Coins per hour, in hundredths. */
    rate: integer("rate").notNull(),
    /** In hundredths: 100 to 200. */
    multiplier: integer("multiplier").notNull(),
    /** In hundredths. */
    coins: integer("coins").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("lite_ledger_part_paid_once").on(t.projectId, t.day, t.part),
    check("lite_ledger_part_valid", sql`${t.part} IN ('all', 'technical', 'business')`),
    index("lite_ledger_user_idx").on(t.userId),
    index("lite_ledger_ship_idx").on(t.shipId),
    check("lite_ledger_multiplier_range", sql`${t.multiplier} BETWEEN 100 AND 200`),
    check("lite_ledger_nonneg", sql`${t.hackatimeSeconds} >= 0 AND ${t.lapseSeconds} >= 0 AND ${t.rate} >= 0 AND ${t.coins} >= 0`),
  ],
);

/**
 * One participant liking one public project. See openspec/changes/lite-facebook/design.md decision 8.
 * The liker is a participant, not just a user, so nobody who hasn't joined can be stored here, and
 * there is no counter anywhere: a project's likes are these rows, counted.
 */
export const liteProjectLikes = pgTable(
  "lite_project_likes",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => liteProjects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => liteParticipants.userId, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.userId] }), index("lite_project_likes_user_idx").on(t.userId)],
);

// --- Fellows Lite shop: where paid coins are spent. See openspec/changes/lite-city-shop/design.md. ---

/** Something a Lite admin has put on sale. Never deleted: taking it off sale keeps its orders readable. */
export const liteShopItems = pgTable(
  "lite_shop_items",
  {
    id: uuid("id").primaryKey(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    /** A key in the screenshot store, or null for no picture. */
    imageKey: text("image_key"),
    /** In hundredths of a coin. */
    price: integer("price").notNull(),
    /** Units left; null is unlimited. */
    stock: integer("stock"),
    onSale: boolean("on_sale").notNull().default(true),
    createdByUserId: uuid("created_by_user_id")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("lite_shop_items_on_sale_idx").on(t.onSale, t.createdAt),
    check("lite_shop_items_price_positive", sql`${t.price} > 0`),
    check("lite_shop_items_stock_nonneg", sql`${t.stock} IS NULL OR ${t.stock} >= 0`),
  ],
);

export const liteShopOrderStatus = pgEnum("lite_shop_order_status", ["waiting", "fulfilled", "refunded"]);

/**
 * One purchase. The item's name and price and the buyer's address are copied in at purchase, so later
 * edits to the item or a change of address never alter it. A refunded order no longer counts as spent.
 */
export const liteShopOrders = pgTable(
  "lite_shop_orders",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    itemId: uuid("item_id")
      .notNull()
      .references(() => liteShopItems.id),
    itemName: text("item_name").notNull(),
    /** What was paid for the whole order, in hundredths of a coin. */
    price: integer("price").notNull(),
    /** How many of the item were bought. */
    quantity: integer("quantity").notNull().default(1),
    /** PostalAddress, as Hack Club Auth gave it at checkout. */
    addressEnc: text("address_enc").notNull(),
    status: liteShopOrderStatus("status").notNull().default("waiting"),
    /** Made once per checkout, so confirming twice makes one order. */
    checkoutToken: text("checkout_token").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    fulfilledAt: timestamp("fulfilled_at", { withTimezone: true }),
    fulfilledByUserId: uuid("fulfilled_by_user_id").references(() => users.id),
    refundedAt: timestamp("refunded_at", { withTimezone: true }),
    refundedByUserId: uuid("refunded_by_user_id").references(() => users.id),
  },
  (t) => [
    index("lite_shop_orders_user_idx").on(t.userId, t.createdAt),
    index("lite_shop_orders_status_idx").on(t.status, t.createdAt),
    check("lite_shop_orders_price_positive", sql`${t.price} > 0`),
    check("lite_shop_orders_quantity_range", sql`${t.quantity} BETWEEN 1 AND 10`),
    check("lite_shop_orders_fulfilled_recorded", sql`(${t.fulfilledAt} IS NULL) = (${t.fulfilledByUserId} IS NULL)`),
    check("lite_shop_orders_refund_recorded", sql`(${t.status} = 'refunded') = (${t.refundedAt} IS NOT NULL) AND (${t.refundedAt} IS NULL) = (${t.refundedByUserId} IS NULL)`),
    check("lite_shop_orders_fulfilled_has_date", sql`${t.status} <> 'fulfilled' OR ${t.fulfilledAt} IS NOT NULL`),
    check("lite_shop_orders_waiting_untouched", sql`${t.status} <> 'waiting' OR ${t.fulfilledAt} IS NULL`),
  ],
);

// --- Daily metrics, for both programs. See openspec/changes/daily-metrics-and-funnels/design.md and docs/metrics.md. ---

/**
 * A person's own Hackatime access, kept so their linked projects can be read in the background
 * (src/lib/metrics/hours-worker.ts). Only written while HACKATIME_SYNC is on. Disconnecting deletes the row.
 */
export const hackatimeGrants = pgTable(
  "hackatime_grants",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    /** The access token. Null once Hackatime has refused it: they have to connect again. */
    tokenEnc: text("token_enc"),
    connectedAt: timestamp("connected_at", { withTimezone: true }).notNull().defaultNow(),
    lastReadAt: timestamp("last_read_at", { withTimezone: true }),
    nextReadAt: timestamp("next_read_at", { withTimezone: true }).notNull().defaultNow(),
    /** The next read covers their whole linked history, not just recent days: first read, or a project linked since. */
    fullRead: boolean("full_read").notNull().default(true),
    /** Failed reads in a row. */
    failures: integer("failures").notNull().default(0),
    needsReconnectAt: timestamp("needs_reconnect_at", { withTimezone: true }),
  },
  (t) => [
    index("hackatime_grants_due_idx").on(t.nextReadAt).where(sql`${t.tokenEnc} IS NOT NULL`),
    check("hackatime_grants_refused_recorded", sql`(${t.tokenEnc} IS NULL) = (${t.needsReconnectAt} IS NOT NULL)`),
    check("hackatime_grants_failures_nonneg", sql`${t.failures} >= 0`),
  ],
);

/** `all` is a person's time across both programs, with overlaps counted once. */
export const CODING_SCOPES = ["fund", "lite", "all"] as const;
export type CodingScope = (typeof CODING_SCOPES)[number];

/** Time a person coded on their linked projects on one UTC day. For metrics only: nothing is ever paid from it. */
export const codingDays = pgTable(
  "coding_days",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    program: text("program", { enum: CODING_SCOPES }).notNull(),
    day: date("day", { mode: "string" }).notNull(),
    seconds: integer("seconds").notNull(),
    readAt: timestamp("read_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.program, t.day] }),
    index("coding_days_day_idx").on(t.program, t.day),
    check("coding_days_program_valid", sql`${t.program} IN ('fund', 'lite', 'all')`),
    check("coding_days_seconds_range", sql`${t.seconds} >= 0 AND ${t.seconds} <= 86400`),
  ],
);

/** Every time a ship was submitted, resubmissions included. Append-only: `submitted_at` on a ship is overwritten, this isn't. */
export const shipSubmissions = pgTable(
  "ship_submissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fundShipId: uuid("fund_ship_id").references(() => ships.id, { onDelete: "restrict" }),
    liteShipId: uuid("lite_ship_id").references(() => liteShips.id, { onDelete: "cascade" }),
    /** The hours the submission carried. */
    seconds: integer("seconds").notNull(),
    submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull(),
    /** From before submissions were recorded, on a ship that had been resubmitted: the first date is lost. */
    estimated: boolean("estimated").notNull().default(false),
  },
  (t) => [
    index("ship_submissions_time_idx").on(t.submittedAt),
    index("ship_submissions_fund_idx").on(t.fundShipId),
    index("ship_submissions_lite_idx").on(t.liteShipId),
    check("ship_submissions_one_ship", sql`(${t.fundShipId} IS NULL) <> (${t.liteShipId} IS NULL)`),
    check("ship_submissions_seconds_nonneg", sql`${t.seconds} >= 0`),
  ],
);
