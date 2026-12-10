ALTER TABLE "listings" ADD COLUMN "latitude" double precision;--> statement-breakpoint
ALTER TABLE "listings" ADD COLUMN "longitude" double precision;--> statement-breakpoint
ALTER TABLE "listings" ADD COLUMN "geocoded_address" text;--> statement-breakpoint
ALTER TABLE "listings" ADD COLUMN "geocoded_at" timestamp with time zone;