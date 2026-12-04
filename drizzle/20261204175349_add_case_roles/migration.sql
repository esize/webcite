CREATE TABLE "case_roles" (
	"case_role_id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "case_roles_case_role_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"thread_id" integer NOT NULL,
	"person_id" integer,
	"name" text NOT NULL,
	"role" text NOT NULL
);
--> statement-breakpoint
CREATE INDEX "case_roles_thread_id_index" ON "case_roles" ("thread_id");--> statement-breakpoint
CREATE INDEX "case_roles_person_id_index" ON "case_roles" ("person_id");--> statement-breakpoint
CREATE INDEX "case_roles_lower_name_index" ON "case_roles" (lower("name"));--> statement-breakpoint
ALTER TABLE "case_roles" ADD CONSTRAINT "case_roles_thread_id_threads_thread_id_fkey" FOREIGN KEY ("thread_id") REFERENCES "threads"("thread_id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "case_roles" ADD CONSTRAINT "case_roles_person_id_people_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "people"("person_id");