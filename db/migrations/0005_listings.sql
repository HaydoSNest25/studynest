CREATE TYPE "public"."accommodation_type" AS ENUM('room_in_home', 'granny_flat', 'self_contained');--> statement-breakpoint
CREATE TYPE "public"."bathroom_type" AS ENUM('ensuite', 'private', 'shared');--> statement-breakpoint
CREATE TYPE "public"."furnishing" AS ENUM('furnished', 'partly_furnished', 'unfurnished');--> statement-breakpoint
CREATE TYPE "public"."kitchen_access" AS ENUM('full', 'shared', 'own_kitchen', 'limited');--> statement-breakpoint
CREATE TYPE "public"."listing_status" AS ENUM('draft', 'submitted', 'changes_requested', 'approved', 'paused', 'rejected', 'archived');--> statement-breakpoint
CREATE TYPE "public"."parking_type" AS ENUM('off_street', 'street', 'none');--> statement-breakpoint
CREATE TYPE "public"."platform_setting_key" AS ENUM('max_student_rooms_per_host');--> statement-breakpoint
CREATE TABLE "listings" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"host_id" text NOT NULL,
	"status" "listing_status" DEFAULT 'draft' NOT NULL,
	"accommodation_type" "accommodation_type",
	"title" text,
	"description" text,
	"street_address" text,
	"suburb" text,
	"town" text,
	"postcode" text,
	"student_places" integer DEFAULT 1 NOT NULL,
	"weekly_price_cents" integer,
	"bills_included" boolean,
	"other_charges" text,
	"furnishing" "furnishing",
	"bathroom" "bathroom_type",
	"kitchen" "kitchen_access",
	"laundry" boolean,
	"internet" boolean,
	"parking" "parking_type",
	"available_from" date,
	"available_to" date,
	"min_weeks" integer,
	"max_weeks" integer,
	"pets_allowed" boolean,
	"smoking_allowed" boolean,
	"house_rules" text,
	"accessibility" text,
	"nearby" text,
	"submitted_at" timestamp with time zone,
	"reviewed_at" timestamp with time zone,
	"reviewed_by" text,
	"review_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "listings_places_range" CHECK ("listings"."student_places" between 1 and 10),
	CONSTRAINT "listings_price_range" CHECK ("listings"."weekly_price_cents" is null or "listings"."weekly_price_cents" between 5000 and 200000),
	CONSTRAINT "listings_weeks_range" CHECK (("listings"."min_weeks" is null or "listings"."min_weeks" between 1 and 104) and ("listings"."max_weeks" is null or "listings"."max_weeks" between 1 and 104)),
	CONSTRAINT "listings_description_length" CHECK (length(coalesce("listings"."description", '')) <= 4000)
);
--> statement-breakpoint
CREATE TABLE "platform_settings" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"key" "platform_setting_key" NOT NULL,
	"value" integer NOT NULL,
	"effective_from" timestamp with time zone NOT NULL,
	"reason" text NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "platform_settings_value_range" CHECK ("platform_settings"."value" between 0 and 1000),
	CONSTRAINT "platform_settings_reason_present" CHECK (length(trim("platform_settings"."reason")) > 0)
);
--> statement-breakpoint
ALTER TABLE "listings" ADD CONSTRAINT "listings_host_id_users_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listings" ADD CONSTRAINT "listings_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "listings_host_idx" ON "listings" USING btree ("host_id");--> statement-breakpoint
CREATE INDEX "listings_status_idx" ON "listings" USING btree ("status","submitted_at");--> statement-breakpoint
CREATE INDEX "listings_town_idx" ON "listings" USING btree ("town");--> statement-breakpoint
CREATE UNIQUE INDEX "platform_settings_key_effective_uq" ON "platform_settings" USING btree ("key","effective_from");--> statement-breakpoint
CREATE TRIGGER platform_settings_append_only
  BEFORE UPDATE OR DELETE ON platform_settings
  FOR EACH ROW EXECUTE FUNCTION prevent_history_change();
--> statement-breakpoint
-- At most 4 student places per host: 5+ unrelated residents can make a home a
-- registrable boarding house in NSW (compliance checklist, 10 Dec 2026).
INSERT INTO platform_settings (key, value, effective_from, reason) VALUES
  ('max_student_rooms_per_host', 4, '2026-12-10T00:00:00Z', 'Stay under the NSW boarding house threshold (5+ residents)');
