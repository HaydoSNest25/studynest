CREATE TYPE "public"."security_event_type" AS ENUM('sign_in_failed', 'code_failed', 'rate_limited', 'permission_denied', 'captcha_failed', 'blocked_ip', 'admin_signed_in');--> statement-breakpoint
CREATE TYPE "public"."staff_permission" AS ENUM('hosts', 'listings', 'students', 'money', 'messages', 'enquiries', 'privacy', 'campuses', 'tech');--> statement-breakpoint
CREATE TABLE "blocked_ips" (
	"ip" text PRIMARY KEY NOT NULL,
	"reason" text NOT NULL,
	"blocked_by" text,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "blocked_ips_ip_length" CHECK (length("blocked_ips"."ip") <= 64),
	CONSTRAINT "blocked_ips_reason_present" CHECK (length(trim("blocked_ips"."reason")) > 0)
);
--> statement-breakpoint
CREATE TABLE "security_events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"type" "security_event_type" NOT NULL,
	"ip" text,
	"user_id" text,
	"path" text,
	"detail" jsonb,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "security_events_ip_length" CHECK (length(coalesce("security_events"."ip", '')) <= 64),
	CONSTRAINT "security_events_path_length" CHECK (length(coalesce("security_events"."path", '')) <= 200)
);
--> statement-breakpoint
CREATE TABLE "staff_permissions" (
	"user_id" text NOT NULL,
	"permission" "staff_permission" NOT NULL,
	"granted_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "blocked_ips" ADD CONSTRAINT "blocked_ips_blocked_by_users_id_fk" FOREIGN KEY ("blocked_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "security_events" ADD CONSTRAINT "security_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_permissions" ADD CONSTRAINT "staff_permissions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_permissions" ADD CONSTRAINT "staff_permissions_granted_by_users_id_fk" FOREIGN KEY ("granted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "security_events_time_idx" ON "security_events" USING btree ("occurred_at");--> statement-breakpoint
CREATE INDEX "security_events_ip_idx" ON "security_events" USING btree ("ip","occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX "staff_permissions_uq" ON "staff_permissions" USING btree ("user_id","permission");--> statement-breakpoint
-- Existing staff keep doing everything they do today; admins can untick jobs afterwards.
INSERT INTO "staff_permissions" ("user_id", "permission")
SELECT r."user_id", p.perm::staff_permission
FROM "user_roles" r
CROSS JOIN unnest(enum_range(NULL::staff_permission)) AS p(perm)
WHERE r."role" = 'staff'
ON CONFLICT DO NOTHING;
