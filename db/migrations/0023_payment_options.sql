CREATE TYPE "public"."fee_invoice_status" AS ENUM('unpaid', 'paid', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."payment_method" AS ENUM('card', 'bank_transfer', 'centrepay');--> statement-breakpoint
CREATE TYPE "public"."proposer_role" AS ENUM('host', 'student', 'staff');--> statement-breakpoint
CREATE TYPE "public"."rate_change_kind" AS ENUM('rent', 'fee');--> statement-breakpoint
CREATE TYPE "public"."rate_change_status" AS ENUM('proposed', 'accepted', 'declined', 'withdrawn');--> statement-breakpoint
CREATE TABLE "fee_invoices" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"host_id" text NOT NULL,
	"booking_id" bigint NOT NULL,
	"charge_id" bigint NOT NULL,
	"ledger_entry_id" bigint NOT NULL,
	"amount_cents" integer NOT NULL,
	"issued_on" date NOT NULL,
	"due_on" date NOT NULL,
	"status" "fee_invoice_status" DEFAULT 'unpaid' NOT NULL,
	"paid_on" date,
	"recorded_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fee_invoices_amount_positive" CHECK ("fee_invoices"."amount_cents" > 0),
	CONSTRAINT "fee_invoices_paid" CHECK (("fee_invoices"."status" = 'paid') = ("fee_invoices"."paid_on" is not null))
);
--> statement-breakpoint
CREATE TABLE "host_payment_details" (
	"host_id" text PRIMARY KEY NOT NULL,
	"account_name" text,
	"bsb" text,
	"account_number" text,
	"centrepay_reference" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "host_payment_details_bsb" CHECK ("host_payment_details"."bsb" is null or "host_payment_details"."bsb" ~ '^[0-9]{3}-[0-9]{3}$'),
	CONSTRAINT "host_payment_details_account" CHECK ("host_payment_details"."account_number" is null or "host_payment_details"."account_number" ~ '^[0-9]{5,10}$'),
	CONSTRAINT "host_payment_details_bank_complete" CHECK (("host_payment_details"."bsb" is null) = ("host_payment_details"."account_number" is null) and ("host_payment_details"."bsb" is null) = ("host_payment_details"."account_name" is null)),
	CONSTRAINT "host_payment_details_centrepay" CHECK ("host_payment_details"."centrepay_reference" is null or "host_payment_details"."centrepay_reference" ~ '^[0-9A-Z ]{6,20}$')
);
--> statement-breakpoint
CREATE TABLE "rate_changes" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"booking_id" bigint NOT NULL,
	"kind" "rate_change_kind" NOT NULL,
	"proposed_by" text NOT NULL,
	"proposer_role" "proposer_role" NOT NULL,
	"from_value" integer NOT NULL,
	"to_value" integer NOT NULL,
	"effective_from" date NOT NULL,
	"reason" text NOT NULL,
	"status" "rate_change_status" DEFAULT 'proposed' NOT NULL,
	"decided_by" text,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rate_changes_decrease_only" CHECK ("rate_changes"."to_value" < "rate_changes"."from_value" and "rate_changes"."to_value" >= 0),
	CONSTRAINT "rate_changes_reason_length" CHECK (length("rate_changes"."reason") between 5 and 500)
);
--> statement-breakpoint
ALTER TABLE "rent_charges" DROP CONSTRAINT "rent_charges_paid";--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "fee_bps" integer;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "payment_method" "payment_method" DEFAULT 'card' NOT NULL;--> statement-breakpoint
ALTER TABLE "rent_charges" ADD COLUMN "method" "payment_method";--> statement-breakpoint
UPDATE "rent_charges" SET "method" = 'card' WHERE "status" = 'paid';--> statement-breakpoint
ALTER TABLE "rent_charges" ADD COLUMN "student_says_paid_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "rent_charges" ADD COLUMN "confirmed_by" text;--> statement-breakpoint
ALTER TABLE "fee_invoices" ADD CONSTRAINT "fee_invoices_host_id_users_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_invoices" ADD CONSTRAINT "fee_invoices_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_invoices" ADD CONSTRAINT "fee_invoices_charge_id_rent_charges_id_fk" FOREIGN KEY ("charge_id") REFERENCES "public"."rent_charges"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_invoices" ADD CONSTRAINT "fee_invoices_ledger_entry_id_ledger_entries_id_fk" FOREIGN KEY ("ledger_entry_id") REFERENCES "public"."ledger_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_invoices" ADD CONSTRAINT "fee_invoices_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "host_payment_details" ADD CONSTRAINT "host_payment_details_host_id_users_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rate_changes" ADD CONSTRAINT "rate_changes_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rate_changes" ADD CONSTRAINT "rate_changes_proposed_by_users_id_fk" FOREIGN KEY ("proposed_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rate_changes" ADD CONSTRAINT "rate_changes_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "fee_invoices_charge_uq" ON "fee_invoices" USING btree ("charge_id");--> statement-breakpoint
CREATE INDEX "fee_invoices_host_idx" ON "fee_invoices" USING btree ("host_id","status");--> statement-breakpoint
CREATE INDEX "rate_changes_booking_idx" ON "rate_changes" USING btree ("booking_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "rate_changes_one_open_uq" ON "rate_changes" USING btree ("booking_id","kind") WHERE "rate_changes"."status" = 'proposed';--> statement-breakpoint
ALTER TABLE "rent_charges" ADD CONSTRAINT "rent_charges_confirmed_by_users_id_fk" FOREIGN KEY ("confirmed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_fee_range" CHECK ("bookings"."fee_bps" is null or "bookings"."fee_bps" between 0 and 10000);--> statement-breakpoint
ALTER TABLE "rent_charges" ADD CONSTRAINT "rent_charges_card_has_payment" CHECK ("rent_charges"."method" is distinct from 'card' or "rent_charges"."payment_intent_id" is not null);--> statement-breakpoint
ALTER TABLE "rent_charges" ADD CONSTRAINT "rent_charges_paid" CHECK (("rent_charges"."status" = 'paid') = ("rent_charges"."paid_at" is not null and "rent_charges"."fee_cents" is not null and "rent_charges"."method" is not null));