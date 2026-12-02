CREATE TYPE "public"."ship_decision" AS ENUM('approve', 'needs_changes', 'reject');--> statement-breakpoint
CREATE TYPE "public"."ship_status" AS ENUM('draft', 'submitted', 'needs_changes', 'approved', 'rejected');--> statement-breakpoint
CREATE TABLE "ship_contributions" (
	"ship_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"project_enc" text NOT NULL,
	"hackatime_id_enc" text NOT NULL,
	"logged_seconds" integer NOT NULL,
	"claimed_seconds" integer NOT NULL,
	"put_in_seconds" integer DEFAULT 0 NOT NULL,
	"read_at" timestamp with time zone NOT NULL,
	"airtable_record_id" text,
	"airtable_synced_at" timestamp with time zone,
	CONSTRAINT "ship_contributions_ship_id_user_id_pk" PRIMARY KEY("ship_id","user_id"),
	CONSTRAINT "ship_contributions_hours" CHECK ("ship_contributions"."logged_seconds" >= 0 AND "ship_contributions"."claimed_seconds" >= 0 AND "ship_contributions"."put_in_seconds" >= 0
        AND "ship_contributions"."put_in_seconds" <= greatest("ship_contributions"."logged_seconds" - "ship_contributions"."claimed_seconds", 0))
);
--> statement-breakpoint
CREATE TABLE "ship_reviews" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ship_id" uuid NOT NULL,
	"decision" "ship_decision" NOT NULL,
	"message_enc" text,
	"justification_enc" text,
	"decided_by_user_id" uuid NOT NULL,
	"decided_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ship_reviews_decision_recorded" CHECK (("ship_reviews"."decision" = 'approve' AND "ship_reviews"."justification_enc" IS NOT NULL)
        OR ("ship_reviews"."decision" IN ('needs_changes', 'reject') AND "ship_reviews"."message_enc" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "ships" (
	"id" uuid PRIMARY KEY NOT NULL,
	"application_id" uuid NOT NULL,
	"number" integer,
	"status" "ship_status" DEFAULT 'draft' NOT NULL,
	"content_enc" text NOT NULL,
	"saved_at" timestamp with time zone NOT NULL,
	"submitted_at" timestamp with time zone,
	"reviewed_at" timestamp with time zone,
	"reviewed_by_user_id" uuid,
	"message_enc" text,
	"justification_enc" text,
	"message_seen_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ships_numbered" CHECK (("ships"."status" = 'draft') = ("ships"."number" IS NULL)),
	CONSTRAINT "ships_submitted_recorded" CHECK (("ships"."status" = 'draft') = ("ships"."submitted_at" IS NULL)),
	CONSTRAINT "ships_review_recorded" CHECK (("ships"."reviewed_at" IS NULL) = ("ships"."reviewed_by_user_id" IS NULL)
        AND ("ships"."status" NOT IN ('approved', 'needs_changes', 'rejected') OR "ships"."reviewed_at" IS NOT NULL)),
	CONSTRAINT "ships_approved_justified" CHECK ("ships"."status" <> 'approved' OR "ships"."justification_enc" IS NOT NULL),
	CONSTRAINT "ships_message_recorded" CHECK ("ships"."status" NOT IN ('needs_changes', 'rejected') OR "ships"."message_enc" IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE "ship_contributions" ADD CONSTRAINT "ship_contributions_ship_id_ships_id_fk" FOREIGN KEY ("ship_id") REFERENCES "public"."ships"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ship_contributions" ADD CONSTRAINT "ship_contributions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ship_reviews" ADD CONSTRAINT "ship_reviews_ship_id_ships_id_fk" FOREIGN KEY ("ship_id") REFERENCES "public"."ships"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ship_reviews" ADD CONSTRAINT "ship_reviews_decided_by_user_id_users_id_fk" FOREIGN KEY ("decided_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ships" ADD CONSTRAINT "ships_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ships" ADD CONSTRAINT "ships_reviewed_by_user_id_users_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ship_contributions_user_idx" ON "ship_contributions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "ship_reviews_ship_idx" ON "ship_reviews" USING btree ("ship_id","decided_at");--> statement-breakpoint
CREATE INDEX "ships_status_idx" ON "ships" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "ships_number_per_application" ON "ships" USING btree ("application_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "ships_one_draft" ON "ships" USING btree ("application_id") WHERE "ships"."status" = 'draft';--> statement-breakpoint
CREATE UNIQUE INDEX "ships_one_in_review" ON "ships" USING btree ("application_id") WHERE "ships"."status" IN ('submitted', 'needs_changes');--> statement-breakpoint
-- Submitted ships are permanent (hand-written; drizzle-kit doesn't generate triggers).
-- Fixing a ship by hand means a deliberate migration that drops these triggers first.
CREATE FUNCTION ships_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN
      RAISE EXCEPTION 'ship % is %, and submitted ships can''t be deleted', OLD.id, OLD.status USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.application_id IS DISTINCT FROM OLD.application_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'a ship can''t move to another application' USING ERRCODE = 'restrict_violation';
  END IF;
  IF OLD.number IS NOT NULL AND NEW.number IS DISTINCT FROM OLD.number THEN
    RAISE EXCEPTION 'ship % keeps its number', OLD.id USING ERRCODE = 'restrict_violation';
  END IF;
  IF OLD.status IN ('approved', 'rejected') THEN
    -- Final: only the outreach "seen" marker may change.
    IF (NEW.status, NEW.content_enc, NEW.saved_at, NEW.submitted_at, NEW.reviewed_at, NEW.reviewed_by_user_id,
        NEW.message_enc, NEW.justification_enc)
       IS DISTINCT FROM
       (OLD.status, OLD.content_enc, OLD.saved_at, OLD.submitted_at, OLD.reviewed_at, OLD.reviewed_by_user_id,
        OLD.message_enc, OLD.justification_enc) THEN
      RAISE EXCEPTION 'ship % is % and can''t change', OLD.id, OLD.status USING ERRCODE = 'restrict_violation';
    END IF;
  ELSIF OLD.status = 'submitted' THEN
    -- Under review: only a review may change it, never its content.
    IF NEW.content_enc IS DISTINCT FROM OLD.content_enc OR NEW.saved_at IS DISTINCT FROM OLD.saved_at
       OR NEW.submitted_at IS DISTINCT FROM OLD.submitted_at THEN
      RAISE EXCEPTION 'ship % is under review and can''t change', OLD.id USING ERRCODE = 'restrict_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER ships_guard BEFORE UPDATE OR DELETE ON ships FOR EACH ROW EXECUTE FUNCTION ships_guard();--> statement-breakpoint
CREATE FUNCTION ship_contributions_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  s ship_status;
BEGIN
  SELECT status INTO s FROM ships WHERE id = CASE WHEN TG_OP = 'INSERT' THEN NEW.ship_id ELSE OLD.ship_id END;
  IF TG_OP = 'DELETE' THEN
    IF s IS DISTINCT FROM 'draft' THEN
      RAISE EXCEPTION 'hours on a submitted ship can''t be deleted' USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF s NOT IN ('draft', 'needs_changes') THEN
      RAISE EXCEPTION 'hours can only be added to a draft or a ship that needs changes' USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.ship_id IS DISTINCT FROM OLD.ship_id OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'hours can''t move to another ship or person' USING ERRCODE = 'restrict_violation';
  END IF;
  IF s NOT IN ('draft', 'needs_changes') THEN
    -- Frozen: only the Airtable record columns may change (sync and resync).
    IF (NEW.project_enc, NEW.hackatime_id_enc, NEW.logged_seconds, NEW.claimed_seconds, NEW.put_in_seconds, NEW.read_at)
       IS DISTINCT FROM
       (OLD.project_enc, OLD.hackatime_id_enc, OLD.logged_seconds, OLD.claimed_seconds, OLD.put_in_seconds, OLD.read_at) THEN
      RAISE EXCEPTION 'hours on a submitted ship can''t change' USING ERRCODE = 'restrict_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER ship_contributions_guard BEFORE INSERT OR UPDATE OR DELETE ON ship_contributions FOR EACH ROW EXECUTE FUNCTION ship_contributions_guard();--> statement-breakpoint
CREATE FUNCTION ship_reviews_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'ship reviews are permanent' USING ERRCODE = 'restrict_violation';
END $$;--> statement-breakpoint
CREATE TRIGGER ship_reviews_guard BEFORE UPDATE OR DELETE ON ship_reviews FOR EACH ROW EXECUTE FUNCTION ship_reviews_guard();
