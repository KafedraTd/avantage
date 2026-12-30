ALTER TABLE "comments" ALTER COLUMN "task_id" DROP NOT NULL;
ALTER TABLE "comments" ADD COLUMN "scope" TEXT NOT NULL DEFAULT 'task';
ALTER TABLE "comments" ADD COLUMN "project_id" UUID;
ALTER TABLE "comments" ADD CONSTRAINT "comments_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE;
CREATE INDEX "comments_scope_task_id_created_at_idx" ON "comments"("scope", "task_id", "created_at");
CREATE INDEX "comments_scope_project_id_created_at_idx" ON "comments"("scope", "project_id", "created_at");
CREATE INDEX "comments_scope_created_at_idx" ON "comments"("scope", "created_at");
