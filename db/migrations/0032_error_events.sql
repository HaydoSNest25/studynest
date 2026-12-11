CREATE TABLE "error_events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"fingerprint" text NOT NULL,
	"message" text NOT NULL,
	"route" text NOT NULL,
	"kind" text NOT NULL,
	"digest" text,
	"count" integer DEFAULT 1 NOT NULL,
	"first_seen" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	"resolved_by" text,
	"notified_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "error_events" ADD CONSTRAINT "error_events_resolved_by_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "error_events_fingerprint_uq" ON "error_events" USING btree ("fingerprint");--> statement-breakpoint
CREATE INDEX "error_events_open_idx" ON "error_events" USING btree ("resolved_at","last_seen");