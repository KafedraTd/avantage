ALTER TABLE finance_cost_records ADD COLUMN paid_at timestamp;
UPDATE finance_cost_records SET paid_at = updated_at WHERE payment_status = 'Оплачен';
