import { get } from "./db.ts";
import { json, type Player } from "./util.ts";

type Cell = { ch: string; kind: string };

export type Hint = { id: string; text: string };

const GLYPH: Record<string, string> = {
  "*": "这是你。",
  "-": "这是城里的路。",
  '"': "这是村里的路。",
  "~": "这是野地。",
  "+": "这是过不去的。",
  $: "这是商人。",
  p: "这是人。",
  "%": "这是能用的东西。",
  w: "这是会挡路的怪物。",
  W: "这是这一带最难对付的。",
  "<": "这是世界西边，走出去会到另一处。",
  ">": "这是世界东边，走出去会到另一处。",
  "^": "这是世界北边，走出去会到另一处。",
  v: "这是世界南边，走出去会到另一处。",
  "·": "这是还没看见的。",
};

const FIRST_MAP = new Set(["*", "-", '"', "~", "+", "p", "$"]);

export function glyphTable(): Array<[string, string]> {
  return [
    ["*", "你"],
    ["-", "城里的路"],
    ['"', "村里的路"],
    ["~", "野地"],
    ["+", "过不去"],
    ["$", "商人"],
    ["p", "人"],
    ["%", "能用的东西"],
    ["w", "会挡路的怪物"],
    ["W", "这一带最难对付的"],
    ["<", "世界西边，走出去会到另一处"],
    [">", "世界东边"],
    ["^", "世界北边"],
    ["v", "世界南边"],
    ["·", "还没看见"],
    ["任务色", "字还是原来那个，颜色换成任务色并加粗，表示这里有事可接、可交或要去办"],
  ];
}

export function glyphLegendText(): string {
  return glyphTable()
    .map(([ch, name]) => `${ch}　${name}`)
    .join("\n");
}

export function currentHint(who: Player, map: Cell[][], combat: boolean): Hint | null {
  if (who.hints_on !== 1) return null;
  if (!firstWorld(who.world_id)) return null;
  if (who.mode === "talk") return null;
  const dismissed = new Set(json<string[]>(who.hints, []));
  const visible = visibleGlyphs(map);
  const ordered: Hint[] = [];
  if (who.opened) {
    ordered.push({ id: "walk", text: "走路用 W A S D。走上一个人就能说话。从那一格走出去就离开对话。" });
    ordered.push({ id: "map", text: mapIntro(visible) });
  }
  if (map.some((row) => row.some((cell) => cell.kind === "quest"))) {
    ordered.push({
      id: "quest",
      text: "任务色的字表示这里有事。任务页先写要你做什么和进度，底下是对方原话。",
    });
  }
  if (combat) {
    ordered.push({ id: "fight", text: "打架时先选这一下做什么。把鼠标放在招式上，能看到这一下做什么。" });
  }
  if (leftStart(who)) {
    ordered.push({ id: "cross", text: "走出这一格的边，会进旁边那一格。已经铺过的会写走进哪里；还没铺的会先铺这一格。" });
  }
  for (const ch of visible) {
    if (FIRST_MAP.has(ch)) continue;
    const line = GLYPH[ch];
    if (line) ordered.push({ id: `glyph:${ch}`, text: line });
  }
  return ordered.find((hint) => !dismissed.has(hint.id)) ?? null;
}

export function withDismissed(who: Player, id: string): string {
  const dismissed = json<string[]>(who.hints, []);
  if (id && !dismissed.includes(id)) dismissed.push(id);
  return JSON.stringify(dismissed);
}

function firstWorld(worldId: string | null): boolean {
  if (!worldId) return false;
  const row = get<{ parent_note: string }>("SELECT parent_note FROM worlds WHERE id = ?", worldId);
  return !row?.parent_note;
}

function leftStart(who: Player): boolean {
  const town = get<{ x: number; y: number }>(
    "SELECT x, y FROM regions WHERE world_id = ? AND biome = 'town' ORDER BY y, x LIMIT 1",
    who.world_id,
  );
  if (!town) return false;
  return who.rx !== town.x || who.ry !== town.y;
}

function visibleGlyphs(map: Cell[][]): Set<string> {
  const seen = new Set<string>();
  for (const row of map) for (const cell of row) if (cell.ch) seen.add(cell.ch);
  return seen;
}

function mapIntro(visible: Set<string>): string {
  const bits: string[] = [];
  if (visible.has("*")) bits.push("* 是你");
  if (visible.has("-")) bits.push("- 是城里的路");
  if (visible.has('"')) bits.push('" 是村里的路');
  if (visible.has("~")) bits.push("~ 是野地");
  if (visible.has("+")) bits.push("+ 是过不去");
  if (visible.has("p")) bits.push("p 是人");
  if (visible.has("$")) bits.push("$ 是商人");
  const shown = bits.length ? bits.join("，") : "格子上的字就是这一地是什么";
  return `地图是一字一地。${shown}。任务色表示有事。其余符号在帮助和图例里有全表。`;
}
