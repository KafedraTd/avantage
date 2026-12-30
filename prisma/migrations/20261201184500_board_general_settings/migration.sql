ALTER TABLE "projects"
ADD COLUMN "move_completed_column_id" UUID,
ADD COLUMN "complete_on_move_column_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "archive_completed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "show_column_task_count" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "show_comment_count" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "show_task_id" BOOLEAN NOT NULL DEFAULT false;
