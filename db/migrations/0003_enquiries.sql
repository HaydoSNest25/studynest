CREATE TYPE "public"."enquiry_status" AS ENUM('new', 'in_progress', 'closed');--> statement-breakpoint
CREATE TYPE "public"."enquiry_topic" AS ENUM('hosting', 'student', 'institution', 'media', 'other');--> statement-breakpoint
CREATE TABLE "enquiries" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"topic" "enquiry_topic" NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text,
	"town" text,
	"message" text NOT NULL,
	"status" "enquiry_status" DEFAULT 'new' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "enquiries_message_length" CHECK (length("enquiries"."message") between 1 and 5000),
	CONSTRAINT "enquiries_name_length" CHECK (length("enquiries"."name") between 1 and 200)
);
--> statement-breakpoint
CREATE INDEX "enquiries_status_created_idx" ON "enquiries" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "enquiries_email_created_idx" ON "enquiries" USING btree (lower("email"),"created_at");