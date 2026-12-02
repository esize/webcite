CREATE TABLE "corrections" (
	"correction_id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "corrections_correction_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"thread_id" integer NOT NULL,
	"post_id" integer,
	"field" text NOT NULL,
	"value" jsonb NOT NULL,
	"created_by_discord_id" text NOT NULL,
	"created_by_name" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"reverted_at" timestamp with time zone,
	"reverted_by_discord_id" text
);
--> statement-breakpoint
CREATE INDEX "corrections_thread_id_index" ON "corrections" ("thread_id");--> statement-breakpoint
ALTER TABLE "corrections" ADD CONSTRAINT "corrections_thread_id_threads_thread_id_fkey" FOREIGN KEY ("thread_id") REFERENCES "threads"("thread_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "corrections" ADD CONSTRAINT "corrections_post_id_posts_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("post_id") ON DELETE CASCADE;