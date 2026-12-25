ALTER TABLE finance_rebill_lines ADD COLUMN mark_id uuid NULL;
ALTER TABLE finance_rebill_lines ADD COLUMN kind text NOT NULL DEFAULT '';
CREATE INDEX finance_rebill_lines_mark_idx ON finance_rebill_lines (mark_id);
