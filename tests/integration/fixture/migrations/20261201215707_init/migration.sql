CREATE TABLE "search_fixture" (
	"id" integer PRIMARY KEY,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"court" text NOT NULL
);
--> statement-breakpoint
CREATE INDEX "search_fixture_idx" ON "search_fixture" USING paradedb ("id","title","body",(("court")::pdb.literal));