CREATE SEQUENCE IF NOT EXISTS "account_number_seq" START 1 MAXVALUE 8999999 NO CYCLE;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "account_number" text DEFAULT ('AC-' || ((nextval('account_number_seq') * 7919 + 1000003) % 9000000 + 1000000)::text) NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "users_account_number_uq" ON "users" USING btree ("account_number");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_account_number_format" CHECK ("users"."account_number" ~ '^AC-[0-9]{7}$');