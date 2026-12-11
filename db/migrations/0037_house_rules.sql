ALTER TABLE "listings" ADD COLUMN "quiet_from" text;--> statement-breakpoint
ALTER TABLE "listings" ADD COLUMN "quiet_to" text;--> statement-breakpoint
ALTER TABLE "listings" ADD COLUMN "guests" text;--> statement-breakpoint
ALTER TABLE "listings" ADD COLUMN "curfew" text;--> statement-breakpoint
ALTER TABLE "listings" ADD CONSTRAINT "listings_guests_values" CHECK ("listings"."guests" is null or "listings"."guests" in ('none', 'daytime', 'overnight_notice', 'overnight_ok'));--> statement-breakpoint
ALTER TABLE "listings" ADD CONSTRAINT "listings_times_format" CHECK (coalesce("listings"."quiet_from", '00:00') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and coalesce("listings"."quiet_to", '00:00') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and coalesce("listings"."curfew", '00:00') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');--> statement-breakpoint
ALTER TABLE "listings" ADD CONSTRAINT "listings_curfew_lodgers_only" CHECK ("listings"."curfew" is null or "listings"."accommodation_type" = 'room_in_home');