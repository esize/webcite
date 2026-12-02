CREATE TABLE "case_details" (
	"thread_id" integer PRIMARY KEY,
	"case_type" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "filings" (
	"post_id" integer PRIMARY KEY,
	"thread_id" integer NOT NULL,
	"type" text NOT NULL,
	"detail" text,
	"side" text
);
--> statement-breakpoint
CREATE INDEX "filings_thread_id_index" ON "filings" ("thread_id");--> statement-breakpoint
CREATE INDEX "filings_type_index" ON "filings" ("type");--> statement-breakpoint
ALTER TABLE "case_details" ADD CONSTRAINT "case_details_thread_id_threads_thread_id_fkey" FOREIGN KEY ("thread_id") REFERENCES "threads"("thread_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "filings" ADD CONSTRAINT "filings_post_id_posts_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("post_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "filings" ADD CONSTRAINT "filings_thread_id_threads_thread_id_fkey" FOREIGN KEY ("thread_id") REFERENCES "threads"("thread_id") ON DELETE CASCADE;