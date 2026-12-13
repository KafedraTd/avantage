import type { BoardColumn, BoardGeneralSettings } from "@/lib/types";

export const defaultGeneralSettings: BoardGeneralSettings = {
  move_completed_enabled: false,
  move_completed_column_id: null,
  complete_on_move_enabled: false,
  complete_on_move_column_ids: [],
  archive_completed: false,
  show_column_task_count: true,
  show_comment_count: false,
  show_task_id: false,
};

export function normalizeGeneralSettings(value: Partial<BoardGeneralSettings> | null | undefined): BoardGeneralSettings {
  return { ...defaultGeneralSettings, ...(value ?? {}) };
}

export function completionTarget(settings: BoardGeneralSettings, columns: BoardColumn[]) {
  return columns.find((column) => column.id === settings.move_completed_column_id) ?? null;
}
