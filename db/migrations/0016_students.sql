CREATE TYPE "public"."daily_rhythm" AS ENUM('early', 'late', 'mixed');--> statement-breakpoint
CREATE TYPE "public"."home_vibe" AS ENUM('quiet', 'social', 'either');--> statement-breakpoint
CREATE TYPE "public"."study_type" AS ENUM('university', 'tafe', 'college', 'placement', 'other');--> statement-breakpoint
CREATE TABLE "campuses" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"institution" text NOT NULL,
	"town" text NOT NULL,
	"address" text NOT NULL,
	"latitude" double precision,
	"longitude" double precision,
	"active" boolean DEFAULT true NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "campuses_text_length" CHECK (length("campuses"."name") between 2 and 120 and length("campuses"."institution") between 2 and 120 and length("campuses"."address") between 5 and 200 and length("campuses"."town") between 2 and 80)
);
--> statement-breakpoint
CREATE TABLE "student_profiles" (
	"user_id" text PRIMARY KEY NOT NULL,
	"about" text,
	"adult_confirmed_at" timestamp with time zone,
	"study_type" "study_type",
	"campus_id" bigint,
	"institution" text,
	"course" text,
	"study_starts_on" date,
	"study_ends_on" date,
	"preferred_town" text,
	"budget_max_cents" integer,
	"move_in_from" date,
	"stay_weeks" integer,
	"accommodation_types" "accommodation_type"[],
	"needs_parking" boolean,
	"needs_private_bathroom" boolean,
	"needs_furnished" boolean,
	"smokes" boolean,
	"pet" text,
	"rhythm" "daily_rhythm",
	"vibe" "home_vibe",
	"accessibility_needs" text,
	"emergency_name" text,
	"emergency_phone" text,
	"emergency_relationship" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "student_profiles_budget_range" CHECK ("student_profiles"."budget_max_cents" is null or "student_profiles"."budget_max_cents" between 5000 and 200000),
	CONSTRAINT "student_profiles_weeks_range" CHECK ("student_profiles"."stay_weeks" is null or "student_profiles"."stay_weeks" between 1 and 104),
	CONSTRAINT "student_profiles_text_length" CHECK (length(coalesce("student_profiles"."about", '')) <= 2000 and length(coalesce("student_profiles"."accessibility_needs", '')) <= 500 and length(coalesce("student_profiles"."pet", '')) <= 200)
);
--> statement-breakpoint
ALTER TABLE "campuses" ADD CONSTRAINT "campuses_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_profiles" ADD CONSTRAINT "student_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_profiles" ADD CONSTRAINT "student_profiles_campus_id_campuses_id_fk" FOREIGN KEY ("campus_id") REFERENCES "public"."campuses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "campuses_name_uq" ON "campuses" USING btree ("institution","name");