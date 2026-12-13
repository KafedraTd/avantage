import { isDeadlineGroupName } from "@/lib/deadlines";
import { priorityLabels, type Priority, type Profile, type Sticker, type Task } from "@/lib/types";

export const systemFilterNames = {
  assignee: "Исполнитель",
  deadline: "Дедлайн",
  priority: "Приоритет",
} as const;

export const stickerColors = [
  ["#7b869e", "Серо-синий"], ["#ff8c8c", "Коралловый"], ["#e9a24f", "Оранжевый"], ["#fce258", "Жёлтый"],
  ["#7cae5e", "Зелёный"], ["#49c5bc", "Бирюзовый"], ["#8cacff", "Голубой"], ["#cc8cff", "Фиолетовый"],
  ["#667085", "Графитовый"], ["#eb3737", "Красный"], ["#f2732b", "Тёмно-оранжевый"], ["#f5cc00", "Золотой"],
  ["#5cdc11", "Лаймовый"], ["#08a7a9", "Тёмно-бирюзовый"], ["#5089f2", "Синий"], ["#e25ef2", "Пурпурный"],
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
          id: `priority:${id}`, label, color: ["#7b869e", "#5089f2", "#f5cc00", "#eb3737"][index], matches: (task: Task) => task.priority === id,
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
