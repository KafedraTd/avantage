export const stickerIconNames = [
  "tag", "star", "flag", "check", "clock", "bolt", "flame", "bug",
  "monitor", "smartphone", "globe", "palette", "book", "users", "briefcase", "graduation",
] as const;

export type StickerIconName = (typeof stickerIconNames)[number];
