export type Priority = "low" | "medium" | "high" | "urgent";
export type ProjectRole = "owner" | "manager" | "member";

export type Profile = {
  id: string;
  email: string | null;
  full_name: string | null;
  avatar_url: string | null;
  created_at: string;
};

export type BoardGeneralSettings = {
  move_completed_enabled: boolean;
  move_completed_column_id: string | null;
  complete_on_move_enabled: boolean;
  complete_on_move_column_ids: string[];
  archive_completed: boolean;
  show_column_task_count: boolean;
  show_comment_count: boolean;
  show_task_id: boolean;
};

export type TaskTransferRule = {
  id: string;
  project_id: string;
  name: string;
  target_project_id: string;
  target_column_id: string;
  source_column_ids: string[];
  remove_assignees: boolean;
  remove_assignees_mode: "all" | "all_except_actor" | "specific";
  remove_assignee_ids: string[];
  add_assignee_ids: string[];
  remove_stickers: boolean;
  remove_stickers_mode: "all" | "specific";
  remove_sticker_ids: string[];
  add_sticker_ids: string[];
  can_execute?: boolean;
  created_at: string;
  updated_at: string;
};

export type TaskTemplate = {
  id: string;
  project_id: string;
  name: string;
  description: string | null;
  priority: Priority | null;
  responsible_id: string | null;
  assignee_ids: string[];
  sticker_ids: string[];
  created_at: string;
  updated_at: string;
};

export type BoardPublicSettings = {
  enabled: boolean;
  show_all_columns: boolean;
  visible_column_ids: string[];
  theme: "light" | "dark";
  language: "ru" | "en";
  background_mode: "project" | "none" | "custom";
  background_url: string | null;
};

export type Project = {
  id: string;
  name: string;
  description: string | null;
  color: string;
  background_url?: string | null;
  owner_id: string;
  folder_id: string | null;
  general_settings: BoardGeneralSettings;
  department_options?: string[];
  position_options?: string[];
  role_options?: string[];
  pin_label_options?: string[];
  custom_lists?: { id: string; name: string; items: string[] }[];
  public_settings?: BoardPublicSettings;
  created_at: string;
};

export type ProjectFolder = {
  id: string;
  name: string;
  owner_id: string;
  created_at: string;
};

export type ProjectMember = {
  project_id: string;
  user_id: string;
  role: ProjectRole;
  department: string;
  position?: string;
  hr_role?: string;
  created_at: string;
  profiles?: Profile | null;
};

export type BoardColumn = {
  id: string;
  project_id: string;
  title: string;
  position: number;
  color: string;
  created_at: string;
};

export type DeclarationService = { name: string; cost: number; date?: string | null };

export type CustomsDeclaration = { officeCode: string; date: string; number: string; goodsCount: number; conditionalRelease?: boolean; internal?: boolean; services?: DeclarationService[] };

export function normalizeCustomsDeclarations(value: unknown): CustomsDeclaration[] {
  if (!value) return [];
  if (Array.isArray(value)) return value.filter((item) => item && typeof item === "object" && "number" in item) as CustomsDeclaration[];
  if (typeof value === "object" && "number" in (value as Record<string, unknown>)) return [value as CustomsDeclaration];
  return [];
}

export type Task = {
  id: string;
  project_id: string;
  column_id: string;
  title: string;
  description: string | null;
  priority: Priority | null;
  due_date: string | null;
  due_start_date: string | null;
  due_time: string | null;
  due_start_time: string | null;
  due_time_zone: string | null;
  reminder_minutes: number | null;
  customs_declaration?: CustomsDeclaration | null;
  customer_name?: string;
  contract_id?: string | null;
  contract_number?: string;
  contract_date?: string | null;
  assignee_id: string | null;
  assignee_ids?: string[];
  responsible_id: string | null;
  role_assignments?: { role: string; userIds: string[]; dtNumber?: string }[];
  column_entered_at?: string | null;
  column_time_hidden?: boolean;
  color: string;
  cover_url: string | null;
  completed_at: string | null;
  archived_at: string | null;
  position: number;
  created_by: string;
  created_at: string;
  updated_at: string;
  comments_count?: number;
  assignee?: Profile | null;
  sticker_ids?: string[];
};

export type Sticker = {
  id: string;
  project_id: string;
  name: string;
  color: string;
  icon: string | null;
  group_name: string;
  position: number;
};

export type StickerAutomation = {
  groupName: string;
  requireOnCreate: boolean;
  defaultStickerId: string | null;
};

export type SystemStickerGroup = "assignee" | "deadline" | "priority";
export type SystemStickerAutomation = {
  group: SystemStickerGroup;
  requireOnCreate: boolean;
  defaultValue: string | null;
  timeZone: string | null;
};

export type ChatAttachment = { name: string; type: string; size: number; dataUrl: string };

export type TaskComment = {
  id: string;
  scope?: "task" | "project" | "company" | "personal";
  task_id: string | null;
  project_id?: string | null;
  user_id: string;
  content: string;
  attachments?: ChatAttachment[];
  reply_to?: { id: string; userId: string; author: string; content: string } | null;
  reactions?: { emoji: string; userIds: string[] }[];
  pinned_label?: string | null;
  pinned_at?: string | null;
  edited_at?: string | null;
  created_at: string;
  profiles?: Profile | null;
};

export const priorityLabels: Record<Priority, string> = {
  low: "Низкий",
  medium: "Средний",
  high: "Высокий",
  urgent: "Срочно",
};

export const priorityStyles: Record<Priority, string> = {
  low: "bg-slate-100 text-slate-700 border-slate-200",
  medium: "bg-blue-50 text-blue-700 border-blue-200",
  high: "bg-amber-50 text-amber-700 border-amber-200",
  urgent: "bg-red-50 text-red-700 border-red-200",
};
