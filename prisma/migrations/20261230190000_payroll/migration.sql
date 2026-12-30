CREATE TABLE IF NOT EXISTS "finance_payroll" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "executor" TEXT NOT NULL DEFAULT '',
  "employee_id" UUID,
  "employee_name" TEXT NOT NULL DEFAULT '',
  "month" INTEGER NOT NULL DEFAULT 1,
  "year" INTEGER NOT NULL DEFAULT 2026,
  "advance_paid" BIGINT NOT NULL DEFAULT 0,
  "advance_paid_date" TEXT,
  "advance_accrued" BIGINT NOT NULL DEFAULT 0,
  "advance_tax" BIGINT NOT NULL DEFAULT 0,
  "salary_paid" BIGINT NOT NULL DEFAULT 0,
  "salary_paid_date" TEXT,
  "salary_accrued" BIGINT NOT NULL DEFAULT 0,
  "salary_tax" BIGINT NOT NULL DEFAULT 0,
  "note" TEXT NOT NULL DEFAULT '',
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "finance_payroll_year_month_idx" ON "finance_payroll" ("year", "month");
CREATE INDEX IF NOT EXISTS "finance_payroll_employee_idx" ON "finance_payroll" ("employee_name");
