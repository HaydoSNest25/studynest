CREATE TYPE "public"."gender_identity" AS ENUM('woman', 'man', 'non_binary', 'self_described', 'prefer_not');--> statement-breakpoint
CREATE TYPE "public"."household_gender" AS ENUM('anyone', 'women', 'women_non_binary', 'men');--> statement-breakpoint
ALTER TABLE "host_profiles" ADD COLUMN "household_gender" "household_gender" DEFAULT 'anyone' NOT NULL;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "gender" "gender_identity";--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "gender_described" text;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "pronouns" text;