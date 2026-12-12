CREATE TYPE "public"."billing_method_type" AS ENUM('card', 'au_becs_debit');--> statement-breakpoint
CREATE TYPE "public"."host_kind" AS ENUM('private_host', 'subletter', 'boarding_house', 'student_accommodation', 'university', 'organisation');--> statement-breakpoint
ALTER TYPE "public"."accommodation_type" ADD VALUE 'boarding_house_room';--> statement-breakpoint
ALTER TYPE "public"."accommodation_type" ADD VALUE 'student_residence';--> statement-breakpoint
CREATE TABLE "billing_details" (
	"user_id" text PRIMARY KEY NOT NULL,
	"legal_name" text,
	"abn" text,
	"address" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "billing_details_abn" CHECK ("billing_details"."abn" is null or "billing_details"."abn" ~ '^[0-9]{11}$'),
	CONSTRAINT "billing_details_lengths" CHECK (length(coalesce("billing_details"."legal_name", '')) <= 120 and length(coalesce("billing_details"."address", '')) <= 200)
);
--> statement-breakpoint
CREATE TABLE "host_billing_methods" (
	"user_id" text PRIMARY KEY NOT NULL,
	"stripe_customer_id" text NOT NULL,
	"setup_session_id" text,
	"payment_method_id" text,
	"type" "billing_method_type",
	"label" text,
	"expires" text,
	"consented_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "host_billing_methods_ids" CHECK ("host_billing_methods"."stripe_customer_id" ~ '^cus_[A-Za-z0-9]+$' and ("host_billing_methods"."payment_method_id" is null or "host_billing_methods"."payment_method_id" ~ '^pm_[A-Za-z0-9]+$'))
);
--> statement-breakpoint
ALTER TABLE "fee_invoices" ADD COLUMN "checkout_session_id" text;--> statement-breakpoint
ALTER TABLE "fee_invoices" ADD COLUMN "payment_intent_id" text;--> statement-breakpoint
ALTER TABLE "fee_invoices" ADD COLUMN "auto_charge_failed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "host_profiles" ADD COLUMN "kind" "host_kind" DEFAULT 'private_host' NOT NULL;--> statement-breakpoint
ALTER TABLE "host_profiles" ADD COLUMN "organisation_name" text;--> statement-breakpoint
ALTER TABLE "host_profiles" ADD COLUMN "room_limit" integer;--> statement-breakpoint
ALTER TABLE "billing_details" ADD CONSTRAINT "billing_details_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "host_billing_methods" ADD CONSTRAINT "host_billing_methods_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "host_billing_methods_customer_uq" ON "host_billing_methods" USING btree ("stripe_customer_id");--> statement-breakpoint
ALTER TABLE "host_profiles" ADD CONSTRAINT "host_profiles_room_limit" CHECK ("host_profiles"."room_limit" is null or "host_profiles"."room_limit" between 1 and 2000);--> statement-breakpoint
ALTER TABLE "host_profiles" ADD CONSTRAINT "host_profiles_org_name" CHECK (length(coalesce("host_profiles"."organisation_name", '')) <= 120);