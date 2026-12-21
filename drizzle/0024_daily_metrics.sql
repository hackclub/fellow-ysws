CREATE TABLE "coding_days" (
	"user_id" uuid NOT NULL,
	"program" text NOT NULL,
	"day" date NOT NULL,
	"seconds" integer NOT NULL,
	"read_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "coding_days_user_id_program_day_pk" PRIMARY KEY("user_id","program","day"),
	CONSTRAINT "coding_days_program_valid" CHECK ("coding_days"."program" IN ('fund', 'lite', 'all')),
	CONSTRAINT "coding_days_seconds_range" CHECK ("coding_days"."seconds" >= 0 AND "coding_days"."seconds" <= 86400)
);
--> statement-breakpoint
CREATE TABLE "hackatime_grants" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"token_enc" text,
	"connected_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_read_at" timestamp with time zone,
	"next_read_at" timestamp with time zone DEFAULT now() NOT NULL,
	"full_read" boolean DEFAULT true NOT NULL,
	"failures" integer DEFAULT 0 NOT NULL,
	"needs_reconnect_at" timestamp with time zone,
	CONSTRAINT "hackatime_grants_refused_recorded" CHECK (("hackatime_grants"."token_enc" IS NULL) = ("hackatime_grants"."needs_reconnect_at" IS NOT NULL)),
	CONSTRAINT "hackatime_grants_failures_nonneg" CHECK ("hackatime_grants"."failures" >= 0)
);
--> statement-breakpoint
CREATE TABLE "ship_submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"fund_ship_id" uuid,
	"lite_ship_id" uuid,
	"seconds" integer NOT NULL,
	"submitted_at" timestamp with time zone NOT NULL,
	"estimated" boolean DEFAULT false NOT NULL,
	CONSTRAINT "ship_submissions_one_ship" CHECK (("ship_submissions"."fund_ship_id" IS NULL) <> ("ship_submissions"."lite_ship_id" IS NULL)),
	CONSTRAINT "ship_submissions_seconds_nonneg" CHECK ("ship_submissions"."seconds" >= 0)
);
--> statement-breakpoint
ALTER TABLE "funnel_events" ADD COLUMN "program" text DEFAULT 'fund' NOT NULL;--> statement-breakpoint
ALTER TABLE "coding_days" ADD CONSTRAINT "coding_days_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hackatime_grants" ADD CONSTRAINT "hackatime_grants_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ship_submissions" ADD CONSTRAINT "ship_submissions_fund_ship_id_ships_id_fk" FOREIGN KEY ("fund_ship_id") REFERENCES "public"."ships"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ship_submissions" ADD CONSTRAINT "ship_submissions_lite_ship_id_lite_ships_id_fk" FOREIGN KEY ("lite_ship_id") REFERENCES "public"."lite_ships"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "coding_days_day_idx" ON "coding_days" USING btree ("program","day");--> statement-breakpoint
CREATE INDEX "hackatime_grants_due_idx" ON "hackatime_grants" USING btree ("next_read_at") WHERE "hackatime_grants"."token_enc" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "ship_submissions_time_idx" ON "ship_submissions" USING btree ("submitted_at");--> statement-breakpoint
CREATE INDEX "ship_submissions_fund_idx" ON "ship_submissions" USING btree ("fund_ship_id");--> statement-breakpoint
CREATE INDEX "ship_submissions_lite_idx" ON "ship_submissions" USING btree ("lite_ship_id");--> statement-breakpoint
ALTER TABLE "funnel_events" ADD CONSTRAINT "funnel_events_program_valid" CHECK ("funnel_events"."program" IN ('fund', 'lite'));--> statement-breakpoint
-- Backfill: one submission per ship that was ever submitted, at the last date we still have. A ship
-- sent back before that date had been submitted earlier too, on a date that was overwritten: estimated.
INSERT INTO "ship_submissions" ("fund_ship_id", "seconds", "submitted_at", "estimated")
SELECT s."id",
  coalesce((SELECT sum(c."put_in_seconds") FROM "ship_contributions" c WHERE c."ship_id" = s."id"), 0)::int,
  s."submitted_at",
  EXISTS (SELECT 1 FROM "ship_reviews" r WHERE r."ship_id" = s."id" AND r."decision" = 'needs_changes' AND r."decided_at" < s."submitted_at")
FROM "ships" s
WHERE s."submitted_at" IS NOT NULL;
--> statement-breakpoint
-- A Lite ship that was sent back or rejected has let go of its days, so only the technical time it
-- claimed is left to go by: estimated as well.
INSERT INTO "ship_submissions" ("lite_ship_id", "seconds", "submitted_at", "estimated")
SELECT s."id",
  coalesce(d."seconds", s."claimed_technical_seconds", 0)::int,
  s."submitted_at",
  d."seconds" IS NULL
    OR EXISTS (SELECT 1 FROM "lite_ship_reviews" r WHERE r."ship_id" = s."id" AND r."decision" = 'needs_changes' AND r."decided_at" < s."submitted_at")
FROM "lite_ships" s
LEFT JOIN LATERAL (SELECT sum(x."hackatime_seconds") AS "seconds" FROM "lite_days" x WHERE x."ship_id" = s."id") d ON true
WHERE s."submitted_at" IS NOT NULL;
