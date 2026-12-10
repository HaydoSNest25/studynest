ALTER TABLE "listings" ADD COLUMN "confirmed_at" timestamp with time zone;--> statement-breakpoint
-- Listings already live count as confirmed when they were last approved.
UPDATE "listings" SET "confirmed_at" = coalesce("reviewed_at", "updated_at") WHERE "status" IN ('approved', 'paused');
