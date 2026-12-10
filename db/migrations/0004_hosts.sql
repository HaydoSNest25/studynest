CREATE TYPE "public"."host_authority" AS ENUM('owner', 'tenant_with_consent', 'authorised_manager');--> statement-breakpoint
CREATE TYPE "public"."host_status" AS ENUM('draft', 'submitted', 'changes_requested', 'approved', 'declined');--> statement-breakpoint
CREATE TYPE "public"."identity_check_method" AS ENUM('video_call', 'in_person');--> statement-breakpoint
CREATE TYPE "public"."identity_document_type" AS ENUM('driver_licence', 'passport', 'photo_card', 'other_photo_id');--> statement-breakpoint
CREATE TYPE "public"."property_type" AS ENUM('house', 'townhouse', 'unit', 'rural', 'other');--> statement-breakpoint
CREATE TABLE "host_profiles" (
	"user_id" text PRIMARY KEY NOT NULL,
	"status" "host_status" DEFAULT 'draft' NOT NULL,
	"town" text,
	"suburb" text,
	"postcode" text,
	"about" text,
	"property_type" "property_type",
	"adults_in_home" integer,
	"children_in_home" integer,
	"pets_in_home" text,
	"smoking_in_home" boolean,
	"authority" "host_authority",
	"authority_confirmed_at" timestamp with time zone,
	"smoke_alarms_working" boolean,
	"bedroom_exit_safe" boolean,
	"no_known_hazards" boolean,
	"insurance_checked" boolean,
	"safety_notes" text,
	"submitted_at" timestamp with time zone,
	"reviewed_at" timestamp with time zone,
	"reviewed_by" text,
	"review_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "host_profiles_people_range" CHECK (coalesce("host_profiles"."adults_in_home", 1) between 1 and 20 and coalesce("host_profiles"."children_in_home", 0) between 0 and 20),
	CONSTRAINT "host_profiles_about_length" CHECK (length(coalesce("host_profiles"."about", '')) <= 2000)
);
--> statement-breakpoint
CREATE TABLE "identity_checks" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"method" "identity_check_method" NOT NULL,
	"document_type" "identity_document_type" NOT NULL,
	"name_matches" boolean NOT NULL,
	"photo_matches" boolean NOT NULL,
	"checked_by" text,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"note" text,
	CONSTRAINT "identity_checks_note_length" CHECK (length(coalesce("identity_checks"."note", '')) <= 500)
);
--> statement-breakpoint
ALTER TABLE "host_profiles" ADD CONSTRAINT "host_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "host_profiles" ADD CONSTRAINT "host_profiles_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "identity_checks" ADD CONSTRAINT "identity_checks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "identity_checks" ADD CONSTRAINT "identity_checks_checked_by_users_id_fk" FOREIGN KEY ("checked_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "host_profiles_status_idx" ON "host_profiles" USING btree ("status","submitted_at");--> statement-breakpoint
CREATE INDEX "host_profiles_town_idx" ON "host_profiles" USING btree ("town");--> statement-breakpoint
CREATE INDEX "identity_checks_user_idx" ON "identity_checks" USING btree ("user_id","checked_at");