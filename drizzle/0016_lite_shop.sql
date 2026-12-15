CREATE TYPE "public"."lite_shop_order_status" AS ENUM('waiting', 'fulfilled', 'refunded');--> statement-breakpoint
CREATE TABLE "lite_shop_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"image_key" text,
	"price" integer NOT NULL,
	"stock" integer,
	"on_sale" boolean DEFAULT true NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lite_shop_items_price_positive" CHECK ("lite_shop_items"."price" > 0),
	CONSTRAINT "lite_shop_items_stock_nonneg" CHECK ("lite_shop_items"."stock" IS NULL OR "lite_shop_items"."stock" >= 0)
);
--> statement-breakpoint
CREATE TABLE "lite_shop_orders" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"item_name" text NOT NULL,
	"price" integer NOT NULL,
	"address_enc" text NOT NULL,
	"status" "lite_shop_order_status" DEFAULT 'waiting' NOT NULL,
	"checkout_token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"fulfilled_at" timestamp with time zone,
	"fulfilled_by_user_id" uuid,
	"refunded_at" timestamp with time zone,
	"refunded_by_user_id" uuid,
	CONSTRAINT "lite_shop_orders_checkout_token_unique" UNIQUE("checkout_token"),
	CONSTRAINT "lite_shop_orders_price_positive" CHECK ("lite_shop_orders"."price" > 0),
	CONSTRAINT "lite_shop_orders_fulfilled_recorded" CHECK (("lite_shop_orders"."fulfilled_at" IS NULL) = ("lite_shop_orders"."fulfilled_by_user_id" IS NULL)),
	CONSTRAINT "lite_shop_orders_refund_recorded" CHECK (("lite_shop_orders"."status" = 'refunded') = ("lite_shop_orders"."refunded_at" IS NOT NULL) AND ("lite_shop_orders"."refunded_at" IS NULL) = ("lite_shop_orders"."refunded_by_user_id" IS NULL)),
	CONSTRAINT "lite_shop_orders_fulfilled_has_date" CHECK ("lite_shop_orders"."status" <> 'fulfilled' OR "lite_shop_orders"."fulfilled_at" IS NOT NULL),
	CONSTRAINT "lite_shop_orders_waiting_untouched" CHECK ("lite_shop_orders"."status" <> 'waiting' OR "lite_shop_orders"."fulfilled_at" IS NULL)
);
--> statement-breakpoint
ALTER TABLE "lite_shop_items" ADD CONSTRAINT "lite_shop_items_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lite_shop_orders" ADD CONSTRAINT "lite_shop_orders_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lite_shop_orders" ADD CONSTRAINT "lite_shop_orders_item_id_lite_shop_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."lite_shop_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lite_shop_orders" ADD CONSTRAINT "lite_shop_orders_fulfilled_by_user_id_users_id_fk" FOREIGN KEY ("fulfilled_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lite_shop_orders" ADD CONSTRAINT "lite_shop_orders_refunded_by_user_id_users_id_fk" FOREIGN KEY ("refunded_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lite_shop_items_on_sale_idx" ON "lite_shop_items" USING btree ("on_sale","created_at");--> statement-breakpoint
CREATE INDEX "lite_shop_orders_user_idx" ON "lite_shop_orders" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "lite_shop_orders_status_idx" ON "lite_shop_orders" USING btree ("status","created_at");