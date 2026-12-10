-- Receipt numbers: SN-000001, SN-000002, ... A failed insert can leave a gap, but a number is never reused.
CREATE SEQUENCE "ledger_document_seq";--> statement-breakpoint
CREATE TYPE "public"."ledger_entry_kind" AS ENUM('rent_received', 'management_fee', 'police_check_fee', 'police_check_refund', 'correction');--> statement-breakpoint
ALTER TYPE "public"."platform_setting_key" ADD VALUE 'gst_registered';--> statement-breakpoint
CREATE TABLE "ledger_entries" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"host_id" text NOT NULL,
	"kind" "ledger_entry_kind" NOT NULL,
	"amount_cents" integer NOT NULL,
	"gst_cents" integer DEFAULT 0 NOT NULL,
	"description" text NOT NULL,
	"occurred_on" date NOT NULL,
	"payment_method" text,
	"document_number" text DEFAULT ('SN-' || lpad(nextval('ledger_document_seq')::text, 6, '0')) NOT NULL,
	"reverses_entry_id" bigint,
	"refunds_entry_id" bigint,
	"booking_ref" text,
	"stripe_object_id" text,
	"recorded_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ledger_entries_amount_positive" CHECK ("ledger_entries"."amount_cents" > 0),
	CONSTRAINT "ledger_entries_gst_range" CHECK ("ledger_entries"."gst_cents" >= 0 and "ledger_entries"."gst_cents" <= "ledger_entries"."amount_cents"),
	CONSTRAINT "ledger_entries_description_length" CHECK (length("ledger_entries"."description") between 2 and 200),
	CONSTRAINT "ledger_entries_method_length" CHECK ("ledger_entries"."payment_method" is null or length("ledger_entries"."payment_method") <= 60),
	CONSTRAINT "ledger_entries_correction_link" CHECK (("ledger_entries"."kind" = 'correction') = ("ledger_entries"."reverses_entry_id" is not null)),
	CONSTRAINT "ledger_entries_refund_link" CHECK (("ledger_entries"."kind" = 'police_check_refund') = ("ledger_entries"."refunds_entry_id" is not null))
);
--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_host_id_users_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_reverses_entry_id_ledger_entries_id_fk" FOREIGN KEY ("reverses_entry_id") REFERENCES "public"."ledger_entries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_refunds_entry_id_ledger_entries_id_fk" FOREIGN KEY ("refunds_entry_id") REFERENCES "public"."ledger_entries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ledger_entries_host_idx" ON "ledger_entries" USING btree ("host_id","occurred_on");--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_entries_document_uq" ON "ledger_entries" USING btree ("document_number");--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_entries_stripe_uq" ON "ledger_entries" USING btree ("stripe_object_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_entries_reverses_uq" ON "ledger_entries" USING btree ("reverses_entry_id");--> statement-breakpoint
CREATE INDEX "ledger_entries_refunds_idx" ON "ledger_entries" USING btree ("refunds_entry_id");--> statement-breakpoint
-- Money records are append-only: corrections are new entries, never edits.
CREATE TRIGGER ledger_entries_append_only
  BEFORE UPDATE OR DELETE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION prevent_history_change();
