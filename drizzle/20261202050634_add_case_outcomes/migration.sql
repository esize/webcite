ALTER TABLE "case_details" ADD COLUMN "outcome" text DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE "case_details" ADD COLUMN "filed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "case_details" ADD COLUMN "decided_at" timestamp with time zone;