export type Biome = "town" | "village" | "wild";

export function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

export function layBiomes(
  width: number,
  height: number,
  rng: () => number,
): Biome[][] {
  const grid: Biome[][] = Array.from({ length: height }, () =>
    Array.from({ length: width }, () => "wild" as Biome),
  );
  const towns = clamp(Math.round((width * height) / 40), 1, 4);
  const centers: Array<[number, number]> = [];
  for (let i = 0; i < towns; i++) {
    const x = clamp(Math.floor(rng() * width), 1, width - 2);
    const y = clamp(Math.floor(rng() * height), 1, height - 2);
    centers.push([x, y]);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < width && ny < height && Math.abs(dx) + Math.abs(dy) <= 1) {
          grid[ny][nx] = "town";
        }
      }
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (grid[y][x] !== "wild") continue;
      const near = neighbors4(x, y, width, height).some(([nx, ny]) => grid[ny][nx] === "town");
      if (near && rng() < 0.72) grid[y][x] = "village";
    }
  }
  if (!grid.some((row) => row.includes("town"))) grid[Math.floor(height / 2)][Math.floor(width / 2)] = "town";
  return grid;
}

export function neighbors4(x: number, y: number, w: number, h: number): Array<[number, number]> {
  return [
    [x, y - 1],
    [x, y + 1],
    [x - 1, y],
    [x + 1, y],
  ].filter(([nx, ny]) => nx >= 0 && ny >= 0 && nx < w && ny < h) as Array<[number, number]>;
}

export function floorChar(biome: Biome): string {
  if (biome === "town") return "-";
  if (biome === "village") return '"';
  return "~";
}

export function localSize(biome: Biome, rng: () => number): number {
  const span = biome === "town" ? [12, 16] : biome === "village" ? [10, 14] : [10, 16];
  return span[0] + Math.floor(rng() * (span[1] - span[0] + 1));
}

export function buildLocalMap(biome: Biome, size: number, rng: () => number): string[][] {
  const floor = floorChar(biome);
  const tiles = Array.from({ length: size }, () => Array.from({ length: size }, () => floor));
  const density = biome === "town" ? 0.22 : biome === "village" ? 0.16 : 0.12;
  const mid = Math.floor(size / 2);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (x === mid || y === mid) continue;
      if (rng() < density) tiles[y][x] = "+";
    }
  }
  carveCross(tiles, floor);
  if (!exitsReachable(tiles, floor)) carveCross(tiles, floor);
  return tiles;
}

export function carveCross(tiles: string[][], floor: string): void {
  const h = tiles.length;
  const w = tiles[0].length;
  const midX = Math.floor(w / 2);
  const midY = Math.floor(h / 2);
  for (let x = 0; x < w; x++) tiles[midY][x] = floor;
  for (let y = 0; y < h; y++) tiles[y][midX] = floor;
}

export function exitsReachable(tiles: string[][], floor: string): boolean {
  const h = tiles.length;
  const w = tiles[0].length;
  const midX = Math.floor(w / 2);
  const midY = Math.floor(h / 2);
  const goals = [
    [0, midY],
    [w - 1, midY],
    [midX, 0],
    [midX, h - 1],
  ];
  const seen = new Set<string>();
  const q: Array<[number, number]> = [[midX, midY]];
  seen.add(`${midX},${midY}`);
  while (q.length) {
    const [x, y] = q.shift()!;
    for (const [nx, ny] of neighbors4(x, y, w, h)) {
      const key = `${nx},${ny}`;
      if (seen.has(key)) continue;
      if (tiles[ny][nx] === "+") continue;
      if (tiles[ny][nx] !== floor && tiles[ny][nx] !== "-" && tiles[ny][nx] !== '"' && tiles[ny][nx] !== "~") {
        continue;
      }
      seen.add(key);
      q.push([nx, ny]);
    }
  }
  return goals.every(([x, y]) => seen.has(`${x},${y}`));
}

export function highwayCells(size: number): Set<string> {
  const mid = Math.floor(size / 2);
  const set = new Set<string>();
  for (let i = 0; i < size; i++) {
    set.add(`${i},${mid}`);
    set.add(`${mid},${i}`);
  }
  return set;
}

export function revealMask(mask: string[][], x: number, y: number, radius = 4): void {
  const h = mask.length;
  const w = mask[0].length;
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) > radius) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < w && ny < h) mask[ny][nx] = "1";
    }
  }
}

export function blankMask(size: number): string[][] {
  return Array.from({ length: size }, () => Array.from({ length: size }, () => "0"));
}

export function parseGrid(text: string): string[][] {
  if (!text) return [];
  return text.split("\n").map((row) => row.split(""));
}

export function stringifyGrid(grid: string[][]): string {
  return grid.map((row) => row.join("")).join("\n");
}

export function mapRow(index: number, fromSize: number, toSize: number): number {
  if (fromSize <= 1 || toSize <= 1) return 0;
  return clamp(Math.round((index * (toSize - 1)) / (fromSize - 1)), 0, toSize - 1);
}

export function countsFor(biome: Biome, area: number): { npcs: number; props: number; monsters: number } {
  const scale = area / 64;
  const pick = (lo: number, hi: number, rngValue: number) =>
    Math.max(0, Math.round((lo + (hi - lo) * rngValue) * scale));
  if (biome === "town") return { npcs: pick(6, 12, 0.5), props: pick(8, 16, 0.45), monsters: 0 };
  if (biome === "village") return { npcs: pick(2, 4, 0.5), props: pick(2, 5, 0.5), monsters: pick(2, 5, 0.5) };
  return { npcs: area >= 64 && scale >= 1 ? 1 : 0, props: pick(0, 2, 0.4), monsters: pick(4, 10, 0.45) };
}

export function oppositeEdge(edge: "W" | "E" | "N" | "S"): "W" | "E" | "N" | "S" {
  if (edge === "W") return "E";
  if (edge === "E") return "W";
  if (edge === "N") return "S";
  return "N";
}
