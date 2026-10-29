ALTER TABLE "accounts" ADD COLUMN "login_url" text DEFAULT '' NOT NULL;--> statement-breakpoint
UPDATE "accounts" SET "login_url" = "url";
