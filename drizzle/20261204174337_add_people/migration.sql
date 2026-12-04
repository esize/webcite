CREATE TABLE "people" (
	"person_id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "people_person_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"kind" text NOT NULL,
	"display_name" text NOT NULL,
	"merged_into_id" integer,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "person_aliases" (
	"alias_id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "person_aliases_alias_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"person_id" integer NOT NULL,
	"platform" text NOT NULL,
	"name" text NOT NULL,
	"forum_user_id" integer
);
--> statement-breakpoint
CREATE TABLE "person_changes" (
	"change_id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "person_changes_change_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"person_id" integer NOT NULL,
	"action" text NOT NULL,
	"detail" jsonb NOT NULL,
	"created_by_discord_id" text NOT NULL,
	"created_by_name" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "person_aliases_person_id_index" ON "person_aliases" ("person_id");--> statement-breakpoint
CREATE INDEX "person_aliases_lower_name_index" ON "person_aliases" (lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "person_aliases_forum_name_index" ON "person_aliases" ("forum_user_id","name") WHERE "forum_user_id" is not null;--> statement-breakpoint
CREATE INDEX "person_changes_person_id_index" ON "person_changes" ("person_id");--> statement-breakpoint
ALTER TABLE "people" ADD CONSTRAINT "people_merged_into_id_people_person_id_fkey" FOREIGN KEY ("merged_into_id") REFERENCES "people"("person_id");--> statement-breakpoint
ALTER TABLE "person_aliases" ADD CONSTRAINT "person_aliases_person_id_people_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "people"("person_id");--> statement-breakpoint
ALTER TABLE "person_changes" ADD CONSTRAINT "person_changes_person_id_people_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "people"("person_id");