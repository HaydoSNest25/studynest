CREATE TYPE "public"."bond_status" AS ENUM('awaiting_payment', 'paid_to_host', 'lodged', 'held_by_host', 'released');--> statement-breakpoint
-- Rebuilt rather than ADD VALUE, so the new kinds can be seeded in this same migration.
ALTER TYPE "public"."agreement_kind" RENAME TO "agreement_kind_old";--> statement-breakpoint
CREATE TYPE "public"."agreement_kind" AS ENUM('lodger', 'tenancy', 'occupancy');--> statement-breakpoint
ALTER TABLE "agreement_templates" ALTER COLUMN "kind" SET DATA TYPE "public"."agreement_kind" USING "kind"::text::"public"."agreement_kind";--> statement-breakpoint
DROP TYPE "public"."agreement_kind_old";--> statement-breakpoint
CREATE TABLE "booking_bonds" (
	"booking_id" bigint PRIMARY KEY NOT NULL,
	"kind" "agreement_kind" NOT NULL,
	"state" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"status" "bond_status" DEFAULT 'awaiting_payment' NOT NULL,
	"paid_on" date,
	"lodge_by" date,
	"lodgement_ref" text,
	"lodged_on" date,
	"released_on" date,
	"to_student_cents" integer,
	"to_host_cents" integer,
	"release_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "booking_bonds_amount" CHECK ("booking_bonds"."amount_cents" > 0),
	CONSTRAINT "booking_bonds_ref" CHECK ("booking_bonds"."lodgement_ref" is null or length("booking_bonds"."lodgement_ref") between 3 and 40),
	CONSTRAINT "booking_bonds_lodged" CHECK ("booking_bonds"."status"::text <> 'lodged' or ("booking_bonds"."lodgement_ref" is not null and "booking_bonds"."lodged_on" is not null)),
	CONSTRAINT "booking_bonds_released" CHECK ("booking_bonds"."status"::text <> 'released' or ("booking_bonds"."released_on" is not null and "booking_bonds"."to_student_cents" >= 0 and "booking_bonds"."to_host_cents" >= 0 and "booking_bonds"."to_student_cents" + "booking_bonds"."to_host_cents" = "booking_bonds"."amount_cents")),
	CONSTRAINT "booking_bonds_note" CHECK (length(coalesce("booking_bonds"."release_note", '')) <= 500)
);
--> statement-breakpoint
CREATE TABLE "organisation_terms" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"host_id" text NOT NULL,
	"version" integer NOT NULL,
	"body" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organisation_terms_length" CHECK (length("organisation_terms"."body") between 200 and 40000)
);
--> statement-breakpoint
ALTER TABLE "agreements" ADD COLUMN "bond_cents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "booking_bonds" ADD CONSTRAINT "booking_bonds_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organisation_terms" ADD CONSTRAINT "organisation_terms_host_id_users_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "booking_bonds_status_idx" ON "booking_bonds" USING btree ("status","lodge_by");--> statement-breakpoint
CREATE UNIQUE INDEX "organisation_terms_host_version_uq" ON "organisation_terms" USING btree ("host_id","version");--> statement-breakpoint
CREATE UNIQUE INDEX "organisation_terms_one_active_uq" ON "organisation_terms" USING btree ("host_id") WHERE "organisation_terms"."active";--> statement-breakpoint
ALTER TABLE "agreements" ADD CONSTRAINT "agreements_bond" CHECK ("agreements"."bond_cents" between 0 and "agreements"."weekly_rent_cents" * 4);--> statement-breakpoint
-- D-075: draft wording for tenancies and occupancy agreements, like the lodger one: not
-- final until a lawyer approves it in Admin > Agreements.
INSERT INTO agreement_templates (kind, version, status) VALUES ('tenancy', 1, 'draft_not_final'), ('occupancy', 1, 'draft_not_final');
