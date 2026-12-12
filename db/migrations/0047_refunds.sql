ALTER TYPE "public"."platform_setting_key" RENAME TO "platform_setting_key_old";--> statement-breakpoint
CREATE TYPE "public"."platform_setting_key" AS ENUM('max_student_rooms_per_host', 'gst_registered', 'affordability_max_rent_percent', 'auto_approve_rooms', 'auto_approve_spot_check_percent', 'max_student_rooms_vic', 'max_student_rooms_qld', 'max_student_rooms_sa', 'max_student_rooms_wa', 'max_student_rooms_tas', 'max_student_rooms_act', 'max_student_rooms_nt', 'cancel_cooling_off_hours', 'cancel_cooling_off_min_days', 'cancel_early_days', 'cancel_late_days', 'cancel_early_keep_percent', 'cancel_mid_keep_weeks', 'cancel_late_keep_weeks', 'refund_second_approval_dollars');--> statement-breakpoint
ALTER TABLE "platform_settings" ALTER COLUMN "key" TYPE "public"."platform_setting_key" USING "key"::text::"public"."platform_setting_key";--> statement-breakpoint
DROP TYPE "public"."platform_setting_key_old";--> statement-breakpoint
CREATE TYPE "public"."refund_rule" AS ENUM('cooling_off', 'early', 'mid', 'late', 'host_cancelled', 'early_end', 'staff');--> statement-breakpoint
CREATE TYPE "public"."refund_status" AS ENUM('needs_approval', 'processing', 'awaiting_host', 'done', 'failed', 'declined');--> statement-breakpoint
ALTER TYPE "public"."ledger_entry_kind" ADD VALUE 'rent_refunded';--> statement-breakpoint
ALTER TYPE "public"."ledger_entry_kind" ADD VALUE 'management_fee_refunded';--> statement-breakpoint
CREATE TABLE "booking_refunds" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"booking_id" bigint NOT NULL,
	"charge_id" bigint NOT NULL,
	"amount_cents" integer NOT NULL,
	"fee_cents" integer NOT NULL,
	"rule" "refund_rule" NOT NULL,
	"reason" text NOT NULL,
	"status" "refund_status" NOT NULL,
	"requested_by" text,
	"approved_by" text,
	"stripe_refund_id" text,
	"failure" text,
	"done_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "booking_refunds_amount_positive" CHECK ("booking_refunds"."amount_cents" > 0),
	CONSTRAINT "booking_refunds_fee_range" CHECK ("booking_refunds"."fee_cents" >= 0 and "booking_refunds"."fee_cents" <= "booking_refunds"."amount_cents"),
	CONSTRAINT "booking_refunds_reason_length" CHECK (length(trim("booking_refunds"."reason")) between 3 and 500),
	CONSTRAINT "booking_refunds_done" CHECK (("booking_refunds"."status" = 'done') = ("booking_refunds"."done_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "ledger_entries" DROP CONSTRAINT "ledger_entries_refund_link";--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "cancel_reason" text;--> statement-breakpoint
ALTER TABLE "booking_refunds" ADD CONSTRAINT "booking_refunds_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_refunds" ADD CONSTRAINT "booking_refunds_charge_id_rent_charges_id_fk" FOREIGN KEY ("charge_id") REFERENCES "public"."rent_charges"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_refunds" ADD CONSTRAINT "booking_refunds_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_refunds" ADD CONSTRAINT "booking_refunds_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "booking_refunds_booking_idx" ON "booking_refunds" USING btree ("booking_id");--> statement-breakpoint
CREATE INDEX "booking_refunds_status_idx" ON "booking_refunds" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "booking_refunds_stripe_uq" ON "booking_refunds" USING btree ("stripe_refund_id");--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_refund_link" CHECK (("ledger_entries"."kind"::text in ('police_check_refund', 'rent_refunded', 'management_fee_refunded')) = ("ledger_entries"."refunds_entry_id" is not null));--> statement-breakpoint
-- Cancellation policy approved by Hayden on 12 Dec 2026 (D-072), editable in Fees and rates.
INSERT INTO platform_settings (key, value, effective_from, reason) VALUES
  ('cancel_cooling_off_hours', 48, '2026-12-12T00:00:00Z', 'Cancellation policy D-072: full refund within 48 hours of signing'),
  ('cancel_cooling_off_min_days', 14, '2026-12-12T00:00:00Z', 'Cancellation policy D-072: cooling-off only if move-in is 14+ days away'),
  ('cancel_early_days', 28, '2026-12-12T00:00:00Z', 'Cancellation policy D-072: early cancellation is 28+ days before move-in'),
  ('cancel_late_days', 7, '2026-12-12T00:00:00Z', 'Cancellation policy D-072: late cancellation is under 7 days before move-in'),
  ('cancel_early_keep_percent', 10, '2026-12-12T00:00:00Z', 'Cancellation policy D-072: host keeps up to 10% (capped at one week) for early cancellation'),
  ('cancel_mid_keep_weeks', 1, '2026-12-12T00:00:00Z', 'Cancellation policy D-072: host keeps one week for 7-27 days'),
  ('cancel_late_keep_weeks', 2, '2026-12-12T00:00:00Z', 'Cancellation policy D-072: host keeps two weeks under 7 days or no-show'),
  ('refund_second_approval_dollars', 500, '2026-12-12T00:00:00Z', 'Staff refunds over $500 need a second staff member');
