ALTER TABLE "hr_employees"
  ADD COLUMN "last_name" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "first_name" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "middle_name" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "phone" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "email" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "photo_path" TEXT NOT NULL DEFAULT '';

-- Backfill split names assuming the "Фамилия Имя [Отчество]" order
UPDATE "hr_employees" SET
  "last_name" = split_part("full_name", ' ', 1),
  "first_name" = split_part("full_name", ' ', 2),
  "middle_name" = COALESCE(substring("full_name" from '^\S+\s+\S+\s+(.+)$'), '');

-- Backfill contacts: extract email, the rest becomes the phone note
UPDATE "hr_employees" SET
  "email" = COALESCE(substring("contacts" from '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}'), ''),
  "phone" = btrim(regexp_replace("contacts", '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '', 'g'), ' ,;');

ALTER TABLE "hr_employees" DROP COLUMN "contacts";

ALTER TABLE "project_invitations" ADD COLUMN "extra_project_ids" JSONB NOT NULL DEFAULT '[]';
