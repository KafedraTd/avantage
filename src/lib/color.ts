export const yougileColorRows = [
  ["#7b869e", "#ff8c8c", "#e9a24f", "#fce258", "#7cae5e", "#49c5bc", "#8cacff", "#cc8cff"],
  ["#667085", "#eb3737", "#f2732b", "#f5cc00", "#5cdc11", "#08a7a9", "#5089f2", "#e25ef2"],
] as const;

// Extended palette: the 16 YouGile colors plus 16 additional soft/deep variants.
export const counterpartyColorRows = [
  ...yougileColorRows.map((row) => [...row]),
  ["#94a3b8", "#fca5a5", "#fdba74", "#fde68a", "#86efac", "#5eead4", "#93c5fd", "#d8b4fe"],
  ["#475569", "#b91c1c", "#c2410c", "#a16207", "#15803d", "#0f766e", "#1d4ed8", "#a21caf"],
] as const;

export const counterpartyColors: string[] = counterpartyColorRows.flat() as unknown as string[];

export function hexToHsl(hex: string) {
  const value = hex.replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(value)) return { h: 220, s: 0.15, l: 0.55 };
  const [r, g, b] = [0, 2, 4].map((index) => parseInt(value.slice(index, index + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const delta = max - min;
  const s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  const h = max === r ? (g - b) / delta + (g < b ? 6 : 0) : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  return { h: h * 60, s, l };
}

export function hslToHex(h: number, s: number, l: number) {
  const chroma = (1 - Math.abs(2 * l - 1)) * s;
  const x = chroma * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - chroma / 2;
  const [r, g, b] = h < 60 ? [chroma, x, 0] : h < 120 ? [x, chroma, 0] : h < 180 ? [0, chroma, x] : h < 240 ? [0, x, chroma] : h < 300 ? [x, 0, chroma] : [chroma, 0, x];
  return `#${[r, g, b].map((channel) => Math.round((channel + m) * 255).toString(16).padStart(2, "0")).join("")}`;
}

export function alphaColor(hex: string, alpha: number) {
  const value = hex.replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(value)) return hex;
  const [r, g, b] = [0, 2, 4].map((index) => parseInt(value.slice(index, index + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function softBackground(hex: string) {
  const { h, s } = hexToHsl(hex);
  return hslToHex(h, Math.min(0.24, s * 0.46), 0.9);
}

export function readableForeground(hex: string) {
  const { h, s } = hexToHsl(hex);
  if (s < 0.25) return hslToHex(h, s, 0.28);
  return hslToHex(h, Math.min(0.8, Math.max(0.45, s)), 0.24);
}

export function tintOnWhite(hex: string, alpha: number) {
  const value = hex.replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(value)) return hex;
  const [r, g, b] = [0, 2, 4].map((index) => parseInt(value.slice(index, index + 2), 16));
  const mix = (channel: number) => Math.round(channel * alpha + 255 * (1 - alpha));
  return `#${[r, g, b].map((channel) => mix(channel).toString(16).padStart(2, "0")).join("")}`;
}
