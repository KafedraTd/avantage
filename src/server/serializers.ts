import type { BoardColumn, Comment, Project, ProjectMember, Task, TaskTemplate, TaskTransferRule, User } from "@prisma/client";

export function serializeUser(user: User) {
  return {
    id: user.id,
    email: user.email,
    full_name: user.fullName,
    avatar_url: user.avatarUrl,
    created_at: user.createdAt.toISOString(),
  };
}



export function serializeTransferRule(rule: TaskTransferRule) {
  return {
    id: rule.id,
    project_id: rule.projectId,
    name: rule.name,
    target_project_id: rule.targetProjectId,
    target_column_id: rule.targetColumnId,
    source_column_ids: Array.isArray(rule.sourceColumnIds) ? rule.sourceColumnIds : [],
    remove_assignees: rule.removeAssignees,
    remove_assignees_mode: rule.removeAssigneesMode,
    remove_assignee_ids: Array.isArray(rule.removeAssigneeIds) ? rule.removeAssigneeIds : [],
    add_assignee_ids: Array.isArray(rule.addAssigneeIds) ? rule.addAssigneeIds : [],
    remove_stickers: rule.removeStickers,
    remove_stickers_mode: rule.removeStickersMode,
    remove_sticker_ids: Array.isArray(rule.removeStickerIds) ? rule.removeStickerIds : [],
    add_sticker_ids: Array.isArray(rule.addStickerIds) ? rule.addStickerIds : [],
    created_at: rule.createdAt.toISOString(),
    updated_at: rule.updatedAt.toISOString(),
  };
}

export function serializeTaskTemplate(template: TaskTemplate) {
  return {
    id: template.id,
    project_id: template.projectId,
    name: template.name,
    description: template.description,
    priority: template.priority,
    responsible_id: template.responsibleId,
    assignee_ids: Array.isArray(template.assigneeIds) ? template.assigneeIds : [],
    sticker_ids: Array.isArray(template.stickerIds) ? template.stickerIds : [],
    created_at: template.createdAt.toISOString(),
    updated_at: template.updatedAt.toISOString(),
  };
}

export function serializeGeneralSettings(project: Project) {
  return {
    move_completed_enabled: project.moveCompletedEnabled,
    move_completed_column_id: project.moveCompletedColumnId,
    complete_on_move_enabled: project.completeOnMoveEnabled,
    complete_on_move_column_ids: project.completeOnMoveColumnIds,
    archive_completed: project.archiveCompleted,
    show_column_task_count: project.showColumnTaskCount,
    show_comment_count: project.showCommentCount,
    show_task_id: project.showTaskId,
  };
}


export function serializePublicSettings(project: Project) {
  return {
    enabled: project.publicLinkEnabled,
    show_all_columns: project.publicShowAllColumns,
    visible_column_ids: project.publicVisibleColumnIds,
    theme: project.publicTheme,
    language: project.publicLanguage,
    background_mode: project.publicBackgroundMode,
    background_url: project.publicBackgroundUrl,
  };
}

export type CustomList = { id: string; name: string; items: string[] };

export function serializeCustomLists(raw: unknown): CustomList[] {
  if (!Array.isArray(raw)) return [];
  const lists: CustomList[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const candidate = entry as { id?: unknown; name?: unknown; items?: unknown };
    if (typeof candidate.id !== "string" || typeof candidate.name !== "string" || !candidate.id || !candidate.name) continue;
    const items = Array.isArray(candidate.items) ? candidate.items.filter((item): item is string => typeof item === "string" && Boolean(item)) : [];
    lists.push({ id: candidate.id, name: candidate.name, items });
  }
  return lists;
}

export function serializeProject(project: Project) {
  return {
    id: project.id,
    name: project.name,
    description: project.description,
    color: project.color,
    background_url: project.backgroundUrl,
    owner_id: project.ownerId,
    folder_id: project.folderId,
    general_settings: serializeGeneralSettings(project),
    department_options: project.departmentOptions,
    position_options: project.positionOptions,
    role_options: project.roleOptions,
    pin_label_options: project.pinLabelOptions,
    custom_lists: serializeCustomLists(project.customLists),
    public_settings: serializePublicSettings(project),
    created_at: project.createdAt.toISOString(),
  };
}

export function serializeMember(member: ProjectMember) {
  return {
    project_id: member.projectId,
    user_id: member.userId,
    role: member.role,
    department: member.department,
    position: member.position,
    hr_role: member.hrRole,
    created_at: member.createdAt.toISOString(),
  };
}

export function serializeColumn(column: BoardColumn) {
  return {
    id: column.id,
    project_id: column.projectId,
    title: column.title,
    position: column.position,
    color: column.color,
    created_at: column.createdAt.toISOString(),
  };
}

export function serializeTask(task: Task & { assignees?: { userId: string }[] }) {
  return {
    id: task.id,
    project_id: task.projectId,
    column_id: task.columnId,
    title: task.title,
    description: task.description,
    priority: task.priority,
    due_date: task.dueDate ? task.dueDate.toISOString().slice(0, 10) : null,
    due_start_date: task.dueStartDate ? task.dueStartDate.toISOString().slice(0, 10) : null,
    due_time: task.dueTime,
    due_start_time: task.dueStartTime,
    due_time_zone: task.dueTimeZone,
    reminder_minutes: task.reminderMinutes,
    customs_declaration: task.customsDeclaration,
    customer_name: task.customerName,
    contract_id: task.contractId,
    contract_number: task.contractNumber,
    contract_date: task.contractDate,
    role_assignments: Array.isArray(task.roleAssignments) ? task.roleAssignments : [],
    column_entered_at: task.columnEnteredAt?.toISOString?.() ?? null,
    column_time_hidden: Boolean(task.columnTimeHidden),
    assignee_id: task.assigneeId,
    assignee_ids: task.assignees?.map((assignee) => assignee.userId) ?? (task.assigneeId ? [task.assigneeId] : []),
    responsible_id: task.responsibleId,
    color: task.color,
    cover_url: task.coverUrl,
    completed_at: task.completedAt?.toISOString() ?? null,
    archived_at: task.archivedAt?.toISOString() ?? null,
    position: task.position,
    created_by: task.createdById,
    created_at: task.createdAt.toISOString(),
    updated_at: task.updatedAt.toISOString(),
  };
}

export function serializeComment(comment: Comment) {
  return {
    id: comment.id,
    scope: comment.scope,
    task_id: comment.taskId,
    project_id: comment.projectId,
    user_id: comment.userId,
    content: comment.content,
    attachments: comment.attachments,
    reply_to: comment.replyTo,
    reactions: comment.reactions,
    pinned_label: comment.pinnedLabel,
    pinned_at: comment.pinnedAt?.toISOString() ?? null,
    edited_at: comment.editedAt?.toISOString() ?? null,
    created_at: comment.createdAt.toISOString(),
  };
}

export function serializeSticker(sticker: { id: string; projectId: string; name: string; color: string; icon: string | null; groupName: string; position: number }) {
  return {
    id: sticker.id,
    project_id: sticker.projectId,
    name: sticker.name,
    color: sticker.color,
    icon: sticker.icon,
    group_name: sticker.groupName,
    position: sticker.position,
  };
}
