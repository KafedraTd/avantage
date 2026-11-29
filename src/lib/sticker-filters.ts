import { isDeadlineGroupName } from "@/lib/deadlines";
import { priorityLabels, type Priority, type Profile, type Sticker, type Task } from "@/lib/types";

export const systemFilterNames = {
  assignee: "Исполнитель",
  deadline: "Дедлайн",
  priority: "Приоритет",
} as const;

export const stickerColors = [
  ["#94a3b8", "Серый"], ["#f87171", "Красный"], ["#f472b6", "Розовый"], ["#fbbf24", "Жёлтый"],
  ["#4ade80", "Зелёный"], ["#2dd4bf", "Бирюзовый"], ["#60a5fa", "Синий"], ["#c084fc", "Фиолетовый"],
] as const;

type FilterOption = {
  id: string;
  label: string;
  color?: string;
  sticker?: Sticker;
  matches: (task: Task) => boolean;
};

export type StickerFilter = {
  id: string;
  name: string;
  groupName?: string;
  options: FilterOption[];
};

export function groupStickers(stickers: Sticker[]) {
  const groups = new Map<string, Sticker[]>();
  for (const sticker of stickers) {
    const group = groups.get(sticker.group_name);
    if (group) group.push(sticker);
    else groups.set(sticker.group_name, [sticker]);
  }
  return groups;
}

export function buildStickerFilters(stickers: Sticker[], profiles: Profile[]): StickerFilter[] {
  return [
    {
      id: "assignee",
      name: systemFilterNames.assignee,
      options: [
        { id: "assignee:none", label: "Не назначен", matches: (task) => !(task.assignee_ids?.length ?? (task.assignee_id ? 1 : 0)) },
        ...profiles.map((profile) => ({
          id: `assignee:${profile.id}`,
          label: profile.full_name || profile.email || "Участник",
          matches: (task: Task) => (task.assignee_ids ?? (task.assignee_id ? [task.assignee_id] : [])).includes(profile.id),
        })),
      ],
    },
    {
      id: "deadline",
      name: systemFilterNames.deadline,
      options: [],
    },
    {
      id: "priority",
      name: systemFilterNames.priority,
      options: [
        { id: "priority:none", label: "Без приоритета", matches: (task) => task.priority === null },
        ...(Object.entries(priorityLabels) as [Priority, string][]).map(([id, label], index) => ({
          id: `priority:${id}`, label, color: ["#e2e8f0", "#bfdbfe", "#fde68a", "#fecaca"][index], matches: (task: Task) => task.priority === id,
        })),
      ],
    },
    ...Array.from(groupStickers(stickers), ([name, items]) => ({
      id: `custom:${name}`,
      name: isDeadlineGroupName(name) || Object.values(systemFilterNames).some((value) => value === name) ? `${name} (стикер)` : name,
      groupName: name,
      options: items.map((sticker) => ({
        id: sticker.id,
        label: sticker.name,
        color: sticker.color,
        sticker,
        matches: (task: Task) => task.sticker_ids?.includes(sticker.id) ?? false,
      })),
    })),
  ];
}

export function activeStickerFilters(filters: StickerFilter[], hidden: string[], selection: string[]) {
  return filters.filter((filter) => !hidden.includes(filter.id)).flatMap((filter) => {
    const options = filter.options.filter((option) => selection.includes(option.id));
    return options.length ? [{ ...filter, options }] : [];
  });
}
