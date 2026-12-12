ALTER TYPE "public"."property_proof_type" ADD VALUE 'business_registration';--> statement-breakpoint
ALTER TYPE "public"."property_proof_type" ADD VALUE 'organisation_authority';--> statement-breakpoint
CREATE TABLE "page_views" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"day" date NOT NULL,
	"visitor" text NOT NULL,
	"path" text NOT NULL,
	"referrer" text,
	"source" text,
	"device" text NOT NULL,
	"lang" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "page_views_sizes" CHECK (length("page_views"."visitor") = 16 and length("page_views"."path") <= 200 and coalesce(length("page_views"."referrer"), 0) <= 120 and coalesce(length("page_views"."source"), 0) <= 60),
	CONSTRAINT "page_views_device" CHECK ("page_views"."device" in ('mobile', 'tablet', 'desktop'))
);
--> statement-breakpoint
CREATE TABLE "staff_presence" (
	"user_id" text PRIMARY KEY NOT NULL,
	"seen_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "host_profiles" ADD COLUMN "organisation_abn" text;--> statement-breakpoint
ALTER TABLE "staff_presence" ADD CONSTRAINT "staff_presence_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "page_views_day_idx" ON "page_views" USING btree ("day","visitor");--> statement-breakpoint
ALTER TABLE "host_profiles" ADD CONSTRAINT "host_profiles_org_abn" CHECK ("host_profiles"."organisation_abn" is null or "host_profiles"."organisation_abn" ~ '^[0-9]{11}$');