ALTER TABLE "projects" ADD COLUMN "background_url" TEXT;

CREATE TABLE "project_backgrounds" (
    "project_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "url" TEXT NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "project_backgrounds_pkey" PRIMARY KEY ("project_id", "user_id")
);

ALTER TABLE "project_backgrounds" ADD CONSTRAINT "project_backgrounds_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "project_backgrounds" ADD CONSTRAINT "project_backgrounds_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
