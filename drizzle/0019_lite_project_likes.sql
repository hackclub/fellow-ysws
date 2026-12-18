CREATE TABLE "lite_project_likes" (
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lite_project_likes_project_id_user_id_pk" PRIMARY KEY("project_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "lite_project_likes" ADD CONSTRAINT "lite_project_likes_project_id_lite_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."lite_projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lite_project_likes" ADD CONSTRAINT "lite_project_likes_user_id_lite_participants_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."lite_participants"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lite_project_likes_user_idx" ON "lite_project_likes" USING btree ("user_id");