type SettingsSource = {
  moveCompletedEnabled: boolean;
  moveCompletedColumnId: string | null;
  completeOnMoveEnabled: boolean;
  completeOnMoveColumnIds: string[];
  archiveCompleted: boolean;
};

export function completionAutomation(settings: SettingsSource, validColumnIds: Set<string>, wasCompleted: boolean, input: { completed?: boolean; columnId?: string }) {
  const completedByMove = input.completed !== false && Boolean(input.columnId && settings.completeOnMoveEnabled && settings.completeOnMoveColumnIds.includes(input.columnId));
  const becomesCompleted = !wasCompleted && (input.completed === true || completedByMove);
  if (!becomesCompleted) return {};
  const now = new Date();
  return {
    ...(input.completed === undefined ? { completedAt: now } : {}),
    ...(settings.archiveCompleted ? { archivedAt: now } : {}),
    ...(settings.moveCompletedEnabled && settings.moveCompletedColumnId && validColumnIds.has(settings.moveCompletedColumnId) ? { columnId: settings.moveCompletedColumnId } : {}),
  };
}
