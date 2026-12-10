CREATE TABLE "editions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type" varchar(10) NOT NULL,
	"date" varchar(10) NOT NULL,
	"language" varchar(2) NOT NULL,
	"title" text NOT NULL,
	"content" text NOT NULL,
	"article_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" varchar(10) DEFAULT 'draft' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "editions_type_check" CHECK ("editions"."type" IN ('morning', 'noon', 'evening', 'daily')),
	CONSTRAINT "editions_language_check" CHECK ("editions"."language" IN ('fr', 'en')),
	CONSTRAINT "editions_status_check" CHECK ("editions"."status" IN ('draft', 'published'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "editions_type_date_language_unique" ON "editions" USING btree ("type","date","language");--> statement-breakpoint
CREATE INDEX "editions_date_idx" ON "editions" USING btree ("date");