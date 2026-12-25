ALTER TABLE finance_cost_records ALTER COLUMN main_sheet_price TYPE double precision USING main_sheet_price::double precision;
ALTER TABLE finance_cost_records ALTER COLUMN extra_goods_price TYPE double precision USING extra_goods_price::double precision;
ALTER TABLE finance_cost_records ALTER COLUMN total_rub TYPE double precision USING total_rub::double precision;
