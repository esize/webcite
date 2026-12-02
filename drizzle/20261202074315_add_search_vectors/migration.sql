CREATE EXTENSION IF NOT EXISTS vector;--> statement-breakpoint
CREATE TABLE "search_vectors" (
	"vector_id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "search_vectors_vector_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"thread_id" integer NOT NULL,
	"post_id" integer NOT NULL,
	"passage_id" integer NOT NULL,
	"section" text,
	"body" text NOT NULL,
	"body_hash" text NOT NULL,
	"model" text NOT NULL,
	"embedding" vector(1024)
);
--> statement-breakpoint
CREATE INDEX "search_vectors_thread_id_index" ON "search_vectors" ("thread_id");--> statement-breakpoint
CREATE INDEX "search_vectors_body_hash_index" ON "search_vectors" ("body_hash");--> statement-breakpoint
CREATE INDEX "search_vectors_embedding_idx" ON "search_vectors" USING hnsw ("embedding" vector_cosine_ops);--> statement-breakpoint
ALTER TABLE "search_vectors" ADD CONSTRAINT "search_vectors_thread_id_threads_thread_id_fkey" FOREIGN KEY ("thread_id") REFERENCES "threads"("thread_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "search_vectors" ADD CONSTRAINT "search_vectors_post_id_posts_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("post_id") ON DELETE CASCADE;