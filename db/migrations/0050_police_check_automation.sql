ALTER TABLE "host_background_checks" ADD COLUMN "invite_url" text;--> statement-breakpoint
ALTER TABLE "host_background_checks" ADD COLUMN "provider_status" text;--> statement-breakpoint
ALTER TABLE "host_background_checks" ADD COLUMN "result_ready_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "host_background_checks_external_uq" ON "host_background_checks" USING btree ("provider","external_ref") WHERE "host_background_checks"."external_ref" is not null;--> statement-breakpoint
ALTER TABLE "host_background_checks" ADD CONSTRAINT "host_background_checks_provider_status" CHECK (length(coalesce("host_background_checks"."provider_status", '')) <= 60);