CREATE TABLE "finance_counterparties" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "inn" TEXT NOT NULL DEFAULT '',
    "kpp" TEXT NOT NULL DEFAULT '',
    "contacts" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "finance_counterparties_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "finance_counterparties_name_idx" ON "finance_counterparties"("name");
CREATE INDEX "finance_counterparties_inn_idx" ON "finance_counterparties"("inn");

CREATE TABLE "finance_contracts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "executor" TEXT NOT NULL DEFAULT '',
    "customer" TEXT NOT NULL DEFAULT '',
    "customer_inn" TEXT NOT NULL DEFAULT '',
    "customer_kpp" TEXT NOT NULL DEFAULT '',
    "executor_id" UUID,
    "customer_id" UUID,
    "contract_number" TEXT NOT NULL DEFAULT '',
    "contract_date" TEXT,
    "scan_file_id" UUID,
    "scan_name" TEXT,
    "rate_dt" INTEGER NOT NULL DEFAULT 0,
    "rate_extra" INTEGER NOT NULL DEFAULT 0,
    "broker_processing" BOOLEAN NOT NULL DEFAULT false,
    "dt_expenses" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "finance_contracts_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "finance_contracts_customer_id_idx" ON "finance_contracts"("customer_id");
CREATE INDEX "finance_contracts_contract_number_idx" ON "finance_contracts"("contract_number");

CREATE TABLE "finance_services" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "price" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "note" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "finance_services_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "finance_services_name_idx" ON "finance_services"("name");

CREATE TABLE "finance_cost_records" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "stage" TEXT NOT NULL DEFAULT 'declarant',
    "task_id" UUID,
    "project_id" UUID,
    "author_id" UUID NOT NULL,
    "dt_number" TEXT NOT NULL DEFAULT '',
    "dt_issue_date" TEXT,
    "customer" TEXT NOT NULL DEFAULT '',
    "customer_id" UUID,
    "goods_count" INTEGER NOT NULL DEFAULT 0,
    "customs_control" TEXT NOT NULL DEFAULT '',
    "client_manager" TEXT NOT NULL DEFAULT '',
    "declarant_name" TEXT NOT NULL DEFAULT '',
    "declarant_note" TEXT NOT NULL DEFAULT '',
    "contract_id" UUID,
    "contract_number" TEXT NOT NULL DEFAULT '',
    "contract_date" TEXT,
    "invoice_number" TEXT NOT NULL DEFAULT '',
    "act_number" TEXT NOT NULL DEFAULT '',
    "main_sheet_price" INTEGER NOT NULL DEFAULT 0,
    "extra_goods_qty" INTEGER NOT NULL DEFAULT 0,
    "extra_goods_price" INTEGER NOT NULL DEFAULT 0,
    "total_rub" INTEGER NOT NULL DEFAULT 0,
    "payment_status" TEXT NOT NULL DEFAULT 'Не оплачен',
    "accountant_note" TEXT NOT NULL DEFAULT '',
    "tax_dt" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "bkt_paid" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "bkt_unpaid" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "finance_cost_records_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "finance_cost_records_stage_idx" ON "finance_cost_records"("stage");
CREATE INDEX "finance_cost_records_dt_number_idx" ON "finance_cost_records"("dt_number");
CREATE INDEX "finance_cost_records_task_id_idx" ON "finance_cost_records"("task_id");
CREATE INDEX "finance_cost_records_payment_status_idx" ON "finance_cost_records"("payment_status");

CREATE TABLE "finance_rebill_lines" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "cost_record_id" UUID NOT NULL,
    "service_name" TEXT NOT NULL DEFAULT '',
    "incoming_invoice" TEXT NOT NULL DEFAULT '',
    "incoming_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "outgoing_invoice" TEXT NOT NULL DEFAULT '',
    "outgoing_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "payment_status" TEXT NOT NULL DEFAULT 'Не оплачен',
    "note" TEXT NOT NULL DEFAULT '',
    "tax_service" DOUBLE PRECISION NOT NULL DEFAULT 0,
    CONSTRAINT "finance_rebill_lines_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "finance_rebill_lines_cost_record_id_fkey" FOREIGN KEY ("cost_record_id") REFERENCES "finance_cost_records"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "finance_rebill_lines_cost_record_id_idx" ON "finance_rebill_lines"("cost_record_id");

CREATE TABLE "hr_employees" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "full_name" TEXT NOT NULL,
    "position" TEXT NOT NULL DEFAULT '',
    "contacts" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "hr_employees_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "hr_employees_full_name_idx" ON "hr_employees"("full_name");

CREATE TABLE "hr_vacations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "employee_id" UUID NOT NULL,
    "start_date" TEXT NOT NULL,
    "end_date" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'Ежегодный',
    "status" TEXT NOT NULL DEFAULT 'Запланирован',
    "note" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "hr_vacations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "hr_vacations_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "hr_employees"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "hr_vacations_employee_id_idx" ON "hr_vacations"("employee_id");
CREATE INDEX "hr_vacations_start_date_end_date_idx" ON "hr_vacations"("start_date", "end_date");
