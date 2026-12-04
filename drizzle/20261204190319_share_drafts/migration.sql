ALTER TABLE "drafts" ADD COLUMN "share_token" text;--> statement-breakpoint
ALTER TABLE "drafts" ADD CONSTRAINT "drafts_share_token_key" UNIQUE("share_token");