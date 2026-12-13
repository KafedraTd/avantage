ALTER TABLE "projects" ADD COLUMN "pin_label_options" TEXT[] NOT NULL DEFAULT ARRAY['Путь', 'Расчет ТП', 'Остатки', 'ДТ']::TEXT[];
