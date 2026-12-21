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

export function defaultPalette(): Palette {
  return { paper: PAPER, ink: INK, muted: "#666666", quest: INK, shop: INK, foe: INK };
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
  return {
    paper,
    ink,
    muted: onPaper(row.muted, paper, ink),
    quest: onPaper(row.quest, paper, ink),
    shop: onPaper(row.shop, paper, ink),
    foe: onPaper(row.foe, paper, ink),
  };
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
    return {
      paper,
      ink,
      muted: readHex(row.muted) ?? ink,
      quest: readHex(row.quest) ?? ink,
      shop: readHex(row.shop) ?? ink,
      foe: readHex(row.foe) ?? ink,
    };
  } catch {
    return defaultPalette();
  }
}

function onPaper(value: unknown, paper: string, ink: string): string {
  const color = readHex(value);
  if (!color || color === paper || contrast(color, paper) < 3) return ink;
  return color;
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
