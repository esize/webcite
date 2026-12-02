CREATE TABLE "attachments" (
	"attachment_id" integer PRIMARY KEY,
	"post_id" integer NOT NULL,
	"filename" text NOT NULL,
	"file_size" integer NOT NULL,
	"file_status" text DEFAULT 'pending' NOT NULL,
	"hidden_at" timestamp with time zone,
	"removal_confirmed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "post_versions" (
	"version_id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "post_versions_version_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"post_id" integer NOT NULL,
	"message" text NOT NULL,
	"first_seen_at" timestamp with time zone NOT NULL,
	"last_seen_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "posts" (
	"post_id" integer PRIMARY KEY,
	"thread_id" integer NOT NULL,
	"position" integer NOT NULL,
	"author_id" integer NOT NULL,
	"author_name" text NOT NULL,
	"posted_at" timestamp with time zone NOT NULL,
	"edited_at" timestamp with time zone,
	"checked_at" timestamp with time zone NOT NULL,
	"hidden_at" timestamp with time zone,
	"removal_confirmed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "removed_items" (
	"kind" text,
	"item_id" integer,
	"deleted_at" timestamp with time zone NOT NULL,
	CONSTRAINT "removed_items_pkey" PRIMARY KEY("kind","item_id")
);
--> statement-breakpoint
CREATE TABLE "sync_runs" (
	"run_id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "sync_runs_run_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"kind" text NOT NULL,
	"status" text NOT NULL,
	"stop_reason" text,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "threads" (
	"thread_id" integer PRIMARY KEY,
	"node_id" integer NOT NULL,
	"title" text NOT NULL,
	"prefix" text,
	"author_id" integer NOT NULL,
	"author_name" text NOT NULL,
	"posted_at" timestamp with time zone NOT NULL,
	"last_post_at" timestamp with time zone NOT NULL,
	"last_post_id" integer NOT NULL,
	"first_post_id" integer NOT NULL,
	"reply_count" integer NOT NULL,
	"needs_scope_review" boolean DEFAULT false NOT NULL,
	"checked_at" timestamp with time zone NOT NULL,
	"hidden_at" timestamp with time zone,
	"removal_confirmed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "attachments_post_id_index" ON "attachments" ("post_id");--> statement-breakpoint
CREATE INDEX "post_versions_post_id_version_id_index" ON "post_versions" ("post_id","version_id");--> statement-breakpoint
CREATE INDEX "posts_thread_id_position_index" ON "posts" ("thread_id","position");--> statement-breakpoint
CREATE INDEX "sync_runs_kind_run_id_index" ON "sync_runs" ("kind","run_id");--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_post_id_posts_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("post_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "post_versions" ADD CONSTRAINT "post_versions_post_id_posts_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("post_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_thread_id_threads_thread_id_fkey" FOREIGN KEY ("thread_id") REFERENCES "threads"("thread_id") ON DELETE CASCADE;