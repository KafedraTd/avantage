CREATE TABLE "company_members" (
  "user_id" UUID NOT NULL,
  "role" TEXT NOT NULL DEFAULT 'member',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "company_members_pkey" PRIMARY KEY ("user_id"),
  CONSTRAINT "company_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
);
INSERT INTO "company_members" ("user_id") SELECT "id" FROM "users";
