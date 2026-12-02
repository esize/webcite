CREATE TABLE "draft_images" (
	"image_id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "draft_images_image_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"user_id" text NOT NULL,
	"draft_id" integer NOT NULL,
	"content_type" text NOT NULL,
	"data" bytea NOT NULL,
	"byte_size" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "draft_images_draft_id_index" ON "draft_images" ("draft_id");--> statement-breakpoint
ALTER TABLE "draft_images" ADD CONSTRAINT "draft_images_user_id_auth_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth_user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "draft_images" ADD CONSTRAINT "draft_images_draft_id_drafts_draft_id_fkey" FOREIGN KEY ("draft_id") REFERENCES "drafts"("draft_id") ON DELETE CASCADE;