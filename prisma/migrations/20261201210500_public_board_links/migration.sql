ALTER TABLE "projects"
ADD COLUMN "public_link_enabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "public_link_token" TEXT,
ADD COLUMN "public_show_all_columns" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "public_visible_column_ids" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
ADD COLUMN "public_theme" TEXT NOT NULL DEFAULT 'light',
ADD COLUMN "public_language" TEXT NOT NULL DEFAULT 'ru',
ADD COLUMN "public_background_mode" TEXT NOT NULL DEFAULT 'project',
ADD COLUMN "public_background_url" TEXT;

CREATE UNIQUE INDEX "projects_public_link_token_key" ON "projects"("public_link_token");
