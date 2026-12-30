-- Ensure migrated workspaces without an owner/admin promote the earliest-registered user to owner.
-- The first user to sign up is the legitimate owner candidate (fresh installs grant owner at signup);
-- ordering by users.created_at avoids the arbitrary pick that identical backfill timestamps would cause.
UPDATE "company_members"
SET "role" = 'owner'
WHERE "user_id" = (
  SELECT cm."user_id"
  FROM "company_members" cm
  JOIN "users" u ON u."id" = cm."user_id"
  ORDER BY u."created_at" ASC, u."id" ASC
  LIMIT 1
)
AND NOT EXISTS (
  SELECT 1
  FROM "company_members"
  WHERE "role" IN ('owner', 'admin')
);
