CREATE TYPE "public"."access_feature" AS ENUM('step_free', 'wheelchair', 'accessible_bathroom', 'ground_floor', 'hearing_vision', 'assistance_animal');--> statement-breakpoint
CREATE TYPE "public"."student_document_type" AS ENUM('enrolment_letter', 'confirmation_of_enrolment', 'student_id_card', 'placement_letter');--> statement-breakpoint
CREATE TYPE "public"."student_verification_method" AS ENUM('institution_email', 'document');--> statement-breakpoint
CREATE TYPE "public"."student_verification_status" AS ENUM('pending', 'verified', 'rejected');--> statement-breakpoint
CREATE TABLE "student_verifications" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"method" "student_verification_method" NOT NULL,
	"status" "student_verification_status" DEFAULT 'pending' NOT NULL,
	"institution_email" text,
	"code_hash" text,
	"code_expires_at" timestamp with time zone,
	"attempts" integer DEFAULT 0 NOT NULL,
	"document_type" "student_document_type",
	"storage_key" text,
	"content_type" text,
	"size_bytes" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reviewed_by" text,
	"reviewed_at" timestamp with time zone,
	"review_note" text,
	"file_deleted_at" timestamp with time zone,
	"verified_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	CONSTRAINT "student_verifications_note_length" CHECK (length(coalesce("student_verifications"."review_note", '')) <= 300),
	CONSTRAINT "student_verifications_attempts" CHECK ("student_verifications"."attempts" between 0 and 10),
	CONSTRAINT "student_verifications_method_fields" CHECK (("student_verifications"."method" = 'institution_email' and "student_verifications"."institution_email" is not null and "student_verifications"."document_type" is null and "student_verifications"."storage_key" is null)
        or ("student_verifications"."method" = 'document' and "student_verifications"."document_type" is not null and "student_verifications"."institution_email" is null and "student_verifications"."content_type" in ('application/pdf', 'image/jpeg', 'image/png') and "student_verifications"."size_bytes" between 1 and 4194304)),
	CONSTRAINT "student_verifications_file_lifecycle" CHECK ("student_verifications"."method" <> 'document' or ("student_verifications"."status" = 'pending' and "student_verifications"."storage_key" is not null) or ("student_verifications"."status" <> 'pending' and "student_verifications"."storage_key" is null and "student_verifications"."reviewed_at" is not null)),
	CONSTRAINT "student_verifications_verified" CHECK ("student_verifications"."status" <> 'verified' or ("student_verifications"."verified_at" is not null and "student_verifications"."expires_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "listings" ADD COLUMN "access_features" "access_feature"[];--> statement-breakpoint
ALTER TABLE "student_profiles" ADD COLUMN "access_needs" "access_feature"[];--> statement-breakpoint
ALTER TABLE "student_verifications" ADD CONSTRAINT "student_verifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_verifications" ADD CONSTRAINT "student_verifications_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "student_verifications_user_idx" ON "student_verifications" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "student_verifications_pending_idx" ON "student_verifications" USING btree ("status","method");