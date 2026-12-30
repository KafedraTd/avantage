export type ChatThemeId = "light" | "warm" | "dark";

export type ChatAppearance = {
  theme: ChatThemeId;
  background?: string;
};

export type ChatTheme = {
  id: ChatThemeId;
  label: string;
  canvasBg: string;
  ownBg: string;
  ownText: string;
  ownMeta: string;
  ownBorder: string;
  otherBg: string;
  otherText: string;
  otherMeta: string;
  otherBorder: string;
  ownReplyBg: string;
  ownReplyBorder: string;
  otherReplyBg: string;
  otherReplyBorder: string;
  ownAttachmentBg: string;
  otherAttachmentBg: string;
  isDark: boolean;
  preview: [string, string, string];
};

export const CHAT_THEMES: ChatTheme[] = [
  {
    id: "light",
    label: "Светлая",
    canvasBg: "#eef3f8",
    ownBg: "#e3eef7",
    ownText: "#0f172a",
    ownMeta: "#64748b",
    ownBorder: "#cde0f0",
    otherBg: "#ffffff",
    otherText: "#0f172a",
    otherMeta: "#64748b",
    otherBorder: "#e2e8f0",
    ownReplyBg: "rgba(255, 255, 255, 0.7)",
    ownReplyBorder: "#60a5fa",
    otherReplyBg: "#f1f5f9",
    otherReplyBorder: "#3b82f6",
    ownAttachmentBg: "rgba(255, 255, 255, 0.72)",
    otherAttachmentBg: "#f1f5f9",
    isDark: false,
    preview: ["#eef3f8", "#e3eef7", "#ffffff"],
  },
  {
    id: "warm",
    label: "Тёплая",
    canvasBg: "#f4ede2",
    ownBg: "#e9f2d6",
    ownText: "#1f2937",
    ownMeta: "#6b7280",
    ownBorder: "#d3e2b6",
    otherBg: "#fffdf9",
    otherText: "#1f2937",
    otherMeta: "#6b7280",
    otherBorder: "#e8dccb",
    ownReplyBg: "rgba(255, 255, 255, 0.68)",
    ownReplyBorder: "#84cc16",
    otherReplyBg: "#f8f2e8",
    otherReplyBorder: "#d97706",
    ownAttachmentBg: "rgba(255, 255, 255, 0.72)",
    otherAttachmentBg: "#f6efe4",
    isDark: false,
    preview: ["#f4ede2", "#e9f2d6", "#fffdf9"],
  },
  {
    id: "dark",
    label: "Тёмная",
    canvasBg: "#0f172a",
    ownBg: "#1e3a5f",
    ownText: "#f1f5f9",
    ownMeta: "#94a3b8",
    ownBorder: "#2e5180",
    otherBg: "#1e293b",
    otherText: "#f1f5f9",
    otherMeta: "#94a3b8",
    otherBorder: "#334155",
    ownReplyBg: "rgba(15, 23, 42, 0.45)",
    ownReplyBorder: "#60a5fa",
    otherReplyBg: "rgba(15, 23, 42, 0.55)",
    otherReplyBorder: "#64748b",
    ownAttachmentBg: "rgba(15, 23, 42, 0.45)",
    otherAttachmentBg: "rgba(15, 23, 42, 0.55)",
    isDark: true,
    preview: ["#0f172a", "#1e3a5f", "#1e293b"],
  },
];

export const CHAT_BACKGROUND_PRESETS = [
  { label: "По умолчанию", value: "" },
  { label: "Небесный", value: "#dbeafe" },
  { label: "Мятный", value: "#d5ede0" },
  { label: "Лавандовый", value: "#e9e3f7" },
  { label: "Песочный", value: "#f3ead8" },
  { label: "Розовый", value: "#f7e3ea" },
  { label: "Графит", value: "#1e293b" },
  { label: "Ночной", value: "#0f172a" },
] as const;

export function getChatTheme(id: ChatThemeId | undefined): ChatTheme {
  return CHAT_THEMES.find((theme) => theme.id === id) ?? CHAT_THEMES[0];
}

