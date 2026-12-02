CREATE TYPE "public"."prototype_decision" AS ENUM('approve', 'needs_changes');--> statement-breakpoint
CREATE TYPE "public"."prototype_status" AS ENUM('draft', 'submitted', 'needs_changes', 'approved');--> statement-breakpoint
CREATE TABLE "prototype_reviews" (
	"id" uuid PRIMARY KEY NOT NULL,
	"prototype_id" uuid NOT NULL,
	"decision" "prototype_decision" NOT NULL,
	"note_enc" text,
	"justification_enc" text,
	"decided_by_user_id" uuid NOT NULL,
	"decided_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "prototype_reviews_decision_recorded" CHECK (("prototype_reviews"."decision" = 'approve' AND "prototype_reviews"."justification_enc" IS NOT NULL) OR ("prototype_reviews"."decision" = 'needs_changes' AND "prototype_reviews"."note_enc" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "prototypes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"application_id" uuid NOT NULL,
	"status" "prototype_status" DEFAULT 'draft' NOT NULL,
	"content_enc" text NOT NULL,
	"hackatime_id_enc" text NOT NULL,
	"logged_seconds" integer NOT NULL,
	"overlap_seconds" integer DEFAULT 0 NOT NULL,
	"credited_seconds" integer NOT NULL,
	"saved_at" timestamp with time zone NOT NULL,
	"submitted_at" timestamp with time zone,
	"reviewed_at" timestamp with time zone,
	"reviewed_by_user_id" uuid,
	"note_enc" text,
	"justification_enc" text,
	"airtable_record_id" text,
	"airtable_synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "prototypes_application_id_unique" UNIQUE("application_id"),
	CONSTRAINT "prototypes_hours" CHECK ("prototypes"."logged_seconds" >= 0 AND "prototypes"."overlap_seconds" >= 0 AND "prototypes"."overlap_seconds" <= "prototypes"."logged_seconds" AND "prototypes"."credited_seconds" = "prototypes"."logged_seconds" - "prototypes"."overlap_seconds"),
	CONSTRAINT "prototypes_submitted_recorded" CHECK ("prototypes"."status" = 'draft' OR "prototypes"."submitted_at" IS NOT NULL),
	CONSTRAINT "prototypes_review_recorded" CHECK (("prototypes"."reviewed_at" IS NULL) = ("prototypes"."reviewed_by_user_id" IS NULL)
        AND ("prototypes"."status" NOT IN ('approved', 'needs_changes') OR "prototypes"."reviewed_at" IS NOT NULL)),
	CONSTRAINT "prototypes_approved_justified" CHECK ("prototypes"."status" <> 'approved' OR "prototypes"."justification_enc" IS NOT NULL),
	CONSTRAINT "prototypes_changes_noted" CHECK ("prototypes"."status" <> 'needs_changes' OR "prototypes"."note_enc" IS NOT NULL),
	CONSTRAINT "prototypes_synced_approved" CHECK ("prototypes"."airtable_record_id" IS NULL OR "prototypes"."status" = 'approved')
);
--> statement-breakpoint
ALTER TABLE "prototype_reviews" ADD CONSTRAINT "prototype_reviews_prototype_id_prototypes_id_fk" FOREIGN KEY ("prototype_id") REFERENCES "public"."prototypes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prototype_reviews" ADD CONSTRAINT "prototype_reviews_decided_by_user_id_users_id_fk" FOREIGN KEY ("decided_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prototypes" ADD CONSTRAINT "prototypes_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prototypes" ADD CONSTRAINT "prototypes_reviewed_by_user_id_users_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "prototype_reviews_prototype_idx" ON "prototype_reviews" USING btree ("prototype_id","decided_at");--> statement-breakpoint
CREATE INDEX "prototypes_status_idx" ON "prototypes" USING btree ("status");