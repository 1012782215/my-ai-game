export type Palette = {
  paper: string;
  ink: string;
  muted: string;
  quest: string;
  shop: string;
  foe: string;
};

const PAPER = "#ffffff";
const INK = "#000000";
const QUEST = "#8a5a00";
const SHOP = "#1b6b3a";
const FOE = "#a32020";

const QUEST_FALLBACKS = ["#8a5a00", "#c9a227", "#5c3b00", "#e6c35c", "#3d4f00"];
const SHOP_FALLBACKS = ["#1b6b3a", "#0d4a28", "#3d9a5f", "#145c4a", "#7dcea0"];
const FOE_FALLBACKS = ["#a32020", "#7a1212", "#d14b4b", "#8b1e4a", "#e08080"];

export function defaultPalette(): Palette {
  return { paper: PAPER, ink: INK, muted: "#666666", quest: QUEST, shop: SHOP, foe: FOE };
}

export function settlePalette(raw: unknown): Palette {
  const fallback = defaultPalette();
  const row = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const paper = readHex(row.paper);
  const givenInk = readHex(row.ink);
  if (!paper || !givenInk) return fallback;
  let ink = givenInk;
  if (contrast(ink, paper) < 4.5) ink = fartherInk(paper);
  if (ink === paper || contrast(ink, paper) < 4.5) return fallback;
  const muted = onPaper(row.muted, paper, ink);
  const quest = distinct(row.quest, paper, ink, QUEST_FALLBACKS, [muted]);
  const shop = distinct(row.shop, paper, ink, SHOP_FALLBACKS, [muted, quest]);
  const foe = distinct(row.foe, paper, ink, FOE_FALLBACKS, [muted, quest, shop]);
  return { paper, ink, muted, quest, shop, foe };
}

export function paletteFromJson(raw: string | null | undefined): Palette {
  if (!raw) return defaultPalette();
  try {
    const data = JSON.parse(raw) as unknown;
    if (!data || typeof data !== "object") return defaultPalette();
    const row = data as Record<string, unknown>;
    const paper = readHex(row.paper);
    const ink = readHex(row.ink);
    if (!paper || !ink || ink === paper) return defaultPalette();
    return settlePalette(row);
  } catch {
    return defaultPalette();
  }
}

function onPaper(value: unknown, paper: string, ink: string): string {
  const color = readHex(value);
  if (!color || color === paper || contrast(color, paper) < 3) return ink;
  return color;
}

function distinct(value: unknown, paper: string, ink: string, fallbacks: string[], others: string[]): string {
  const given = readHex(value);
  if (given && usable(given, paper, ink, others)) return given;
  for (const color of fallbacks) {
    if (usable(color, paper, ink, others)) return color;
  }
  return fartherInk(paper) === ink ? fallbacks[0] ?? ink : ink;
}

function usable(color: string, paper: string, ink: string, others: string[]): boolean {
  if (color === paper || contrast(color, paper) < 3) return false;
  if (tooClose(color, ink)) return false;
  return others.every((other) => !tooClose(color, other));
}

function tooClose(a: string, b: string): boolean {
  if (a === b) return true;
  return dist(a, b) < 70;
}

function dist(a: string, b: string): number {
  const left = rgb(a);
  const right = rgb(b);
  return Math.hypot(left.r - right.r, left.g - right.g, left.b - right.b);
}

function rgb(hex: string): { r: number; g: number; b: number } {
  const n = Number.parseInt(hex.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function fartherInk(paper: string): string {
  return contrast("#ffffff", paper) > contrast("#000000", paper) ? "#ffffff" : "#000000";
}

function readHex(value: unknown): string | null {
  const match = String(value ?? "").trim().match(/^#?([0-9a-fA-F]{6})$/);
  return match?.[1] ? `#${match[1].toLowerCase()}` : null;
}

function contrast(a: string, b: string): number {
  const left = luminance(a);
  const right = luminance(b);
  const hi = Math.max(left, right);
  const lo = Math.min(left, right);
  return (hi + 0.05) / (lo + 0.05);
}

function luminance(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  const channel = (shift: number) => {
    const s = ((n >> shift) & 255) / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0);
}
