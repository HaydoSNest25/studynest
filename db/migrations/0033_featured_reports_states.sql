CREATE TYPE "public"."feature_status" AS ENUM('pending', 'paid', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."listing_report_reason" AS ENUM('inaccurate', 'not_available', 'scam', 'unsafe', 'discrimination', 'offensive', 'other');--> statement-breakpoint
CREATE TYPE "public"."listing_report_status" AS ENUM('open', 'actioned', 'dismissed');--> statement-breakpoint
CREATE TYPE "public"."price_setting_key" AS ENUM('featured_week_price_cents');--> statement-breakpoint
CREATE TABLE "listing_features" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"listing_id" bigint NOT NULL,
	"host_id" text NOT NULL,
	"weeks" integer NOT NULL,
	"week_price_cents" integer NOT NULL,
	"amount_cents" integer NOT NULL,
	"status" "feature_status" DEFAULT 'pending' NOT NULL,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"checkout_session_id" text,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "listing_features_weeks" CHECK ("listing_features"."weeks" in (1, 2, 4)),
	CONSTRAINT "listing_features_amount" CHECK ("listing_features"."amount_cents" = "listing_features"."week_price_cents" * "listing_features"."weeks" and "listing_features"."amount_cents" > 0),
	CONSTRAINT "listing_features_paid_dates" CHECK ("listing_features"."status" <> 'paid' or ("listing_features"."starts_at" is not null and "listing_features"."ends_at" > "listing_features"."starts_at"))
);
--> statement-breakpoint
CREATE TABLE "listing_reports" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"listing_id" bigint NOT NULL,
	"reporter_id" text,
	"reason" "listing_report_reason" NOT NULL,
	"details" text,
	"status" "listing_report_status" DEFAULT 'open' NOT NULL,
	"outcome" text,
	"reviewed_by" text,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "listing_reports_details_length" CHECK (length(coalesce("listing_reports"."details", '')) <= 1000),
	CONSTRAINT "listing_reports_outcome_length" CHECK (length(coalesce("listing_reports"."outcome", '')) <= 1000)
);
--> statement-breakpoint
CREATE TABLE "price_settings" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"key" "price_setting_key" NOT NULL,
	"value_cents" integer NOT NULL,
	"effective_from" timestamp with time zone NOT NULL,
	"reason" text NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "price_settings_value_range" CHECK ("price_settings"."value_cents" between 0 and 100000),
	CONSTRAINT "price_settings_reason_present" CHECK (length(trim("price_settings"."reason")) > 0)
);
--> statement-breakpoint
ALTER TABLE "bookings" DROP CONSTRAINT "bookings_short_stay_registered";--> statement-breakpoint
ALTER TABLE "listings" DROP CONSTRAINT "listings_stra_format";--> statement-breakpoint
ALTER TABLE "listing_features" ADD CONSTRAINT "listing_features_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listing_features" ADD CONSTRAINT "listing_features_host_id_users_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listing_reports" ADD CONSTRAINT "listing_reports_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listing_reports" ADD CONSTRAINT "listing_reports_reporter_id_users_id_fk" FOREIGN KEY ("reporter_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listing_reports" ADD CONSTRAINT "listing_reports_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_settings" ADD CONSTRAINT "price_settings_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "listing_features_live_idx" ON "listing_features" USING btree ("status","ends_at");--> statement-breakpoint
CREATE INDEX "listing_features_listing_idx" ON "listing_features" USING btree ("listing_id");--> statement-breakpoint
CREATE INDEX "listing_reports_status_idx" ON "listing_reports" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "listing_reports_open_uq" ON "listing_reports" USING btree ("listing_id","reporter_id") WHERE "listing_reports"."status" = 'open';--> statement-breakpoint
CREATE UNIQUE INDEX "price_settings_key_effective_uq" ON "price_settings" USING btree ("key","effective_from");--> statement-breakpoint
ALTER TABLE "listings" ADD CONSTRAINT "listings_stra_format" CHECK ("listings"."stra_number" is null or "listings"."stra_number" ~ '^[A-Z0-9][A-Z0-9-]{3,39}$');--> statement-breakpoint
-- Prices are history: a change is a new row (same rule as commercial and platform settings).
CREATE TRIGGER price_settings_append_only
  BEFORE UPDATE OR DELETE ON price_settings
  FOR EACH ROW EXECUTE FUNCTION prevent_history_change();
