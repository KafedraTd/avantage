ALTER TABLE "projects"
ADD COLUMN "move_completed_enabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "complete_on_move_enabled" BOOLEAN NOT NULL DEFAULT false;
