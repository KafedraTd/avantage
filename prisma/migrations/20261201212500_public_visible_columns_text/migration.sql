ALTER TABLE "projects"
ALTER COLUMN "public_visible_column_ids" TYPE TEXT[] USING ("public_visible_column_ids"::TEXT[]);
