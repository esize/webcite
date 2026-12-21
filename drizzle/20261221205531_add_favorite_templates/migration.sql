CREATE TABLE "favorite_templates" (
	"user_id" text,
	"template_id" integer,
	"saved_at" timestamp with time zone NOT NULL,
	CONSTRAINT "favorite_templates_pkey" PRIMARY KEY("user_id","template_id")
);
--> statement-breakpoint
ALTER TABLE "favorite_templates" ADD CONSTRAINT "favorite_templates_user_id_auth_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth_user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "favorite_templates" ADD CONSTRAINT "favorite_templates_template_id_templates_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "templates"("template_id") ON DELETE CASCADE;