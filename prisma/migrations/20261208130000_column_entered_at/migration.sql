ALTER TABLE "tasks" ADD COLUMN "column_entered_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
UPDATE "tasks" SET "column_entered_at" = "created_at";
