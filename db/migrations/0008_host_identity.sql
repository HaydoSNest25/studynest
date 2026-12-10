CREATE TYPE "public"."identity_session_status" AS ENUM('requires_input', 'processing', 'verified', 'canceled');--> statement-breakpoint
ALTER TYPE "public"."identity_check_method" ADD VALUE 'stripe_identity';--> statement-breakpoint
CREATE TABLE "host_identity_sessions" (
	"user_id" text PRIMARY KEY NOT NULL,
	"stripe_session_id" text NOT NULL,
	"livemode" boolean DEFAULT false NOT NULL,
	"status" "identity_session_status" DEFAULT 'requires_input' NOT NULL,
	"last_error_code" text,
	"name_matches" boolean,
	"adult" boolean,
	"checked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "host_identity_sessions_test_mode_only" CHECK ("host_identity_sessions"."livemode" = false),
	CONSTRAINT "host_identity_sessions_id_format" CHECK ("host_identity_sessions"."stripe_session_id" ~ '^vs_[A-Za-z0-9]+$')
);
--> statement-breakpoint
ALTER TABLE "identity_checks" ALTER COLUMN "document_type" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "host_identity_sessions" ADD CONSTRAINT "host_identity_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "host_identity_sessions_stripe_uq" ON "host_identity_sessions" USING btree ("stripe_session_id");