ALTER TABLE "projects" ADD COLUMN "department_options" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[], ADD COLUMN "position_options" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "project_members" ADD COLUMN "position" TEXT NOT NULL DEFAULT '';
