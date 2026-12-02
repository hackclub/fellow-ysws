CREATE TYPE "public"."outreach_segment" AS ENUM('signed_in_not_started', 'started_not_submitted', 'app_needs_changes_unseen', 'prototype_needs_changes_unseen', 'approved_no_prototype');--> statement-breakpoint
CREATE TYPE "public"."slack_dm_kind" AS ENUM('welcome', 'review_update', 'campaign', 'stop_confirm');--> statement-breakpoint
CREATE TYPE "public"."slack_dm_state" AS ENUM('queued', 'sending', 'sent', 'skipped', 'failed');--> statement-breakpoint
CREATE TYPE "public"."slack_suppression_reason" AS ENUM('stop', 'deleted');--> statement-breakpoint
CREATE TABLE "outreach_status" (
	"id" integer PRIMARY KEY NOT NULL,
	"last_tick_at" timestamp with time zone,
	"last_poll_error" text,
	"last_poll_error_at" timestamp with time zone,
	"last_send_error" text,
	"last_send_error_at" timestamp with time zone,
	CONSTRAINT "outreach_status_single_row" CHECK ("outreach_status"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "slack_campaigns" (
	"id" uuid PRIMARY KEY NOT NULL,
	"segment" "outreach_segment" NOT NULL,
	"date_from" timestamp with time zone,
	"date_to" timestamp with time zone,
	"template" text NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "slack_dms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" "slack_dm_kind" NOT NULL,
	"campaign_id" uuid,
	"state" "slack_dm_state" DEFAULT 'queued' NOT NULL,
	"send_after" timestamp with time zone DEFAULT now() NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"detail" text,
	"channel_id" text,
	"slack_ts" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "slack_dms_campaign_kind" CHECK (("slack_dms"."kind" = 'campaign') = ("slack_dms"."campaign_id" IS NOT NULL)),
	CONSTRAINT "slack_dms_attempts" CHECK ("slack_dms"."attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "slack_poll_cursors" (
	"channel_id" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"oldest_ts" text NOT NULL,
	"last_sent_at" timestamp with time zone NOT NULL,
	"last_polled_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "slack_suppressions" (
	"hc_id_hash" text NOT NULL,
	"reason" "slack_suppression_reason" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "slack_suppressions_hc_id_hash_reason_pk" PRIMARY KEY("hc_id_hash","reason")
);
--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "decision_seen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "prototypes" ADD COLUMN "note_seen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "slack_campaigns" ADD CONSTRAINT "slack_campaigns_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "slack_dms" ADD CONSTRAINT "slack_dms_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "slack_dms" ADD CONSTRAINT "slack_dms_campaign_id_slack_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."slack_campaigns"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "slack_poll_cursors" ADD CONSTRAINT "slack_poll_cursors_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "slack_dms_due_idx" ON "slack_dms" USING btree ("state","send_after");--> statement-breakpoint
CREATE INDEX "slack_dms_user_idx" ON "slack_dms" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "slack_dms_one_per_campaign" ON "slack_dms" USING btree ("campaign_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "slack_dms_one_welcome" ON "slack_dms" USING btree ("user_id") WHERE "slack_dms"."kind" = 'welcome';--> statement-breakpoint
CREATE UNIQUE INDEX "slack_dms_one_stop_confirm" ON "slack_dms" USING btree ("user_id") WHERE "slack_dms"."kind" = 'stop_confirm';--> statement-breakpoint
CREATE UNIQUE INDEX "slack_dms_one_queued_review" ON "slack_dms" USING btree ("user_id") WHERE "slack_dms"."kind" = 'review_update' AND "slack_dms"."state" = 'queued';--> statement-breakpoint
CREATE INDEX "slack_poll_cursors_sent_idx" ON "slack_poll_cursors" USING btree ("last_sent_at");