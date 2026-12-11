ALTER TABLE "listing_photos" ADD COLUMN "sha256" text;--> statement-breakpoint
CREATE INDEX "listing_photos_sha_idx" ON "listing_photos" USING btree ("sha256");