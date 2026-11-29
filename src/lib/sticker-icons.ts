export const stickerIconNames = [
  "tag", "star", "flag", "check", "clock", "bolt", "flame", "bug",
  "monitor", "smartphone", "globe", "palette", "book", "users", "briefcase", "graduation",
  "code", "layers", "layout", "list", "clipboard", "calendar", "timer", "hourglass",
  "target", "trophy", "heart", "bookmark", "bell", "message", "mail", "megaphone",
  "link", "paperclip", "file", "image", "search", "settings", "wrench", "rocket",
] as const;

export type StickerIconName = (typeof stickerIconNames)[number];
