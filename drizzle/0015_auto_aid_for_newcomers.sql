CREATE TYPE "public"."aid_basis" AS ENUM('automatic', 'self_reported');--> statement-breakpoint
ALTER TABLE "application_members" ADD COLUMN "newcomer" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "aid_basis" "aid_basis";--> statement-breakpoint
-- Every aid application so far was requested by the founder.
UPDATE "applications" SET "aid_basis" = 'self_reported' WHERE "kind" = 'aid';--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "newcomer" boolean;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "newcomer_checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_aid_basis_matches_kind" CHECK (("applications"."kind" = 'aid') = ("applications"."aid_basis" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_newcomer_checked" CHECK (("users"."newcomer" IS NULL) = ("users"."newcomer_checked_at" IS NULL));