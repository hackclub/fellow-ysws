CREATE TABLE "lite_lapse_time" (
	"entry_id" uuid NOT NULL,
	"day" date NOT NULL,
	"seconds" integer NOT NULL,
	CONSTRAINT "lite_lapse_time_entry_id_day_pk" PRIMARY KEY("entry_id","day"),
	CONSTRAINT "lite_lapse_time_range" CHECK ("lite_lapse_time"."seconds" > 0 AND "lite_lapse_time"."seconds" <= 90000)
);
--> statement-breakpoint
ALTER TABLE "lite_lapse_entries" ALTER COLUMN "url_enc" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "lite_lapse_entries" ALTER COLUMN "url_key" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "lite_lapse_entries" ALTER COLUMN "minutes" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "lite_days" ADD COLUMN "lapse_seconds" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "lite_lapse_entries" ADD COLUMN "kind" text DEFAULT 'business' NOT NULL;--> statement-breakpoint
ALTER TABLE "lite_lapse_entries" ADD COLUMN "kind_set_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "lite_lapse_entries" ADD COLUMN "kind_set_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "lite_lapse_time" ADD CONSTRAINT "lite_lapse_time_entry_id_lite_lapse_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."lite_lapse_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lite_lapse_entries" ADD CONSTRAINT "lite_lapse_entries_kind_set_by_user_id_users_id_fk" FOREIGN KEY ("kind_set_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lite_days" ADD CONSTRAINT "lite_days_lapse_range" CHECK ("lite_days"."lapse_seconds" >= 0 AND "lite_days"."lapse_seconds" <= "lite_days"."hackatime_seconds");--> statement-breakpoint
ALTER TABLE "lite_lapse_entries" ADD CONSTRAINT "lite_lapse_kind_valid" CHECK ("lite_lapse_entries"."kind" IN ('business', 'technical'));--> statement-breakpoint
ALTER TABLE "lite_lapse_entries" ADD CONSTRAINT "lite_lapse_kind_recorded" CHECK (("lite_lapse_entries"."kind_set_at" IS NULL) = ("lite_lapse_entries"."kind_set_by_user_id" IS NULL));--> statement-breakpoint
ALTER TABLE "lite_lapse_entries" ADD CONSTRAINT "lite_lapse_link_whole" CHECK (("lite_lapse_entries"."url_enc" IS NULL) = ("lite_lapse_entries"."url_key" IS NULL));