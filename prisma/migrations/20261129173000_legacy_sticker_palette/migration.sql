UPDATE stickers
SET color = CASE
  WHEN lower(color) IN ('#f8fafc', '#e2e8f0', '#94a3b8', '#475569') THEN '#7b869e'
  WHEN lower(color) IN ('#fef2f2', '#fecaca', '#f87171', '#991b1b') THEN '#ff8c8c'
  WHEN lower(color) IN ('#fdf2f8', '#fbcfe8', '#f472b6', '#9d174d') THEN '#e25ef2'
  WHEN lower(color) IN ('#fffbeb', '#fde68a', '#fbbf24', '#92400e') THEN '#fce258'
  WHEN lower(color) IN ('#f0fdf4', '#bbf7d0', '#4ade80', '#166534') THEN '#7cae5e'
  WHEN lower(color) IN ('#f0fdfa', '#99f6e4', '#2dd4bf', '#115e59') THEN '#49c5bc'
  WHEN lower(color) IN ('#eff6ff', '#bfdbfe', '#dbeafe', '#60a5fa', '#1e40af', '#f0f9ff', '#e0f2fe', '#38bdf8', '#075985') THEN '#8cacff'
  WHEN lower(color) IN ('#faf5ff', '#e9d5ff', '#c084fc', '#6b21a8') THEN '#cc8cff'
  ELSE color
END
WHERE lower(color) IN (
  '#f8fafc', '#e2e8f0', '#94a3b8', '#475569',
  '#fef2f2', '#fecaca', '#f87171', '#991b1b',
  '#fdf2f8', '#fbcfe8', '#f472b6', '#9d174d',
  '#fffbeb', '#fde68a', '#fbbf24', '#92400e',
  '#f0fdf4', '#bbf7d0', '#4ade80', '#166534',
  '#f0fdfa', '#99f6e4', '#2dd4bf', '#115e59',
  '#eff6ff', '#bfdbfe', '#dbeafe', '#60a5fa', '#1e40af',
  '#f0f9ff', '#e0f2fe', '#38bdf8', '#075985',
  '#faf5ff', '#e9d5ff', '#c084fc', '#6b21a8'
);
