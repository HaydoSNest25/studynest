ALTER TYPE "public"."platform_setting_key" RENAME TO "platform_setting_key_old";--> statement-breakpoint
CREATE TYPE "public"."platform_setting_key" AS ENUM('max_student_rooms_per_host', 'gst_registered', 'affordability_max_rent_percent', 'auto_approve_rooms', 'auto_approve_spot_check_percent', 'max_student_rooms_vic', 'max_student_rooms_qld', 'max_student_rooms_sa', 'max_student_rooms_wa', 'max_student_rooms_tas', 'max_student_rooms_act', 'max_student_rooms_nt');--> statement-breakpoint
ALTER TABLE "platform_settings" ALTER COLUMN "key" TYPE "public"."platform_setting_key" USING "key"::text::"public"."platform_setting_key";--> statement-breakpoint
DROP TYPE "public"."platform_setting_key_old";--> statement-breakpoint
ALTER TYPE "public"."property_proof_type" ADD VALUE 'business_registration';--> statement-breakpoint
ALTER TYPE "public"."property_proof_type" ADD VALUE 'organisation_authority';--> statement-breakpoint
CREATE TABLE "page_views" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"day" date NOT NULL,
	"visitor" text NOT NULL,
	"path" text NOT NULL,
	"referrer" text,
	"source" text,
	"device" text NOT NULL,
	"lang" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "page_views_sizes" CHECK (length("page_views"."visitor") = 16 and length("page_views"."path") <= 200 and coalesce(length("page_views"."referrer"), 0) <= 120 and coalesce(length("page_views"."source"), 0) <= 60),
	CONSTRAINT "page_views_device" CHECK ("page_views"."device" in ('mobile', 'tablet', 'desktop'))
);
--> statement-breakpoint
CREATE TABLE "staff_presence" (
	"user_id" text PRIMARY KEY NOT NULL,
	"seen_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "host_profiles" ADD COLUMN "organisation_abn" text;--> statement-breakpoint
ALTER TABLE "staff_presence" ADD CONSTRAINT "staff_presence_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "page_views_day_idx" ON "page_views" USING btree ("day","visitor");--> statement-breakpoint
ALTER TABLE "host_profiles" ADD CONSTRAINT "host_profiles_org_abn" CHECK ("host_profiles"."organisation_abn" is null or "host_profiles"."organisation_abn" ~ '^[0-9]{11}$');
--> statement-breakpoint
-- Per-state student places per private host (D-071, Hayden 12 Dec 2026). Until a lawyer confirms:
-- VIC 4+ people renting rooms is a rooming house; SA 2+ rooms is a rooming house.
INSERT INTO platform_settings (key, value, effective_from, reason) VALUES
  ('max_student_rooms_vic', 3, '2026-12-12T00:00:00Z', 'Stay under the Victorian rooming house threshold (4+ people)'),
  ('max_student_rooms_qld', 4, '2026-12-12T00:00:00Z', 'Same as NSW until legal advice'),
  ('max_student_rooms_sa', 1, '2026-12-12T00:00:00Z', 'SA: 2+ rooms for rent is a rooming house'),
  ('max_student_rooms_wa', 4, '2026-12-12T00:00:00Z', 'Same as NSW until legal advice'),
  ('max_student_rooms_tas', 4, '2026-12-12T00:00:00Z', 'Same as NSW until legal advice'),
  ('max_student_rooms_act', 4, '2026-12-12T00:00:00Z', 'Same as NSW until legal advice'),
  ('max_student_rooms_nt', 4, '2026-12-12T00:00:00Z', 'Same as NSW until legal advice');
