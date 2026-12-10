CREATE TYPE "public"."background_check_provider" AS ENUM('manual', 'national_crime_check');--> statement-breakpoint
CREATE TYPE "public"."background_check_status" AS ENUM('requested', 'in_progress', 'clear', 'needs_review', 'withdrawn');--> statement-breakpoint
CREATE TABLE "host_background_checks" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"host_id" text NOT NULL,
	"subject_name" text NOT NULL,
	"subject_is_host" boolean NOT NULL,
	"provider" "background_check_provider" NOT NULL,
	"external_ref" text,
	"status" "background_check_status" NOT NULL,
	"checked_on" date,
	"expires_on" date,
	"note" text,
	"recorded_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "host_background_checks_name_length" CHECK (length("host_background_checks"."subject_name") between 2 and 120),
	CONSTRAINT "host_background_checks_note_length" CHECK ("host_background_checks"."note" is null or length("host_background_checks"."note") <= 500),
	CONSTRAINT "host_background_checks_dates" CHECK ("host_background_checks"."status" <> 'clear' or ("host_background_checks"."checked_on" is not null and "host_background_checks"."expires_on" > "host_background_checks"."checked_on"))
);
--> statement-breakpoint
ALTER TABLE "host_background_checks" ADD CONSTRAINT "host_background_checks_host_id_users_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "host_background_checks" ADD CONSTRAINT "host_background_checks_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "host_background_checks_host_idx" ON "host_background_checks" USING btree ("host_id");