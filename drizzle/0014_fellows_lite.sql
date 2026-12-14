CREATE TYPE "public"."lite_ship_decision" AS ENUM('approve', 'needs_changes', 'reject');--> statement-breakpoint
CREATE TYPE "public"."lite_ship_status" AS ENUM('draft', 'submitted', 'needs_changes', 'approved', 'rejected');--> statement-breakpoint
CREATE TABLE "lite_days" (
	"project_id" uuid NOT NULL,
	"day" date NOT NULL,
	"hackatime_seconds" integer DEFAULT 0 NOT NULL,
	"synced_at" timestamp with time zone,
	"ship_id" uuid,
	CONSTRAINT "lite_days_project_id_day_pk" PRIMARY KEY("project_id","day"),
	CONSTRAINT "lite_days_seconds_range" CHECK ("lite_days"."hackatime_seconds" >= 0 AND "lite_days"."hackatime_seconds" <= 90000)
);
--> statement-breakpoint
CREATE TABLE "lite_lapse_entries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"day" date NOT NULL,
	"url_enc" text NOT NULL,
	"url_key" text NOT NULL,
	"minutes" integer NOT NULL,
	"journal_enc" text NOT NULL,
	"struck_at" timestamp with time zone,
	"struck_by_user_id" uuid,
	"ship_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lite_lapse_entries_url_key_unique" UNIQUE("url_key"),
	CONSTRAINT "lite_lapse_minutes_range" CHECK ("lite_lapse_entries"."minutes" BETWEEN 1 AND 480),
	CONSTRAINT "lite_lapse_strike_recorded" CHECK (("lite_lapse_entries"."struck_at" IS NULL) = ("lite_lapse_entries"."struck_by_user_id" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "lite_ledger" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"ship_id" uuid NOT NULL,
	"day" date NOT NULL,
	"hackatime_seconds" integer NOT NULL,
	"lapse_seconds" integer NOT NULL,
	"rate" integer NOT NULL,
	"multiplier" integer NOT NULL,
	"coins" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lite_ledger_multiplier_range" CHECK ("lite_ledger"."multiplier" BETWEEN 100 AND 200),
	CONSTRAINT "lite_ledger_nonneg" CHECK ("lite_ledger"."hackatime_seconds" >= 0 AND "lite_ledger"."lapse_seconds" >= 0 AND "lite_ledger"."rate" >= 0 AND "lite_ledger"."coins" >= 0)
);
--> statement-breakpoint
CREATE TABLE "lite_participants" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"timezone" text NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lite_projects" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"name_enc" text NOT NULL,
	"description_enc" text NOT NULL,
	"hackatime_project_enc" text NOT NULL,
	"hackatime_id_enc" text NOT NULL,
	"hackatime_key" text NOT NULL,
	"hidden_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lite_projects_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "lite_rates" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"coins_per_hour" integer NOT NULL,
	"effective_at" timestamp with time zone DEFAULT now() NOT NULL,
	"set_by_user_id" uuid NOT NULL,
	CONSTRAINT "lite_rates_nonneg" CHECK ("lite_rates"."coins_per_hour" >= 0)
);
--> statement-breakpoint
CREATE TABLE "lite_ship_reviews" (
	"id" uuid PRIMARY KEY NOT NULL,
	"ship_id" uuid NOT NULL,
	"decision" "lite_ship_decision" NOT NULL,
	"message_enc" text,
	"justification_enc" text,
	"decided_by_user_id" uuid NOT NULL,
	"decided_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lite_ships" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"number" integer,
	"status" "lite_ship_status" DEFAULT 'draft' NOT NULL,
	"content_enc" text NOT NULL,
	"submitted_at" timestamp with time zone,
	"through_day" date,
	"message_enc" text,
	"justification_enc" text,
	"decided_by_user_id" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lite_ships_numbered_once_submitted" CHECK (("lite_ships"."status" = 'draft') = ("lite_ships"."number" IS NULL)),
	CONSTRAINT "lite_ships_number_positive" CHECK ("lite_ships"."number" IS NULL OR "lite_ships"."number" > 0)
);
--> statement-breakpoint
ALTER TABLE "lite_days" ADD CONSTRAINT "lite_days_project_id_lite_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."lite_projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lite_days" ADD CONSTRAINT "lite_days_ship_id_lite_ships_id_fk" FOREIGN KEY ("ship_id") REFERENCES "public"."lite_ships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lite_lapse_entries" ADD CONSTRAINT "lite_lapse_entries_project_id_lite_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."lite_projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lite_lapse_entries" ADD CONSTRAINT "lite_lapse_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lite_lapse_entries" ADD CONSTRAINT "lite_lapse_entries_struck_by_user_id_users_id_fk" FOREIGN KEY ("struck_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lite_lapse_entries" ADD CONSTRAINT "lite_lapse_entries_ship_id_lite_ships_id_fk" FOREIGN KEY ("ship_id") REFERENCES "public"."lite_ships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lite_ledger" ADD CONSTRAINT "lite_ledger_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lite_ledger" ADD CONSTRAINT "lite_ledger_project_id_lite_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."lite_projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lite_ledger" ADD CONSTRAINT "lite_ledger_ship_id_lite_ships_id_fk" FOREIGN KEY ("ship_id") REFERENCES "public"."lite_ships"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lite_participants" ADD CONSTRAINT "lite_participants_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lite_projects" ADD CONSTRAINT "lite_projects_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lite_rates" ADD CONSTRAINT "lite_rates_set_by_user_id_users_id_fk" FOREIGN KEY ("set_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lite_ship_reviews" ADD CONSTRAINT "lite_ship_reviews_ship_id_lite_ships_id_fk" FOREIGN KEY ("ship_id") REFERENCES "public"."lite_ships"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lite_ship_reviews" ADD CONSTRAINT "lite_ship_reviews_decided_by_user_id_users_id_fk" FOREIGN KEY ("decided_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lite_ships" ADD CONSTRAINT "lite_ships_project_id_lite_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."lite_projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lite_ships" ADD CONSTRAINT "lite_ships_decided_by_user_id_users_id_fk" FOREIGN KEY ("decided_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lite_days_ship_idx" ON "lite_days" USING btree ("ship_id");--> statement-breakpoint
CREATE INDEX "lite_lapse_project_day_idx" ON "lite_lapse_entries" USING btree ("project_id","day");--> statement-breakpoint
CREATE INDEX "lite_lapse_ship_idx" ON "lite_lapse_entries" USING btree ("ship_id");--> statement-breakpoint
CREATE UNIQUE INDEX "lite_ledger_day_paid_once" ON "lite_ledger" USING btree ("project_id","day");--> statement-breakpoint
CREATE INDEX "lite_ledger_user_idx" ON "lite_ledger" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "lite_ledger_ship_idx" ON "lite_ledger" USING btree ("ship_id");--> statement-breakpoint
CREATE UNIQUE INDEX "lite_projects_one_link_per_owner" ON "lite_projects" USING btree ("user_id","hackatime_key");--> statement-breakpoint
CREATE INDEX "lite_projects_user_idx" ON "lite_projects" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "lite_rates_effective_idx" ON "lite_rates" USING btree ("effective_at");--> statement-breakpoint
CREATE INDEX "lite_ship_reviews_ship_idx" ON "lite_ship_reviews" USING btree ("ship_id","decided_at");--> statement-breakpoint
CREATE UNIQUE INDEX "lite_ships_one_draft" ON "lite_ships" USING btree ("project_id") WHERE "lite_ships"."status" = 'draft';--> statement-breakpoint
CREATE UNIQUE INDEX "lite_ships_one_in_review" ON "lite_ships" USING btree ("project_id") WHERE "lite_ships"."status" IN ('submitted', 'needs_changes');--> statement-breakpoint
CREATE UNIQUE INDEX "lite_ships_number" ON "lite_ships" USING btree ("project_id","number");--> statement-breakpoint
CREATE INDEX "lite_ships_status_idx" ON "lite_ships" USING btree ("status","submitted_at");