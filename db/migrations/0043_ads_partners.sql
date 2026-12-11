CREATE TYPE "public"."ad_slot" AS ENUM('home', 'search', 'student_home');--> statement-breakpoint
CREATE TYPE "public"."ad_status" AS ENUM('draft', 'live', 'paused', 'ended');--> statement-breakpoint
CREATE TYPE "public"."partner_category" AS ENUM('moving', 'insurance', 'internet', 'furniture', 'banking', 'travel', 'study', 'other');--> statement-breakpoint
CREATE TYPE "public"."partner_status" AS ENUM('proposed', 'active', 'paused');--> statement-breakpoint
ALTER TYPE "public"."staff_permission" ADD VALUE 'marketing';--> statement-breakpoint
CREATE TABLE "ad_campaigns" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"slot" "ad_slot" NOT NULL,
	"advertiser" text NOT NULL,
	"headline" text NOT NULL,
	"body" text NOT NULL,
	"cta" text NOT NULL,
	"url" text NOT NULL,
	"status" "ad_status" DEFAULT 'draft' NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"price_cents" integer,
	"notes" text,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ad_campaigns_dates" CHECK ("ad_campaigns"."ends_on" >= "ad_campaigns"."starts_on"),
	CONSTRAINT "ad_campaigns_https" CHECK ("ad_campaigns"."url" like 'https://%'),
	CONSTRAINT "ad_campaigns_price" CHECK ("ad_campaigns"."price_cents" is null or "ad_campaigns"."price_cents" >= 0)
);
--> statement-breakpoint
CREATE TABLE "ad_daily_stats" (
	"campaign_id" bigint NOT NULL,
	"day" date NOT NULL,
	"views" integer DEFAULT 0 NOT NULL,
	"clicks" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ad_slots" (
	"slot" "ad_slot" PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "partner_daily_clicks" (
	"partner_id" bigint NOT NULL,
	"day" date NOT NULL,
	"clicks" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "partner_links" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"partner" text NOT NULL,
	"category" "partner_category" NOT NULL,
	"blurb" text NOT NULL,
	"url" text NOT NULL,
	"deal_note" text,
	"status" "partner_status" DEFAULT 'proposed' NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "partner_links_slug_unique" UNIQUE("slug"),
	CONSTRAINT "partner_links_https" CHECK ("partner_links"."url" like 'https://%')
);
--> statement-breakpoint
ALTER TABLE "ad_campaigns" ADD CONSTRAINT "ad_campaigns_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad_daily_stats" ADD CONSTRAINT "ad_daily_stats_campaign_id_ad_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."ad_campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad_slots" ADD CONSTRAINT "ad_slots_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_daily_clicks" ADD CONSTRAINT "partner_daily_clicks_partner_id_partner_links_id_fk" FOREIGN KEY ("partner_id") REFERENCES "public"."partner_links"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "partner_links" ADD CONSTRAINT "partner_links_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ad_campaigns_slot_idx" ON "ad_campaigns" USING btree ("slot","status");--> statement-breakpoint
CREATE UNIQUE INDEX "ad_daily_stats_uq" ON "ad_daily_stats" USING btree ("campaign_id","day");--> statement-breakpoint
CREATE UNIQUE INDEX "partner_daily_clicks_uq" ON "partner_daily_clicks" USING btree ("partner_id","day");--> statement-breakpoint
CREATE INDEX "partner_links_status_idx" ON "partner_links" USING btree ("status");--> statement-breakpoint
INSERT INTO "ad_slots" ("slot", "enabled") VALUES ('home', false), ('search', false), ('student_home', false) ON CONFLICT DO NOTHING;
