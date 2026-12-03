-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "color" TEXT NOT NULL DEFAULT '#ffffff',
ADD COLUMN     "responsible_id" UUID;

-- CreateIndex
CREATE INDEX "tasks_responsible_id_idx" ON "tasks"("responsible_id");

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_responsible_id_fkey" FOREIGN KEY ("responsible_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
