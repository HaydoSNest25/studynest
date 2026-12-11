CREATE TYPE "public"."reference_status" AS ENUM('requested', 'written', 'declined');--> statement-breakpoint
CREATE TABLE "stay_references" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"booking_id" bigint NOT NULL,
	"student_id" text NOT NULL,
	"host_id" text NOT NULL,
	"status" "reference_status" DEFAULT 'requested' NOT NULL,
	"would_host_again" boolean,
	"letter" text,
	"share_code" text,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"answered_at" timestamp with time zone,
	"hidden_at" timestamp with time zone,
	"hidden_by" text
);
--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN "aspects" jsonb;--> statement-breakpoint
ALTER TABLE "stay_references" ADD CONSTRAINT "stay_references_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stay_references" ADD CONSTRAINT "stay_references_student_id_users_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stay_references" ADD CONSTRAINT "stay_references_host_id_users_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stay_references" ADD CONSTRAINT "stay_references_hidden_by_users_id_fk" FOREIGN KEY ("hidden_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "stay_references_booking_uq" ON "stay_references" USING btree ("booking_id");--> statement-breakpoint
CREATE UNIQUE INDEX "stay_references_share_uq" ON "stay_references" USING btree ("share_code");--> statement-breakpoint
CREATE INDEX "stay_references_student_idx" ON "stay_references" USING btree ("student_id");