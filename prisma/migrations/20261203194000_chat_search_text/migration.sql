ALTER TABLE "comments" ADD COLUMN "attachment_count" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "comments" ADD COLUMN "search_text" TEXT NOT NULL DEFAULT '';
UPDATE "comments" SET "attachment_count" = jsonb_array_length("attachments");
UPDATE "comments" SET "search_text" =
  regexp_replace(
  regexp_replace(
  regexp_replace(
  regexp_replace("content", '\[([^\]]+)\]\((https?://[^\s)]+)\)', '\1', 'g'),
  '\*\*([^*\n]+)\*\*', '\1', 'g'),
  '\*([^*\n]+)\*', '\1', 'g'),
  '~~([^~\n]+)~~', '\1', 'g')
  || CASE WHEN jsonb_array_length("attachments") > 0 THEN E'\n' || (
    SELECT string_agg("value"->>'name', E'\n') FROM jsonb_array_elements("attachments") AS "value"
  ) ELSE '' END;
CREATE INDEX "comments_scope_attachment_count_idx" ON "comments"("scope", "attachment_count");
