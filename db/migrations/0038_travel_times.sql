CREATE TABLE "travel_times" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"listing_id" bigint NOT NULL,
	"campus_id" bigint NOT NULL,
	"mode" text NOT NULL,
	"origin" text NOT NULL,
	"seconds" integer,
	"metres" integer,
	"computed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "travel_times_mode" CHECK ("travel_times"."mode" in ('walk', 'bike', 'drive', 'transit'))
);
--> statement-breakpoint
ALTER TABLE "travel_times" ADD CONSTRAINT "travel_times_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "travel_times" ADD CONSTRAINT "travel_times_campus_id_campuses_id_fk" FOREIGN KEY ("campus_id") REFERENCES "public"."campuses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "travel_times_uq" ON "travel_times" USING btree ("listing_id","campus_id","mode");--> statement-breakpoint
CREATE INDEX "travel_times_computed_idx" ON "travel_times" USING btree ("computed_at");