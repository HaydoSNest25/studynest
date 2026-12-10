-- A value added with ADD VALUE can't be used in the same transaction, and we seed it
-- below, so the type is rebuilt instead (same values plus the new ones).
ALTER TYPE "public"."platform_setting_key" RENAME TO "platform_setting_key_old";--> statement-breakpoint
CREATE TYPE "public"."platform_setting_key" AS ENUM('max_student_rooms_per_host', 'gst_registered', 'affordability_max_rent_percent', 'auto_approve_rooms', 'auto_approve_spot_check_percent');--> statement-breakpoint
ALTER TABLE "platform_settings" ALTER COLUMN "key" TYPE "public"."platform_setting_key" USING "key"::text::"public"."platform_setting_key";--> statement-breakpoint
DROP TYPE "public"."platform_setting_key_old";--> statement-breakpoint
ALTER TABLE "listings" ADD COLUMN "auto_approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "listings" ADD COLUMN "spot_check_pending" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Agreed with Hayden 11 Dec 2026 (D-028): rooms from approved hosts go live by themselves
-- when every check passes; staff spot-check 1 in 10.
INSERT INTO platform_settings (key, value, effective_from, reason) VALUES
  ('auto_approve_rooms', 1, '2026-12-11T00:00:00+11:00', 'Agreed with Hayden 11 Dec 2026 (D-028)'),
  ('auto_approve_spot_check_percent', 10, '2026-12-11T00:00:00+11:00', 'Agreed with Hayden 11 Dec 2026 (D-028)');
