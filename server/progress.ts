export type AtlasCell = { x: number; y: number; biome: string };

type State = {
  busy: boolean;
  lines: string[];
  current: string;
  atlas: AtlasCell[];
};

let depth = 0;
let state: State = { busy: false, lines: [], current: "", atlas: [] };

export function progressSnapshot(): State {
  return { busy: state.busy, lines: state.lines.slice(-12), current: state.current, atlas: state.atlas.map((cell) => ({ ...cell })) };
}

export function openJob(): void {
  if (depth === 0) state = { busy: true, lines: [], current: "", atlas: [] };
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
