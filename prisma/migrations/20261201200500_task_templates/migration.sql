CREATE TABLE "task_templates" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "priority" "Priority",
    "responsible_id" UUID,
    "assignee_ids" JSONB NOT NULL DEFAULT '[]',
    "sticker_ids" JSONB NOT NULL DEFAULT '[]',
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "task_templates_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "task_templates_project_id_position_idx" ON "task_templates"("project_id", "position");
ALTER TABLE "task_templates" ADD CONSTRAINT "task_templates_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
