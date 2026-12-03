ALTER TABLE "comments" ADD COLUMN "reply_to" JSONB;
ALTER TABLE "comments" ADD COLUMN "reactions" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "comments" ADD COLUMN "pinned_label" TEXT;
ALTER TABLE "comments" ADD COLUMN "pinned_at" TIMESTAMP(3);
ALTER TABLE "comments" ADD COLUMN "edited_at" TIMESTAMP(3);
CREATE INDEX "comments_scope_pinned_at_idx" ON "comments"("scope", "pinned_at");
