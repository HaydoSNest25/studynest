CREATE TYPE "public"."application_status" AS ENUM('submitted', 'shortlisted', 'declined', 'withdrawn');--> statement-breakpoint
CREATE TYPE "public"."income_category" AS ENUM('wages', 'centrelink', 'scholarship', 'family_support', 'other_income');--> statement-breakpoint
CREATE TYPE "public"."income_document_status" AS ENUM('pending', 'checked');--> statement-breakpoint
CREATE TYPE "public"."income_document_type" AS ENUM('payslip', 'bank_statement', 'centrelink_statement', 'scholarship_letter', 'employment_letter', 'family_support_letter', 'savings_statement', 'other');--> statement-breakpoint
CREATE TYPE "public"."income_frequency" AS ENUM('weekly', 'fortnightly', 'monthly', 'yearly');--> statement-breakpoint
-- A value added with ADD VALUE can't be used in the same transaction, and we seed it
-- below, so the type is rebuilt instead (same values plus the new one).
ALTER TYPE "public"."platform_setting_key" RENAME TO "platform_setting_key_old";--> statement-breakpoint
CREATE TYPE "public"."platform_setting_key" AS ENUM('max_student_rooms_per_host', 'gst_registered', 'affordability_max_rent_percent');--> statement-breakpoint
ALTER TABLE "platform_settings" ALTER COLUMN "key" TYPE "public"."platform_setting_key" USING "key"::text::"public"."platform_setting_key";--> statement-breakpoint
DROP TYPE "public"."platform_setting_key_old";--> statement-breakpoint
CREATE TABLE "affordability_assessments" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"student_id" text NOT NULL,
	"assessed_by" text,
	"weekly_income_cents" integer NOT NULL,
	"savings_cents" integer DEFAULT 0 NOT NULL,
	"guarantor_cents" integer DEFAULT 0 NOT NULL,
	"max_rent_percent" integer NOT NULL,
	"note" text,
	"valid_until" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "affordability_amounts" CHECK ("affordability_assessments"."weekly_income_cents" >= 0 and "affordability_assessments"."savings_cents" >= 0 and "affordability_assessments"."guarantor_cents" >= 0),
	CONSTRAINT "affordability_percent" CHECK ("affordability_assessments"."max_rent_percent" between 1 and 100),
	CONSTRAINT "affordability_note_length" CHECK (length(coalesce("affordability_assessments"."note", '')) <= 500)
);
--> statement-breakpoint
CREATE TABLE "affordability_lines" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"assessment_id" bigint NOT NULL,
	"category" "income_category" NOT NULL,
	"description" text,
	"amount_cents" integer NOT NULL,
	"frequency" "income_frequency" NOT NULL,
	"weekly_cents" integer NOT NULL,
	CONSTRAINT "affordability_lines_amounts" CHECK ("affordability_lines"."amount_cents" > 0 and "affordability_lines"."weekly_cents" >= 0),
	CONSTRAINT "affordability_lines_description" CHECK (length(coalesce("affordability_lines"."description", '')) <= 80)
);
--> statement-breakpoint
CREATE TABLE "applications" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"listing_id" bigint NOT NULL,
	"student_id" text NOT NULL,
	"conversation_id" bigint,
	"status" "application_status" DEFAULT 'submitted' NOT NULL,
	"move_in_on" date NOT NULL,
	"weeks" integer NOT NULL,
	"message" text NOT NULL,
	"weekly_price_cents" integer NOT NULL,
	"decline_reason" text,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "applications_weeks_range" CHECK ("applications"."weeks" between 1 and 104),
	CONSTRAINT "applications_text_length" CHECK (length("applications"."message") between 20 and 2000 and length(coalesce("applications"."decline_reason", '')) <= 300),
	CONSTRAINT "applications_price_positive" CHECK ("applications"."weekly_price_cents" > 0)
);
--> statement-breakpoint
CREATE TABLE "income_documents" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"student_id" text NOT NULL,
	"document_type" "income_document_type" NOT NULL,
	"status" "income_document_status" DEFAULT 'pending' NOT NULL,
	"storage_key" text,
	"content_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"checked_by" text,
	"checked_at" timestamp with time zone,
	"file_deleted_at" timestamp with time zone,
	CONSTRAINT "income_documents_content_type" CHECK ("income_documents"."content_type" in ('application/pdf', 'image/jpeg', 'image/png')),
	CONSTRAINT "income_documents_size" CHECK ("income_documents"."size_bytes" between 1 and 4194304),
	CONSTRAINT "income_documents_file_lifecycle" CHECK (("income_documents"."status" = 'pending' and "income_documents"."storage_key" is not null and "income_documents"."checked_at" is null) or ("income_documents"."status" = 'checked' and "income_documents"."storage_key" is null and "income_documents"."checked_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "affordability_assessments" ADD CONSTRAINT "affordability_assessments_student_id_users_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "affordability_assessments" ADD CONSTRAINT "affordability_assessments_assessed_by_users_id_fk" FOREIGN KEY ("assessed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "affordability_lines" ADD CONSTRAINT "affordability_lines_assessment_id_affordability_assessments_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."affordability_assessments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_student_id_users_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "income_documents" ADD CONSTRAINT "income_documents_student_id_users_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "income_documents" ADD CONSTRAINT "income_documents_checked_by_users_id_fk" FOREIGN KEY ("checked_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "affordability_student_idx" ON "affordability_assessments" USING btree ("student_id","created_at");--> statement-breakpoint
CREATE INDEX "affordability_lines_assessment_idx" ON "affordability_lines" USING btree ("assessment_id");--> statement-breakpoint
CREATE INDEX "applications_listing_idx" ON "applications" USING btree ("listing_id","created_at");--> statement-breakpoint
CREATE INDEX "applications_student_idx" ON "applications" USING btree ("student_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "applications_one_open_uq" ON "applications" USING btree ("listing_id","student_id") WHERE "applications"."status" in ('submitted', 'shortlisted');--> statement-breakpoint
CREATE INDEX "income_documents_student_idx" ON "income_documents" USING btree ("student_id","uploaded_at");--> statement-breakpoint
-- D-020 (Hayden, 10 Dec 2026): rent is covered when it is at most 50% of verified weekly money in.
INSERT INTO platform_settings (key, value, effective_from, reason) VALUES
  ('affordability_max_rent_percent', 50, '2026-12-10T00:00:00+11:00', 'Affordability rule approved by Hayden (D-020)');
