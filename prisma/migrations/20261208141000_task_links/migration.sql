CREATE TABLE "task_links" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "source_task_id" UUID NOT NULL,
    "target_task_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_links_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "task_links_source_task_id_target_task_id_key" ON "task_links"("source_task_id", "target_task_id");
CREATE INDEX "task_links_source_task_id_idx" ON "task_links"("source_task_id");
CREATE INDEX "task_links_target_task_id_idx" ON "task_links"("target_task_id");

ALTER TABLE "task_links" ADD CONSTRAINT "task_links_source_task_id_fkey" FOREIGN KEY ("source_task_id") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "task_links" ADD CONSTRAINT "task_links_target_task_id_fkey" FOREIGN KEY ("target_task_id") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
