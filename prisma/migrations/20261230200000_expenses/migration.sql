CREATE TABLE IF NOT EXISTS "finance_expenses" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "amount" BIGINT NOT NULL DEFAULT 0,
  "category" TEXT NOT NULL DEFAULT '',
  "invoice" TEXT NOT NULL DEFAULT '',
  "supplier" TEXT NOT NULL DEFAULT '',
  "due_date" TEXT,
  "payment_date" TEXT,
  "payment_method" TEXT NOT NULL DEFAULT 'безналичный',
  "note" TEXT NOT NULL DEFAULT '',
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "finance_expenses_category_idx" ON "finance_expenses" ("category");
CREATE INDEX IF NOT EXISTS "finance_expenses_supplier_idx" ON "finance_expenses" ("supplier");
