DROP INDEX "lite_ledger_day_paid_once";--> statement-breakpoint
ALTER TABLE "lite_ship_reviews" ALTER COLUMN "decided_by_user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "lite_ledger" ADD COLUMN "part" text DEFAULT 'all' NOT NULL;--> statement-breakpoint
ALTER TABLE "lite_ship_reviews" ADD COLUMN "source" text DEFAULT 'admin' NOT NULL;--> statement-breakpoint
ALTER TABLE "lite_ship_reviews" ADD COLUMN "reviewer_enc" text;--> statement-breakpoint
ALTER TABLE "lite_ships" ADD COLUMN "ari_ship_id" text;--> statement-breakpoint
ALTER TABLE "lite_ships" ADD COLUMN "ari_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "lite_ships" ADD COLUMN "ari_attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "lite_ships" ADD COLUMN "ari_next_attempt_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "lite_ships" ADD COLUMN "ari_error" text;--> statement-breakpoint
ALTER TABLE "lite_ships" ADD COLUMN "ari_flag" text;--> statement-breakpoint
ALTER TABLE "lite_ships" ADD COLUMN "ari_flag_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "lite_ships" ADD COLUMN "claimed_technical_seconds" integer;--> statement-breakpoint
ALTER TABLE "lite_ships" ADD COLUMN "approved_technical_seconds" integer;--> statement-breakpoint
ALTER TABLE "lite_ships" ADD COLUMN "business_reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "lite_ships" ADD COLUMN "business_reviewed_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "lite_ships" ADD COLUMN "business_paid_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "lite_ships" ADD CONSTRAINT "lite_ships_business_reviewed_by_user_id_users_id_fk" FOREIGN KEY ("business_reviewed_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "lite_ledger_part_paid_once" ON "lite_ledger" USING btree ("project_id","day","part");--> statement-breakpoint
CREATE INDEX "lite_ships_ari_due_idx" ON "lite_ships" USING btree ("ari_next_attempt_at") WHERE "lite_ships"."status" = 'submitted' AND "lite_ships"."ari_sent_at" IS NULL;--> statement-breakpoint
ALTER TABLE "lite_ledger" ADD CONSTRAINT "lite_ledger_part_valid" CHECK ("lite_ledger"."part" IN ('all', 'technical', 'business'));--> statement-breakpoint
ALTER TABLE "lite_ship_reviews" ADD CONSTRAINT "lite_ship_reviews_source_valid" CHECK ("lite_ship_reviews"."source" IN ('admin', 'ari'));--> statement-breakpoint
ALTER TABLE "lite_ship_reviews" ADD CONSTRAINT "lite_ship_reviews_admin_named" CHECK ("lite_ship_reviews"."source" <> 'admin' OR "lite_ship_reviews"."decided_by_user_id" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "lite_ships" ADD CONSTRAINT "lite_ships_business_review_recorded" CHECK (("lite_ships"."business_reviewed_at" IS NULL) = ("lite_ships"."business_reviewed_by_user_id" IS NULL));--> statement-breakpoint
ALTER TABLE "lite_ships" ADD CONSTRAINT "lite_ships_ari_seconds_nonneg" CHECK (coalesce("lite_ships"."claimed_technical_seconds", 0) >= 0 AND coalesce("lite_ships"."approved_technical_seconds", 0) >= 0);