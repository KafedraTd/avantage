CREATE TABLE "chat_favorites" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "chat_key" TEXT NOT NULL,
  "scope" TEXT NOT NULL,
  "project_id" UUID,
  "task_id" UUID,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "chat_favorites_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "chat_favorites_user_id_chat_key_key" UNIQUE ("user_id", "chat_key"),
  CONSTRAINT "chat_favorites_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE,
  CONSTRAINT "chat_favorites_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE,
  CONSTRAINT "chat_favorites_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE CASCADE
);
CREATE INDEX "chat_favorites_user_id_idx" ON "chat_favorites"("user_id");
