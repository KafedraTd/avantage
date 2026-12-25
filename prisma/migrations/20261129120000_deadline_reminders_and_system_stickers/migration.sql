CREATE TYPE "SystemStickerGroup" AS ENUM ('assignee', 'deadline', 'priority');

CREATE TABLE "board_system_sticker_automations" (
    "project_id" UUID NOT NULL,
    "group" "SystemStickerGroup" NOT NULL,
    "require_on_create" BOOLEAN NOT NULL DEFAULT false,
    "default_value" TEXT,
    "time_zone" TEXT,
    CONSTRAINT "board_system_sticker_automations_pkey" PRIMARY KEY ("project_id", "group"),
    CONSTRAINT "board_system_sticker_automations_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

ALTER TABLE "tasks"
    ADD COLUMN "due_time" VARCHAR(5),
    ADD COLUMN "due_start_time" VARCHAR(5),
    ADD COLUMN "due_time_zone" TEXT,
    ADD COLUMN "reminder_minutes" INTEGER,
    ADD COLUMN "remind_at" TIMESTAMPTZ(3),
    ADD COLUMN "reminder_dismissed" BOOLEAN NOT NULL DEFAULT false,
    ADD CONSTRAINT "tasks_deadline_options_check" CHECK (
        ("due_date" IS NOT NULL OR ("due_time" IS NULL AND "reminder_minutes" IS NULL))
        AND ("due_start_time" IS NULL OR ("due_start_date" IS NOT NULL AND "due_time" IS NOT NULL))
        AND (("due_time_zone" IS NOT NULL) = ("due_time" IS NOT NULL OR "reminder_minutes" IS NOT NULL))
        AND (("remind_at" IS NOT NULL) = ("reminder_minutes" IS NOT NULL))
    );

CREATE INDEX "tasks_assignee_id_remind_at_idx" ON "tasks"("assignee_id", "remind_at");
