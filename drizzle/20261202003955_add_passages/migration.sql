CREATE TABLE "passages" (
	"passage_id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "passages_passage_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"version_id" integer NOT NULL,
	"ordinal" integer NOT NULL,
	"label" text,
	"text_hash" text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "passages_version_id_ordinal_index" ON "passages" ("version_id","ordinal");--> statement-breakpoint
ALTER TABLE "passages" ADD CONSTRAINT "passages_version_id_post_versions_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "post_versions"("version_id") ON DELETE CASCADE;