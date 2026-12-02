CREATE TABLE "site_settings" (
	"key" text PRIMARY KEY,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "template_versions" (
	"version_id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "template_versions_version_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"template_id" integer NOT NULL,
	"snapshot" jsonb NOT NULL,
	"restored_version_id" integer,
	"created_by_discord_id" text NOT NULL,
	"created_by_name" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "templates" (
	"template_id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "templates_template_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"kind" text NOT NULL,
	"card_tag" text,
	"forum_ids" jsonb DEFAULT '[]' NOT NULL,
	"content" jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "drafts" ADD COLUMN "kind" text;--> statement-breakpoint
ALTER TABLE "drafts" ADD COLUMN "template_id" integer;--> statement-breakpoint
ALTER TABLE "drafts" ADD COLUMN "case_thread_id" integer;--> statement-breakpoint
CREATE INDEX "template_versions_template_id_version_id_index" ON "template_versions" ("template_id","version_id");--> statement-breakpoint
ALTER TABLE "drafts" ADD CONSTRAINT "drafts_template_id_templates_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "templates"("template_id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "drafts" ADD CONSTRAINT "drafts_case_thread_id_threads_thread_id_fkey" FOREIGN KEY ("case_thread_id") REFERENCES "threads"("thread_id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "template_versions" ADD CONSTRAINT "template_versions_template_id_templates_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "templates"("template_id") ON DELETE CASCADE;