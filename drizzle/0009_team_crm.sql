CREATE TYPE "public"."program_message_role" AS ENUM('team', 'admin');--> statement-breakpoint
CREATE TYPE "public"."program_milestone_state" AS ENUM('open', 'hit', 'paid');--> statement-breakpoint
CREATE TYPE "public"."program_slack_status" AS ENUM('sent', 'skipped', 'failed');--> statement-breakpoint
CREATE TYPE "public"."program_thread_kind" AS ENUM('meeting', 'resource');--> statement-breakpoint
CREATE TYPE "public"."program_thread_state" AS ENUM('open', 'resolved', 'closed');--> statement-breakpoint
CREATE TABLE "program_exits" (
	"application_id" uuid PRIMARY KEY NOT NULL,
	"founder_user_id" uuid NOT NULL,
	"reason_enc" text NOT NULL,
	"acknowledged_at" timestamp with time zone NOT NULL,
	"admin_seen_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "program_messages" (
	"id" uuid PRIMARY KEY NOT NULL,
	"thread_id" uuid NOT NULL,
	"author_user_id" uuid NOT NULL,
	"author_role" "program_message_role" NOT NULL,
	"body_enc" text NOT NULL,
	"slack_status" "program_slack_status",
	"slack_detail" text,
	"slack_ts" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "program_messages_slack_admin_only" CHECK ("program_messages"."author_role" = 'admin' OR "program_messages"."slack_status" IS NULL)
);
--> statement-breakpoint
CREATE TABLE "program_milestones" (
	"id" uuid PRIMARY KEY NOT NULL,
	"application_id" uuid NOT NULL,
	"content_enc" text NOT NULL,
	"amount_cents" integer,
	"state" "program_milestone_state" DEFAULT 'open' NOT NULL,
	"hit_at" timestamp with time zone,
	"hit_by_user_id" uuid,
	"paid_at" timestamp with time zone,
	"paid_by_user_id" uuid,
	"paid_amount_cents" integer,
	"paid_note_enc" text,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "program_milestones_amount_nonneg" CHECK ("program_milestones"."amount_cents" IS NULL OR "program_milestones"."amount_cents" >= 0),
	CONSTRAINT "program_milestones_paid_amount_nonneg" CHECK ("program_milestones"."paid_amount_cents" IS NULL OR "program_milestones"."paid_amount_cents" >= 0),
	CONSTRAINT "program_milestones_hit_recorded" CHECK (("program_milestones"."state" = 'open') = ("program_milestones"."hit_at" IS NULL AND "program_milestones"."hit_by_user_id" IS NULL)
        AND ("program_milestones"."hit_at" IS NULL) = ("program_milestones"."hit_by_user_id" IS NULL)),
	CONSTRAINT "program_milestones_paid_recorded" CHECK (("program_milestones"."state" = 'paid') = ("program_milestones"."paid_at" IS NOT NULL AND "program_milestones"."paid_by_user_id" IS NOT NULL AND "program_milestones"."paid_amount_cents" IS NOT NULL)
        AND ("program_milestones"."state" = 'paid' OR ("program_milestones"."paid_at" IS NULL AND "program_milestones"."paid_by_user_id" IS NULL AND "program_milestones"."paid_amount_cents" IS NULL AND "program_milestones"."paid_note_enc" IS NULL))),
	CONSTRAINT "program_milestones_paid_needs_amount" CHECK ("program_milestones"."state" <> 'paid' OR "program_milestones"."amount_cents" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "program_notes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"application_id" uuid NOT NULL,
	"author_user_id" uuid NOT NULL,
	"body_enc" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "program_threads" (
	"id" uuid PRIMARY KEY NOT NULL,
	"application_id" uuid NOT NULL,
	"kind" "program_thread_kind" NOT NULL,
	"state" "program_thread_state" DEFAULT 'open' NOT NULL,
	"opened_by_user_id" uuid NOT NULL,
	"last_team_message_at" timestamp with time zone,
	"last_admin_message_at" timestamp with time zone,
	"admin_read_at" timestamp with time zone,
	"team_read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "program_exits" ADD CONSTRAINT "program_exits_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_exits" ADD CONSTRAINT "program_exits_founder_user_id_users_id_fk" FOREIGN KEY ("founder_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_messages" ADD CONSTRAINT "program_messages_thread_id_program_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."program_threads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_messages" ADD CONSTRAINT "program_messages_author_user_id_users_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_milestones" ADD CONSTRAINT "program_milestones_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_milestones" ADD CONSTRAINT "program_milestones_hit_by_user_id_users_id_fk" FOREIGN KEY ("hit_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_milestones" ADD CONSTRAINT "program_milestones_paid_by_user_id_users_id_fk" FOREIGN KEY ("paid_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_milestones" ADD CONSTRAINT "program_milestones_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_notes" ADD CONSTRAINT "program_notes_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_notes" ADD CONSTRAINT "program_notes_author_user_id_users_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_threads" ADD CONSTRAINT "program_threads_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_threads" ADD CONSTRAINT "program_threads_opened_by_user_id_users_id_fk" FOREIGN KEY ("opened_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "program_messages_thread_idx" ON "program_messages" USING btree ("thread_id","created_at");--> statement-breakpoint
CREATE INDEX "program_milestones_app_idx" ON "program_milestones" USING btree ("application_id");--> statement-breakpoint
CREATE INDEX "program_notes_app_idx" ON "program_notes" USING btree ("application_id","created_at");--> statement-breakpoint
CREATE INDEX "program_threads_app_idx" ON "program_threads" USING btree ("application_id");