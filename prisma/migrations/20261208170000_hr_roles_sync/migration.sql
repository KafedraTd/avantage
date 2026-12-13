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

-- Backfill: create HR employee cards for existing project members not yet linked.
-- DISTINCT ON picks the membership with the most populated assignment per user, so a
-- populated position/department is never discarded in favor of an empty default one.
INSERT INTO "hr_employees" ("id", "user_id", "full_name", "position", "department", "hr_role", "created_at", "updated_at")
SELECT gen_random_uuid(), src."user_id", src."full_name", src."position", src."department", '', now(), now()
FROM (
  SELECT DISTINCT ON (pm."user_id")
    pm."user_id",
    COALESCE(u."full_name", u."email") AS "full_name",
    COALESCE(NULLIF(pm."position", ''), '') AS "position",
    COALESCE(NULLIF(pm."department", ''), '') AS "department"
  FROM "project_members" pm
  JOIN "users" u ON u."id" = pm."user_id"
  ORDER BY pm."user_id",
    (CASE WHEN pm."position" <> '' THEN 1 ELSE 0 END
     + CASE WHEN pm."department" NOT IN ('', 'Основной отдел') THEN 1 ELSE 0 END) DESC,
    pm."created_at" ASC
) src
WHERE NOT EXISTS (SELECT 1 FROM "hr_employees" he WHERE he."user_id" = src."user_id")
ON CONFLICT ("user_id") DO NOTHING;

-- Backfill each field independently from the best-populated membership
UPDATE "hr_employees" he
SET "position" = src."position", "updated_at" = now()
FROM (
  SELECT DISTINCT ON (pm."user_id") pm."user_id", pm."position"
  FROM "project_members" pm
  WHERE pm."position" <> ''
  ORDER BY pm."user_id", pm."created_at"
) src
WHERE he."user_id" = src."user_id" AND he."position" = '';

UPDATE "hr_employees" he
SET "department" = src."department", "updated_at" = now()
FROM (
  SELECT DISTINCT ON (pm."user_id") pm."user_id", pm."department"
  FROM "project_members" pm
  WHERE pm."department" NOT IN ('', 'Основной отдел')
  ORDER BY pm."user_id", pm."created_at"
) src
WHERE he."user_id" = src."user_id" AND he."department" = '';
