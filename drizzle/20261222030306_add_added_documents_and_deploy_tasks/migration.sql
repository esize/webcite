CREATE TABLE "added_documents" (
	"thread_id" integer PRIMARY KEY,
	"node_id" integer,
	"unavailable_at" timestamp with time zone,
	"town" text,
	"forum" integer,
	"label" text,
	"added_by_discord_id" text NOT NULL,
	"added_by_name" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "deploy_tasks" (
	"name" text PRIMARY KEY,
	"finished_at" timestamp with time zone NOT NULL
);
