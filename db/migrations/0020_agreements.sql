CREATE TYPE "public"."agreement_kind" AS ENUM('lodger');--> statement-breakpoint
CREATE TYPE "public"."agreement_status" AS ENUM('offered', 'signed', 'declined', 'withdrawn', 'expired');--> statement-breakpoint
CREATE TYPE "public"."signer_role" AS ENUM('host', 'student');--> statement-breakpoint
CREATE TYPE "public"."agreement_template_status" AS ENUM('draft_not_final', 'lawyer_approved');--> statement-breakpoint
ALTER TYPE "public"."application_status" ADD VALUE 'offered';--> statement-breakpoint
ALTER TYPE "public"."application_status" ADD VALUE 'accepted';--> statement-breakpoint
CREATE TABLE "agreement_signatures" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"agreement_id" bigint NOT NULL,
	"user_id" text NOT NULL,
	"role" "signer_role" NOT NULL,
	"typed_name" text NOT NULL,
	"consent_text" text NOT NULL,
	"body_sha256" text NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"signed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agreement_signatures_name" CHECK (length(trim("agreement_signatures"."typed_name")) between 2 and 120),
	CONSTRAINT "agreement_signatures_ua_length" CHECK (length(coalesce("agreement_signatures"."user_agent", '')) <= 300)
);
--> statement-breakpoint
CREATE TABLE "agreement_templates" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"kind" "agreement_kind" NOT NULL,
	"version" integer NOT NULL,
	"status" "agreement_template_status" DEFAULT 'draft_not_final' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"approved_by" text,
	"approved_at" timestamp with time zone,
	"approval_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agreement_templates_approval" CHECK ("agreement_templates"."status" = 'draft_not_final' or ("agreement_templates"."approved_at" is not null and length(coalesce("agreement_templates"."approval_note", '')) between 5 and 500))
);
--> statement-breakpoint
CREATE TABLE "agreements" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"application_id" bigint NOT NULL,
	"listing_id" bigint NOT NULL,
	"host_id" text NOT NULL,
	"student_id" text NOT NULL,
	"template_id" bigint NOT NULL,
	"draft_template" boolean NOT NULL,
	"status" "agreement_status" DEFAULT 'offered' NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"weekly_rent_cents" integer NOT NULL,
	"notice_weeks" integer NOT NULL,
	"body" text NOT NULL,
	"body_sha256" text NOT NULL,
	"offered_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agreements_dates" CHECK ("agreements"."ends_on" > "agreements"."starts_on"),
	CONSTRAINT "agreements_rent_positive" CHECK ("agreements"."weekly_rent_cents" > 0),
	CONSTRAINT "agreements_notice" CHECK ("agreements"."notice_weeks" between 1 and 8),
	CONSTRAINT "agreements_hash" CHECK (length("agreements"."body_sha256") = 64)
);
--> statement-breakpoint
ALTER TABLE "agreement_signatures" ADD CONSTRAINT "agreement_signatures_agreement_id_agreements_id_fk" FOREIGN KEY ("agreement_id") REFERENCES "public"."agreements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agreement_signatures" ADD CONSTRAINT "agreement_signatures_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agreement_templates" ADD CONSTRAINT "agreement_templates_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agreements" ADD CONSTRAINT "agreements_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agreements" ADD CONSTRAINT "agreements_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agreements" ADD CONSTRAINT "agreements_host_id_users_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agreements" ADD CONSTRAINT "agreements_student_id_users_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agreements" ADD CONSTRAINT "agreements_template_id_agreement_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."agreement_templates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "agreement_signatures_one_per_role_uq" ON "agreement_signatures" USING btree ("agreement_id","role");--> statement-breakpoint
CREATE UNIQUE INDEX "agreement_templates_kind_version_uq" ON "agreement_templates" USING btree ("kind","version");--> statement-breakpoint
CREATE INDEX "agreements_host_idx" ON "agreements" USING btree ("host_id","created_at");--> statement-breakpoint
CREATE INDEX "agreements_student_idx" ON "agreements" USING btree ("student_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "agreements_one_live_uq" ON "agreements" USING btree ("application_id") WHERE "agreements"."status" in ('offered', 'signed');--> statement-breakpoint
-- D-021: the first lodger agreement wording is a DRAFT, not yet reviewed by a lawyer.
INSERT INTO agreement_templates (kind, version, status) VALUES ('lodger', 1, 'draft_not_final');
