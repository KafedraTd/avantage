import type { BoardColumn, Comment, Project, ProjectMember, Task, User } from "@prisma/client";

export function serializeUser(user: User) {
  return {
    id: user.id,
    email: user.email,
    full_name: user.fullName,
    avatar_url: user.avatarUrl,
    created_at: user.createdAt.toISOString(),
  };
}

export function serializeProject(project: Project) {
  return {
    id: project.id,
    name: project.name,
    description: project.description,
    color: project.color,
    owner_id: project.ownerId,
    folder_id: project.folderId,
    created_at: project.createdAt.toISOString(),
  };
}

export function serializeMember(member: ProjectMember) {
  return {
    project_id: member.projectId,
    user_id: member.userId,
    role: member.role,
    department: member.department,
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
    task_id: comment.taskId,
    user_id: comment.userId,
    content: comment.content,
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
