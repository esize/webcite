CREATE TABLE "draft_editors" (
	"draft_id" integer,
	"user_id" text,
	"joined_at" timestamp with time zone NOT NULL,
	CONSTRAINT "draft_editors_pkey" PRIMARY KEY("draft_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "drafts" ADD COLUMN "edit_token" text;--> statement-breakpoint
ALTER TABLE "drafts" ADD CONSTRAINT "drafts_edit_token_key" UNIQUE("edit_token");--> statement-breakpoint
CREATE INDEX "draft_editors_user_id_index" ON "draft_editors" ("user_id");--> statement-breakpoint
ALTER TABLE "draft_editors" ADD CONSTRAINT "draft_editors_draft_id_drafts_draft_id_fkey" FOREIGN KEY ("draft_id") REFERENCES "drafts"("draft_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "draft_editors" ADD CONSTRAINT "draft_editors_user_id_auth_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth_user"("id") ON DELETE CASCADE;