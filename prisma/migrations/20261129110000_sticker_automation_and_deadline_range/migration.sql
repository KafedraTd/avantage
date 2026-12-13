ALTER TABLE "tasks"
    ALTER COLUMN "priority" DROP DEFAULT,
    ALTER COLUMN "priority" DROP NOT NULL,
    ADD COLUMN "due_start_date" DATE,
    ADD CONSTRAINT "tasks_deadline_range_check"
        CHECK ("due_start_date" IS NULL OR ("due_date" IS NOT NULL AND "due_start_date" <= "due_date"));

CREATE TABLE "board_sticker_automations" (
    "project_id" UUID NOT NULL,
    "group_name" TEXT NOT NULL,
    "require_on_create" BOOLEAN NOT NULL DEFAULT false,
    "default_sticker_id" UUID,
    CONSTRAINT "board_sticker_automations_pkey" PRIMARY KEY ("project_id", "group_name"),
    CONSTRAINT "board_sticker_automations_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "board_sticker_automations_default_sticker_id_fkey" FOREIGN KEY ("default_sticker_id") REFERENCES "stickers"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "board_sticker_automations_default_sticker_id_idx" ON "board_sticker_automations"("default_sticker_id");
