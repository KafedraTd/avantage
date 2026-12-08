-- HR integration: roles directory, member roles, invitation assignments, HR employee links

ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "role_options" TEXT[] NOT NULL DEFAULT ARRAY['Исполнитель','Ответственный','Контролёр']::text[];
ALTER TABLE "project_members" ADD COLUMN IF NOT EXISTS "hr_role" TEXT NOT NULL DEFAULT '';
ALTER TABLE "project_invitations" ADD COLUMN IF NOT EXISTS "position" TEXT NOT NULL DEFAULT '';
ALTER TABLE "project_invitations" ADD COLUMN IF NOT EXISTS "department" TEXT NOT NULL DEFAULT '';
ALTER TABLE "project_invitations" ADD COLUMN IF NOT EXISTS "hr_role" TEXT NOT NULL DEFAULT '';
ALTER TABLE "hr_employees" ADD COLUMN IF NOT EXISTS "user_id" UUID;
ALTER TABLE "hr_employees" ADD COLUMN IF NOT EXISTS "department" TEXT NOT NULL DEFAULT '';
ALTER TABLE "hr_employees" ADD COLUMN IF NOT EXISTS "hr_role" TEXT NOT NULL DEFAULT '';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'hr_employees_user_id_fkey') THEN
    ALTER TABLE "hr_employees" ADD CONSTRAINT "hr_employees_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "hr_employees_user_id_key" ON "hr_employees" ("user_id");
CREATE INDEX IF NOT EXISTS "hr_employees_department_idx" ON "hr_employees" ("department");

-- Backfill: create HR employee cards for existing project members not yet linked
INSERT INTO "hr_employees" ("id", "user_id", "full_name", "position", "department", "hr_role", "created_at", "updated_at")
SELECT gen_random_uuid(), pm."user_id", COALESCE(u."full_name", u."email"),
       COALESCE(NULLIF(pm."position", ''), ''), COALESCE(NULLIF(pm."department", ''), ''), '', now(), now()
FROM "project_members" pm
JOIN "users" u ON u."id" = pm."user_id"
WHERE NOT EXISTS (SELECT 1 FROM "hr_employees" he WHERE he."user_id" = pm."user_id")
GROUP BY pm."user_id", u."full_name", u."email", pm."position", pm."department"
ON CONFLICT ("user_id") DO NOTHING;

-- Backfill position/department/hrRole from the first membership with data
UPDATE "hr_employees" he
SET "position" = src."position", "department" = src."department", "updated_at" = now()
FROM (
  SELECT DISTINCT ON (pm."user_id") pm."user_id", pm."position", pm."department"
  FROM "project_members" pm
  WHERE pm."position" <> '' OR pm."department" NOT IN ('', 'Основной отдел')
  ORDER BY pm."user_id", pm."created_at"
) src
WHERE he."user_id" = src."user_id" AND he."position" = '' AND he."department" = '';
