CREATE TYPE "public"."property_proof_status" AS ENUM('pending', 'accepted', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."property_proof_type" AS ENUM('council_rates_notice', 'title_search', 'utility_bill', 'bank_statement', 'lease', 'landlord_consent', 'owner_authority');--> statement-breakpoint
CREATE TABLE "property_proofs" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"host_id" text NOT NULL,
	"document_type" "property_proof_type" NOT NULL,
	"status" "property_proof_status" DEFAULT 'pending' NOT NULL,
	"storage_key" text,
	"content_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reviewed_by" text,
	"reviewed_at" timestamp with time zone,
	"review_note" text,
	"file_deleted_at" timestamp with time zone,
	CONSTRAINT "property_proofs_content_type" CHECK ("property_proofs"."content_type" in ('application/pdf', 'image/jpeg', 'image/png')),
	CONSTRAINT "property_proofs_size" CHECK ("property_proofs"."size_bytes" between 1 and 4194304),
	CONSTRAINT "property_proofs_note_length" CHECK (length(coalesce("property_proofs"."review_note", '')) <= 300),
	CONSTRAINT "property_proofs_file_lifecycle" CHECK (("property_proofs"."status" = 'pending' and "property_proofs"."storage_key" is not null and "property_proofs"."reviewed_at" is null) or ("property_proofs"."status" <> 'pending' and "property_proofs"."storage_key" is null and "property_proofs"."reviewed_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "property_proofs" ADD CONSTRAINT "property_proofs_host_id_users_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "property_proofs" ADD CONSTRAINT "property_proofs_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "property_proofs_host_idx" ON "property_proofs" USING btree ("host_id","uploaded_at");