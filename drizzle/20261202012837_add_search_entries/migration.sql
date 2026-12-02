CREATE TABLE "search_entries" (
	"entry_id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "search_entries_entry_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"thread_id" integer NOT NULL,
	"post_id" integer,
	"passage_id" integer,
	"kind" text NOT NULL,
	"is_primary" boolean NOT NULL,
	"text" text NOT NULL
);
--> statement-breakpoint
CREATE INDEX "search_entries_thread_id_index" ON "search_entries" ("thread_id");--> statement-breakpoint
CREATE INDEX "search_entries_text_idx" ON "search_entries" USING paradedb ("entry_id","text");--> statement-breakpoint
ALTER TABLE "search_entries" ADD CONSTRAINT "search_entries_thread_id_threads_thread_id_fkey" FOREIGN KEY ("thread_id") REFERENCES "threads"("thread_id") ON DELETE CASCADE;