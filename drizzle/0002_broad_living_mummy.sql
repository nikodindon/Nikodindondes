CREATE TABLE "summary_queue" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"article_id" uuid NOT NULL,
	"priority" integer DEFAULT 0 NOT NULL,
	"status" varchar(10) DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"error" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"processed_at" timestamp,
	CONSTRAINT "summary_queue_status_check" CHECK ("summary_queue"."status" IN ('pending', 'processing', 'done', 'failed'))
);
--> statement-breakpoint
ALTER TABLE "summary_queue" ADD CONSTRAINT "summary_queue_article_id_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "summary_queue_article_unique" ON "summary_queue" USING btree ("article_id");--> statement-breakpoint
CREATE INDEX "summary_queue_status_priority_idx" ON "summary_queue" USING btree ("status","priority");