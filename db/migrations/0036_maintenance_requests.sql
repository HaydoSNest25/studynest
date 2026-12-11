CREATE TYPE "public"."maintenance_category" AS ENUM('plumbing', 'electrical', 'appliance', 'heating_cooling', 'pests', 'locks_security', 'internet', 'furniture', 'other');--> statement-breakpoint
CREATE TYPE "public"."maintenance_status" AS ENUM('open', 'acknowledged', 'in_progress', 'resolved');--> statement-breakpoint
CREATE TYPE "public"."maintenance_urgency" AS ENUM('urgent', 'soon', 'routine');--> statement-breakpoint
CREATE TABLE "maintenance_requests" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"booking_id" bigint NOT NULL,
	"student_id" text NOT NULL,
	"host_id" text NOT NULL,
	"category" "maintenance_category" NOT NULL,
	"urgency" "maintenance_urgency" NOT NULL,
	"description" text NOT NULL,
	"status" "maintenance_status" DEFAULT 'open' NOT NULL,
	"host_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"acknowledged_at" timestamp with time zone,
	"resolved_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "maintenance_description_length" CHECK (length("maintenance_requests"."description") between 10 and 2000),
	CONSTRAINT "maintenance_note_length" CHECK (length(coalesce("maintenance_requests"."host_note", '')) <= 1000)
);
--> statement-breakpoint
ALTER TABLE "maintenance_requests" ADD CONSTRAINT "maintenance_requests_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "maintenance_requests" ADD CONSTRAINT "maintenance_requests_student_id_users_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "maintenance_requests" ADD CONSTRAINT "maintenance_requests_host_id_users_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "maintenance_booking_idx" ON "maintenance_requests" USING btree ("booking_id","created_at");--> statement-breakpoint
CREATE INDEX "maintenance_open_idx" ON "maintenance_requests" USING btree ("status","created_at");