export function isDarkHex(hex: string | undefined): boolean {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return false;
  const [r, g, b] = [1, 3, 5].map((index) => {
    const channel = parseInt(hex.slice(index, index + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.18;
}

export function chatPatternDataUrl(darkCanvas: boolean): string {
  const stroke = darkCanvas ? "%23e2e8f0" : "%230f172a";
  const opacity = darkCanvas ? "0.075" : "0.06";
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240" fill="none">`,
    `<g stroke="${stroke}" stroke-opacity="${opacity}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">`,
    // chat bubble
    `<path d="M22 24h22a4 4 0 0 1 4 4v12a4 4 0 0 1-4 4H30l-8 6v-6h0a4 4 0 0 1-4-4V28a4 4 0 0 1 4-4Z"/>`,
    // paper plane
    `<path d="M104 24l20 8-8 4-4 8-8-20Zm8 12l12-4"/>`,
    // coffee cup
    `<path d="M180 30h16v11a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6V30Zm16 2h3a3 3 0 0 1 0 6h-3M184 25c0-2 2-2 2-4m6 4c0-2 2-2 2-4"/>`,
    // envelope
    `<rect x="142" y="76" width="24" height="16" rx="2"/><path d="M143 78l11 8 11-8"/>`,
    // clock
    `<circle cx="64" cy="86" r="11"/><path d="M64 80v6l4 2"/>`,
    // document
    `<path d="M206 82h12l5 5v15a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2V84a2 2 0 0 1 2-2Zm12 0v5h5M209 93h9m-9 4h6"/>`,
    // star
    `<path d="M30 132l3.2 6.5 7.2 1-5.2 5 1.2 7.2-6.4-3.4-6.4 3.4 1.2-7.2-5.2-5 7.2-1 3.2-6.5Z"/>`,
    // lightbulb
    `<path d="M114 142a8 8 0 1 0-12 6.8c1 .7 1.5 1.8 1.5 3.2h9c0-1.4.5-2.5 1.5-3.2a8 8 0 0 0 0-6.8Zm-9 14h6"/>`,
    // paperclip
    `<path d="M188 140l-10 10a5 5 0 0 0 7 7l12-12a3.5 3.5 0 0 0-5-5l-10 10a2 2 0 0 0 3 3l8-8"/>`,
    // calendar
    `<rect x="52" y="186" width="22" height="20" rx="3"/><path d="M52 193h22M58 183v5m10-5v5"/>`,
    // bookmark
    `<path d="M142 186h14a2 2 0 0 1 2 2v20l-9-6-9 6v-20a2 2 0 0 1 2-2Z"/>`,
    // bell
    `<path d="M208 190a7 7 0 0 1 14 0c0 6 2 8 3 9h-20c1-1 3-3 3-9Zm4 13a3 3 0 0 0 6 0"/>`,
    `</g></svg>`,
  ].join("");
  return `url("data:image/svg+xml,${svg.replace(/"/g, "'").replace(/</g, "%3C").replace(/>/g, "%3E").replace(/\s+/g, " ")}")`;
}

function storageKey(userId: string | undefined) {
  return `avantage-chat-appearance:${userId ?? "guest"}`;
}

export function readChatAppearance(userId: string | undefined, chatKey: string): ChatAppearance {
  if (typeof window === "undefined") return { theme: "light" };
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (!raw) return { theme: "light" };
    const parsed = JSON.parse(raw) as Record<string, ChatAppearance>;
    const entry = parsed?.[chatKey];
    const theme: ChatThemeId = entry?.theme === "warm" || entry?.theme === "dark" ? entry.theme : "light";
    const background = entry?.background && /^#[0-9a-fA-F]{6}$/.test(entry.background) ? entry.background : undefined;
    return { theme, background };
  } catch {
    return { theme: "light" };
  }
}

export function writeChatAppearance(userId: string | undefined, chatKey: string, appearance: ChatAppearance) {
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    const parsed = raw ? (JSON.parse(raw) as Record<string, ChatAppearance>) : {};
    const next: ChatAppearance = {
      theme: appearance.theme,
      ...(appearance.background && /^#[0-9a-fA-F]{6}$/.test(appearance.background) ? { background: appearance.background } : {}),
    };
    parsed[chatKey] = next;
    window.localStorage.setItem(storageKey(userId), JSON.stringify(parsed));
  } catch {
    // ignore storage quota errors
  }
}
