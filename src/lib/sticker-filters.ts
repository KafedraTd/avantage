import { priorityLabels, type Priority, type Profile, type Sticker, type Task } from "@/lib/types";

export const systemFilterNames = {
  assignee: "Исполнитель",
  deadline: "Дедлайн",
  priority: "Приоритет",
} as const;

export const stickerColors = [
  ["#e2e8f0", "Серый"], ["#fecaca", "Красный"], ["#fbcfe8", "Розовый"], ["#fde68a", "Жёлтый"],
  ["#bbf7d0", "Зелёный"], ["#99f6e4", "Бирюзовый"], ["#bfdbfe", "Синий"], ["#e9d5ff", "Фиолетовый"],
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

export function buildStickerFilters(stickers: Sticker[], profiles: Profile[], today: string): StickerFilter[] {
  return [
    {
      id: "assignee",
      name: systemFilterNames.assignee,
      options: [
        { id: "assignee:none", label: "Не назначен", matches: (task) => !task.assignee_id },
        ...profiles.map((profile) => ({
          id: `assignee:${profile.id}`,
          label: profile.full_name || profile.email || "Участник",
          matches: (task: Task) => task.assignee_id === profile.id,
        })),
      ],
    },
    {
      id: "deadline",
      name: systemFilterNames.deadline,
      options: [
        { id: "deadline:past", label: "Срок прошёл", color: "#fecaca", matches: (task) => Boolean(task.due_date && task.due_date < today) },
        { id: "deadline:today", label: "Сегодня", color: "#fde68a", matches: (task) => task.due_date === today },
        { id: "deadline:later", label: "Позже", color: "#bfdbfe", matches: (task) => Boolean(task.due_date && task.due_date > today) },
        { id: "deadline:none", label: "Без срока", matches: (task) => !task.due_date },
      ],
    },
    {
      id: "priority",
      name: systemFilterNames.priority,
      options: (Object.entries(priorityLabels) as [Priority, string][]).map(([id, label], index) => ({
        id: `priority:${id}`, label, color: ["#e2e8f0", "#bfdbfe", "#fde68a", "#fecaca"][index], matches: (task) => task.priority === id,
      })),
    },
    ...Array.from(groupStickers(stickers), ([name, items]) => ({
      id: `custom:${name}`,
      name: Object.values(systemFilterNames).some((value) => value === name) ? `${name} (стикер)` : name,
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
