CREATE TABLE "task_transfer_rules" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "target_project_id" UUID NOT NULL,
    "target_column_id" UUID NOT NULL,
    "source_column_ids" JSONB NOT NULL DEFAULT '[]',
    "remove_assignees" BOOLEAN NOT NULL DEFAULT false,
    "remove_assignees_mode" TEXT NOT NULL DEFAULT 'all',
    "remove_assignee_ids" JSONB NOT NULL DEFAULT '[]',
    "add_assignee_ids" JSONB NOT NULL DEFAULT '[]',
    "remove_stickers" BOOLEAN NOT NULL DEFAULT false,
    "remove_stickers_mode" TEXT NOT NULL DEFAULT 'all',
    "remove_sticker_ids" JSONB NOT NULL DEFAULT '[]',
    "add_sticker_ids" JSONB NOT NULL DEFAULT '[]',
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "task_transfer_rules_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "task_transfer_rules_project_id_position_idx" ON "task_transfer_rules"("project_id", "position");
ALTER TABLE "task_transfer_rules" ADD CONSTRAINT "task_transfer_rules_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
