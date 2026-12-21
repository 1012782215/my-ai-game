import { type Palette } from "./palette.ts";

export type AtlasCell = { x: number; y: number; biome: string };

export type ModelStats = { yes: number; no: number; cache: number };

type State = {
  busy: boolean;
  lines: string[];
  current: string;
  atlas: AtlasCell[];
  palette: Palette | null;
  model: ModelStats;
};

let depth = 0;
let softFailStreak = 0;
let state: State = emptyState(false);

function emptyState(busy: boolean): State {
  return { busy, lines: [], current: "", atlas: [], palette: null, model: { yes: 0, no: 0, cache: 0 } };
}

export function progressSnapshot(): State {
  return {
    busy: state.busy,
    lines: state.lines.slice(-12),
    current: state.current,
    atlas: state.atlas.map((cell) => ({ ...cell })),
    palette: state.palette ? { ...state.palette } : null,
    model: { ...state.model },
  };
}

export function openJob(): void {
  if (depth === 0) {
    state = emptyState(true);
    softFailStreak = 0;
  }
  depth += 1;
}

export function closeJob(): void {
  depth = Math.max(0, depth - 1);
  if (depth === 0) {
    state.busy = false;
    state.current = "";
  }
}

export function setAtlas(cells: AtlasCell[]): void {
  state.atlas = cells.map((cell) => ({ x: cell.x, y: cell.y, biome: cell.biome }));
}

export function setPalette(palette: Palette): void {
  state.palette = { ...palette };
}

export function noteModelUse(kind: "yes" | "no" | "cache"): void {
  state.model[kind] += 1;
}

export function modelStats(): ModelStats {
  return { ...state.model };
}

/** 本轮生成已连续软失败够多次时，后面不再打模型。 */
export function shouldSkipModel(): boolean {
  return softFailStreak >= 3;
}

export function noteSoftFail(): void {
  softFailStreak += 1;
}

export function clearSoftFail(): void {
  softFailStreak = 0;
}

export async function step<T>(label: string, work: () => Promise<T>): Promise<T> {
  const started = Date.now();
  state.current = label;
  state.lines = [...state.lines, label].slice(-20);
  console.log(`[gen] ${label} 开始`);
  try {
    const value = await work();
    console.log(`[gen] ${label} 完成 ${Date.now() - started}ms`);
    return value;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.log(`[gen] ${label} 失败 ${Date.now() - started}ms ${message.slice(0, 120)}`);
    throw error;
  }
}
