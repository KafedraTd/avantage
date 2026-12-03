-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "archived_at" TIMESTAMP(3),
ADD COLUMN     "completed_at" TIMESTAMP(3),
ADD COLUMN     "cover_url" TEXT;

-- CreateTable
CREATE TABLE "stickers" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#dbeafe',
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stickers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_stickers" (
    "task_id" UUID NOT NULL,
    "sticker_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_stickers_pkey" PRIMARY KEY ("task_id","sticker_id")
);

-- CreateIndex
CREATE INDEX "stickers_project_id_idx" ON "stickers"("project_id");

-- CreateIndex
CREATE INDEX "task_stickers_sticker_id_idx" ON "task_stickers"("sticker_id");

-- AddForeignKey
ALTER TABLE "stickers" ADD CONSTRAINT "stickers_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_stickers" ADD CONSTRAINT "task_stickers_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_stickers" ADD CONSTRAINT "task_stickers_sticker_id_fkey" FOREIGN KEY ("sticker_id") REFERENCES "stickers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
