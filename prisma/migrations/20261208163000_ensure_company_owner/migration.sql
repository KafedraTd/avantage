-- Ensure migrated workspaces without an owner/admin promote the earliest company member to owner
UPDATE "company_members"
SET "role" = 'owner'
WHERE "user_id" = (
  SELECT "user_id"
  FROM "company_members"
  ORDER BY "created_at" ASC
  LIMIT 1
)
AND NOT EXISTS (
  SELECT 1
  FROM "company_members"
  WHERE "role" IN ('owner', 'admin')
);
