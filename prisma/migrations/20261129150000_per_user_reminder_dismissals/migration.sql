CREATE TABLE "task_reminder_dismissals" (
    "task_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "reminder_revision" INTEGER NOT NULL,
    "remind_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_reminder_dismissals_pkey" PRIMARY KEY ("task_id", "user_id", "reminder_revision"),
    CONSTRAINT "task_reminder_dismissals_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "task_reminder_dismissals_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "task_reminder_dismissals_user_id_idx" ON "task_reminder_dismissals"("user_id");
