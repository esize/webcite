CREATE TABLE "filing_citations" (
	"citation_id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "filing_citations_citation_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"thread_id" integer NOT NULL,
	"post_id" integer NOT NULL,
	"cited_thread_id" integer,
	"cited_post_id" integer,
	"case_number" text
);
--> statement-breakpoint
ALTER TABLE "case_details" ADD COLUMN "appeal_of_thread_id" integer;--> statement-breakpoint
ALTER TABLE "case_details" ADD COLUMN "appeal_of_post_id" integer;--> statement-breakpoint
ALTER TABLE "case_details" ADD COLUMN "appeal_of_case_number" text;--> statement-breakpoint
CREATE INDEX "filing_citations_thread_id_index" ON "filing_citations" ("thread_id");--> statement-breakpoint
CREATE INDEX "filing_citations_cited_thread_id_index" ON "filing_citations" ("cited_thread_id");--> statement-breakpoint
CREATE INDEX "filing_citations_cited_post_id_index" ON "filing_citations" ("cited_post_id");--> statement-breakpoint
CREATE INDEX "filing_citations_case_number_index" ON "filing_citations" ("case_number");--> statement-breakpoint
ALTER TABLE "filing_citations" ADD CONSTRAINT "filing_citations_thread_id_threads_thread_id_fkey" FOREIGN KEY ("thread_id") REFERENCES "threads"("thread_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "filing_citations" ADD CONSTRAINT "filing_citations_post_id_posts_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("post_id") ON DELETE CASCADE;