CREATE TABLE "chat_meta" (
    "chat_key" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "editor_id" UUID,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "chat_meta_pkey" PRIMARY KEY ("chat_key")
);

CREATE TABLE "activity_events" (
    "id" UUID NOT NULL,
    "chat_key" TEXT NOT NULL,
    "actor_id" UUID,
    "actor_name" TEXT NOT NULL DEFAULT '',
    "action" TEXT NOT NULL,
    "detail" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "activity_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "activity_events_chat_key_created_at_idx" ON "activity_events"("chat_key", "created_at");
