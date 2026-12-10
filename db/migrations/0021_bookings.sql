CREATE TYPE "public"."booking_status" AS ENUM('awaiting_payment', 'confirmed', 'completed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."payer_type" AS ENUM('student', 'organisation');--> statement-breakpoint
CREATE TYPE "public"."payment_plan" AS ENUM('weekly', 'upfront');--> statement-breakpoint
CREATE TYPE "public"."rent_charge_status" AS ENUM('due', 'paid', 'cancelled');--> statement-breakpoint
CREATE TABLE "bookings" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"agreement_id" bigint NOT NULL,
	"listing_id" bigint NOT NULL,
	"host_id" text NOT NULL,
	"student_id" text NOT NULL,
	"status" "booking_status" DEFAULT 'awaiting_payment' NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"weeks" integer NOT NULL,
	"weekly_rent_cents" integer NOT NULL,
	"plan" "payment_plan" NOT NULL,
	"stra_number" text,
	"payer" "payer_type" DEFAULT 'student' NOT NULL,
	"payer_name" text,
	"pay_token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bookings_dates" CHECK ("bookings"."ends_on" > "bookings"."starts_on"),
	CONSTRAINT "bookings_weeks" CHECK ("bookings"."weeks" between 1 and 104),
	CONSTRAINT "bookings_rent_positive" CHECK ("bookings"."weekly_rent_cents" > 0),
	CONSTRAINT "bookings_payer_name" CHECK (("bookings"."payer" = 'organisation') = ("bookings"."payer_name" is not null)),
	CONSTRAINT "bookings_short_stay_registered" CHECK ("bookings"."plan" = 'weekly' or "bookings"."stra_number" is not null)
);
--> statement-breakpoint
CREATE TABLE "rent_charges" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"booking_id" bigint NOT NULL,
	"seq" integer NOT NULL,
	"period_from" date NOT NULL,
	"period_to" date NOT NULL,
	"weeks" integer NOT NULL,
	"due_on" date NOT NULL,
	"amount_cents" integer NOT NULL,
	"status" "rent_charge_status" DEFAULT 'due' NOT NULL,
	"checkout_session_id" text,
	"payment_intent_id" text,
	"fee_cents" integer,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rent_charges_amount_positive" CHECK ("rent_charges"."amount_cents" > 0),
	CONSTRAINT "rent_charges_period" CHECK ("rent_charges"."period_to" > "rent_charges"."period_from"),
	CONSTRAINT "rent_charges_paid" CHECK (("rent_charges"."status" = 'paid') = ("rent_charges"."paid_at" is not null and "rent_charges"."payment_intent_id" is not null and "rent_charges"."fee_cents" is not null))
);
--> statement-breakpoint
ALTER TABLE "listings" ADD COLUMN "stra_number" text;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_agreement_id_agreements_id_fk" FOREIGN KEY ("agreement_id") REFERENCES "public"."agreements"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_host_id_users_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_student_id_users_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rent_charges" ADD CONSTRAINT "rent_charges_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "bookings_agreement_uq" ON "bookings" USING btree ("agreement_id");--> statement-breakpoint
CREATE UNIQUE INDEX "bookings_pay_token_uq" ON "bookings" USING btree ("pay_token");--> statement-breakpoint
CREATE INDEX "bookings_host_idx" ON "bookings" USING btree ("host_id","starts_on");--> statement-breakpoint
CREATE INDEX "bookings_student_idx" ON "bookings" USING btree ("student_id","starts_on");--> statement-breakpoint
CREATE UNIQUE INDEX "rent_charges_seq_uq" ON "rent_charges" USING btree ("booking_id","seq");--> statement-breakpoint
CREATE UNIQUE INDEX "rent_charges_payment_uq" ON "rent_charges" USING btree ("payment_intent_id");--> statement-breakpoint
CREATE INDEX "rent_charges_due_idx" ON "rent_charges" USING btree ("status","due_on");--> statement-breakpoint
ALTER TABLE "listings" ADD CONSTRAINT "listings_stra_format" CHECK ("listings"."stra_number" is null or "listings"."stra_number" ~ '^PID-STRA-[0-9]{1,10}(-[0-9A-Z]{1,6})?$');