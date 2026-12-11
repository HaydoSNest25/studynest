CREATE TYPE "public"."deletion_request_status" AS ENUM('requested', 'cancelled', 'completed', 'refused');--> statement-breakpoint
CREATE TABLE "deletion_requests" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"user_id" text,
	"account_number" text,
	"status" "deletion_request_status" DEFAULT 'requested' NOT NULL,
	"reason" text,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	"decided_by" text,
	"note" text,
	CONSTRAINT "deletion_requests_text_length" CHECK (length(coalesce("deletion_requests"."reason", '')) <= 1000 and length(coalesce("deletion_requests"."note", '')) <= 1000)
);
--> statement-breakpoint
ALTER TABLE "deletion_requests" ADD CONSTRAINT "deletion_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deletion_requests" ADD CONSTRAINT "deletion_requests_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "deletion_requests_status_idx" ON "deletion_requests" USING btree ("status","requested_at");--> statement-breakpoint
CREATE UNIQUE INDEX "deletion_requests_one_open" ON "deletion_requests" USING btree ("user_id") WHERE "deletion_requests"."status" = 'requested';