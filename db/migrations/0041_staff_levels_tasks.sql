CREATE TYPE "public"."staff_task_kind" AS ENUM('manual', 'enquiry', 'host', 'listing', 'student', 'message', 'job_application');--> statement-breakpoint
CREATE TYPE "public"."staff_task_status" AS ENUM('open', 'done');--> statement-breakpoint
ALTER TYPE "public"."role" ADD VALUE 'owner';--> statement-breakpoint
CREATE TABLE "staff_tasks" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"kind" "staff_task_kind" NOT NULL,
	"ref_id" text,
	"title" text NOT NULL,
	"note" text,
	"assignee_id" text,
	"created_by" text,
	"due_on" date,
	"status" "staff_task_status" DEFAULT 'open' NOT NULL,
	"done_by" text,
	"done_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "staff_tasks" ADD CONSTRAINT "staff_tasks_assignee_id_users_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_tasks" ADD CONSTRAINT "staff_tasks_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_tasks" ADD CONSTRAINT "staff_tasks_done_by_users_id_fk" FOREIGN KEY ("done_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "staff_tasks_assignee_idx" ON "staff_tasks" USING btree ("assignee_id","status");--> statement-breakpoint
CREATE INDEX "staff_tasks_ref_idx" ON "staff_tasks" USING btree ("kind","ref_id");