ALTER TABLE "host_profiles" ADD COLUMN "photo_key" text;--> statement-breakpoint
ALTER TABLE "host_profiles" ADD COLUMN "photo_approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "host_profiles" ADD COLUMN "photo_approved_by" text;--> statement-breakpoint
ALTER TABLE "host_profiles" ADD CONSTRAINT "host_profiles_photo_approved_by_users_id_fk" FOREIGN KEY ("photo_approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;