CREATE TABLE "translation_usage" (
	"month" text PRIMARY KEY NOT NULL,
	"chars" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "translations" (
	"lang" text NOT NULL,
	"hash" text NOT NULL,
	"source" text NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "translations_lang_hash_pk" PRIMARY KEY("lang","hash")
);
