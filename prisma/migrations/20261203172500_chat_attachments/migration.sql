ALTER TABLE "comments" ADD COLUMN "attachments" JSONB NOT NULL DEFAULT '[]'::jsonb;
