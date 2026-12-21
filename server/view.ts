import { databaseError, databaseFile } from "./db.ts";
import { all, get } from "./db.ts";
import { readConfig } from "./config.ts";
import { parseGrid } from "./mapgen.ts";
import { effectiveMaxMp, hasItem, player, priceOf, recentLog, worldScaled, wornSkill, type Player } from "./util.ts";
import { defaultPalette, paletteFromJson, type Palette } from "./palette.ts";
import { currentPlayNote } from "./note.ts";

export type Cell = { ch: string; kind: string; note: string };
export type Action = { id: string; label: string };
export type View = {
  screen: "title" | "play" | "error";
  error: string;
  note: string;
  world: string;
  region: string;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  lean: string;
  gold: number;
  steps: number;
  saved: boolean;
  log: string[];
  map: Cell[][];
  atlas: Array<{ x: number; y: number; ch: string; name: string; sighting: string; here: boolean; seen: boolean; generated: boolean }>;
  bag: Array<{ id: string; name: string; kind: string; qty: number; worn: boolean; slot: string; durability: number; affixName: string }>;
  worn: { hand: string; body: string; wear: string };
  canWear: boolean;
  quests: Array<{ id: string; line: string; status: string }>;
  goal: string;
  talk: { name: string; shop: Array<{ id: string; name: string; price: number }>; memories: Array<{ id: string; text: string }> } | null;
  combat: { name: string; hp: number; max: number; mp: number; maxMp: number } | null;
  actions: Action[];
  settings: { baseUrl: string; model: string; hasKey: boolean; saveFile: string };
  palette: Palette;
};

type Quest = {
  id: string;
  giver_id: string;
  template: string;
  target_ref: string;
  target_name: string;
  count_need: number;
  count_have: number;
  status: string;
  phrase: string;
  allow_betray: number;
};

export function buildView(): View {
  const settings = settingsOf();
  const empty = blank(settings);
  if (databaseError()) return { ...empty, screen: "error", error: databaseError() };
  const who = player();
  if (!who?.world_id) return empty;
  const region = get<{ id: string; name: string; x: number; y: number; biome: string; tiles: string; mask: string; local_w: number; local_h: number }>(
    "SELECT id, name, x, y, biome, tiles, mask, local_w, local_h FROM regions WHERE world_id = ? AND x = ? AND y = ?",
    who.world_id,
    who.rx,
    who.ry,
  );
  const world = get<{ name: string; width: number; height: number; palette_json: string }>(
    "SELECT name, width, height, palette_json FROM worlds WHERE id = ?",
    who.world_id,
  );
  if (!region || !world) return empty;
  const focus = who.focus_id;
  const scaled = worldScaled(who.world_id);
  const quests = all<Quest>("SELECT * FROM quests");
  const talk = who.mode === "talk" && focus ? talkOf(focus, scaled) : null;
  const combat = who.mode === "combat" && focus ? combatOf(focus) : null;
  const rows = all<{ id: string; name: string; kind: string; qty: number; durability: number; affix_name: string }>(
    "SELECT items.id AS id, items.name AS name, items.kind AS kind, inventory.qty AS qty, items.durability AS durability, items.affix_name AS affix_name FROM inventory JOIN items ON items.id = inventory.item_id",
  );
  return {
    screen: "play",
    error: "",
    note: currentPlayNote(),
    world: world.name,
    region: region.name,
    hp: who.hp,
    maxHp: who.max_hp,
    mp: who.mode === "combat" && scaled ? who.mp : 0,
    maxMp: who.mode === "combat" && scaled ? effectiveMaxMp(who) : 0,
    lean: "",
    gold: who.gold,
    steps: who.steps,
    saved: who.steps > 0 && who.steps % 5 === 0,
    log: recentLog(),
    map: drawMap(who.world_id, region, world, who.x, who.y, who.steps, quests),
    atlas: drawAtlas(who.world_id, who.rx, who.ry),
    bag: rows.map((item) => ({
      ...item,
      worn: item.id === who.worn_weapon || item.id === who.worn_armor || item.id === who.worn_trinket,
      slot: item.kind === "weapon" ? "hand" : item.kind === "armor" ? "body" : item.kind === "trinket" ? "wear" : "",
      durability: item.durability,
      affixName: item.affix_name,
    })),
    worn: {
      hand: gearName(who.worn_weapon),
      body: gearName(who.worn_armor),
      wear: gearName(who.worn_trinket),
    },
    canWear: scaled && who.mode !== "combat",
    quests: quests
      .filter((quest) => quest.status !== "failed")
      .map((quest) => ({ id: quest.id, status: quest.status, line: questLine(quest) })),
    goal: goalOf(who.world_id, quests),
    talk,
    combat,
    actions: actionsOf(who, scaled, focus, talk, combat, quests),
    settings,
    palette: paletteFromJson(world.palette_json),
  };
}

function blank(settings: View["settings"]): View {
  return {
    screen: "title",
    error: "",
    note: currentPlayNote(),
    world: "",
    region: "",
    hp: 0,
    maxHp: 0,
    mp: 0,
    maxMp: 0,
    lean: "",
    gold: 0,
    steps: 0,
    saved: false,
    log: recentLog(),
    map: [],
    atlas: [],
    bag: [],
    worn: { hand: "", body: "", wear: "" },
    canWear: false,
    quests: [],
    goal: "",
    talk: null,
    combat: null,
    actions: [],
    settings,
    palette: defaultPalette(),
  };
}

function goalOf(worldId: string, quests: Quest[]): string {
  const fallback = "打倒这一带最难对付的";
  const bossQuest = quests.find((quest) => quest.template === "boss");
  if (bossQuest?.status === "done") {
    const done = get<{ goal_done: string }>("SELECT goal_done FROM worlds WHERE id = ?", worldId)?.goal_done?.trim();
    return done || "大事已了结。";
  }
  if (bossQuest?.phrase) return bossQuest.phrase;
  const thread = get<{ note: string; target_name: string }>(
    "SELECT note, target_name FROM threads WHERE world_id = ? AND template = 'boss' LIMIT 1",
    worldId,
  );
  if (!thread) return fallback;
  try {
    const note = JSON.parse(thread.note || "{}") as { line?: string };
    return (note.line || thread.target_name || fallback).slice(0, 40);
  } catch {
    return thread.target_name || fallback;
  }
}

function settingsOf(): View["settings"] {
  const config = readConfig();
  return { baseUrl: config.llm.baseUrl, model: config.llm.model, hasKey: Boolean(config.llm.apiKey), saveFile: databaseFile() };
}

function drawMap(
  worldId: string,
  region: { id: string; x: number; y: number; tiles: string; mask: string; local_w: number; local_h: number },
  world: { width: number; height: number },
  px: number,
  py: number,
  steps: number,
  quests: Quest[],
): Cell[][] {
  const tiles = parseGrid(region.tiles);
  const mask = region.mask ? parseGrid(region.mask) : [];
  const npcs = all<{ id: string; x: number; y: number; shop: number }>("SELECT id, x, y, shop FROM npcs WHERE region_id = ?", region.id);
  const props = all<{
    x: number;
    y: number;
    fact: string;
    layer: string;
    key_item_id: string | null;
    item_id: string | null;
    heals: number;
    is_loot: number;
    loot_taken: number;
    loot_item_id: string | null;
  }>(
    "SELECT x, y, fact, layer, key_item_id, item_id, heals, is_loot, loot_taken, loot_item_id FROM props WHERE region_id = ?",
    region.id,
  );
  const mobs = all<{ x: number; y: number; hp: number; boss: number; dead_until_step: number | null }>(
    "SELECT x, y, hp, boss, dead_until_step FROM monsters WHERE region_id = ?",
    region.id,
  );
  return tiles.map((row, y) =>
    [...row].map((tile, x) => {
      const known = mask[y]?.[x] === "1" || (x === px && y === py);
      if (!known) return { ch: "·", kind: "fog", note: "" };
      if (x === px && y === py) return { ch: "*", kind: "you", note: "" };
      const npc = npcs.find((row) => row.x === x && row.y === y);
      if (npc) return npcGlyph(npc, quests);
      const prop = props.find((row) => row.x === x && row.y === y && propShown(row));
      if (prop) return { ch: "%", kind: "prop", note: "" };
      const mob = mobs.find((row) => row.x === x && row.y === y && row.hp > 0 && (row.dead_until_step == null || row.dead_until_step > steps));
      if (mob) return { ch: mob.boss ? "W" : "w", kind: mob.boss ? "boss" : "mob", note: "" };
      const exit = edgeGlyph(region.x, region.y, x, y, tiles[0]?.length ?? 0, tiles.length, world.width, world.height);
      if (exit && tile !== "+") return { ch: exit, kind: "exit", note: beyond(worldId, exit) };
      return { ch: tile, kind: tile === "+" ? "block" : "floor", note: "" };
    }),
  );
}

function edgeGlyph(rx: number, ry: number, x: number, y: number, w: number, h: number, worldW: number, worldH: number): string {
  if (rx === 0 && x === 0) return "<";
  if (rx === worldW - 1 && x === w - 1) return ">";
  if (ry === 0 && y === 0) return "^";
  if (ry === worldH - 1 && y === h - 1) return "v";
  return "";
}

function beyond(worldId: string, glyph: string): string {
  const edge = glyph === "<" ? "W" : glyph === ">" ? "E" : glyph === "^" ? "N" : "S";
  const seam = get<{ a_world: string; a_edge: string; b_world: string; b_edge: string }>(
    "SELECT a_world, a_edge, b_world, b_edge FROM seams WHERE (a_world = ? AND a_edge = ?) OR (b_world = ? AND b_edge = ?)",
    worldId,
    edge,
    worldId,
    edge,
  );
  if (!seam) return "再往外会到一处新地方。";
  const otherId = seam.a_world === worldId && seam.a_edge === edge ? seam.b_world : seam.a_world;
  const other = get<{ name: string; sighting: string }>("SELECT name, sighting FROM worlds WHERE id = ?", otherId);
  if (!other?.name) return "再往外会到一处新地方。";
  return other.sighting ? `${other.name}。${other.sighting}` : other.name;
}

function npcGlyph(npc: { id: string; shop: number }, quests: Quest[]): Cell {
  const turn = quests.some((quest) => quest.status === "active" && ready(quest, npc.id));
  const offer = quests.some((quest) => quest.status === "offered" && quest.giver_id === npc.id);
  const underway = quests.some((quest) => quest.status === "active" && quest.giver_id === npc.id && quest.count_have < quest.count_need);
  if (turn) return { ch: "?", kind: "quest", note: "" };
  if (offer) return { ch: "!", kind: "quest", note: "" };
  if (underway) return { ch: "i", kind: "quest", note: "" };
  if (npc.shop) return { ch: "$", kind: "shop", note: "" };
  return { ch: "p", kind: "npc", note: "" };
}

function propShown(prop: {
  fact: string;
  layer: string;
  key_item_id: string | null;
  item_id: string | null;
  heals: number;
  is_loot: number;
  loot_taken: number;
  loot_item_id: string | null;
}): boolean {
  if (prop.is_loot && prop.loot_taken) return false;
  if (prop.heals) return true;
  if (prop.is_loot && prop.loot_item_id) return true;
  if (prop.layer === "locked" || prop.key_item_id) return true;
  if (prop.item_id) return true;
  const fact = (prop.fact || "").trim();
  return Boolean(fact && fact !== "没什么特别的。" && fact !== "没什么特别的");
}

function drawAtlas(worldId: string, rx: number, ry: number): View["atlas"] {
  return all<{ x: number; y: number; biome: string; name: string; sighting: string; generated: number }>(
    "SELECT x, y, biome, name, sighting, generated FROM regions WHERE world_id = ? ORDER BY y, x",
    worldId,
  ).map((cell) => ({
    x: cell.x,
    y: cell.y,
    ch: cell.biome === "town" ? "0" : cell.biome === "village" ? '"' : "~",
    name: cell.name,
    sighting: cell.sighting,
    here: cell.x === rx && cell.y === ry,
    seen: Boolean(cell.sighting) || (cell.x === rx && cell.y === ry),
    generated: cell.generated === 1,
  }));
}

function gearName(itemId: string): string {
  if (!itemId || !hasItem(itemId)) return "";
  const row = get<{ name: string; affix_name: string }>("SELECT name, affix_name FROM items WHERE id = ?", itemId);
  if (!row?.name) return "";
  return row.affix_name ? `${row.name}（${row.affix_name}）` : row.name;
}

function talkOf(id: string, scaled: boolean): View["talk"] {
  const npc = get<{ name: string; shop: number; stock: string }>("SELECT name, shop, stock FROM npcs WHERE id = ?", id);
  if (!npc) return null;
  let shop: Array<{ id: string; name: string; price: number }> = [];
  if (npc.shop) {
    try {
      const rows = JSON.parse(npc.stock) as Array<{ id?: string; name?: string; kind?: string; price?: number }>;
      shop = rows
        .filter((row) => row.id && row.name && row.kind && row.kind !== "key")
        .map((row) => ({
          id: row.id ?? "",
          name: row.name ?? "",
          price: row.price && row.price > 0 ? row.price : priceOf(row.kind ?? "", scaled),
        }));
    } catch {
      shop = [];
    }
  }
  return { name: npc.name, shop, memories: [] };
}

export function snapshot(): unknown {
  return {
    player: player(),
    worlds: all("SELECT id, name, width, height, sighting FROM worlds"),
    regions: all("SELECT world_id, x, y, biome, name, sighting, generated FROM regions"),
    quests: all("SELECT status, template, phrase, target_name FROM quests"),
    seams: all("SELECT a_world, a_edge, b_world, b_edge FROM seams"),
  };
}

function combatOf(id: string): View["combat"] {
  const mob = get<{ name: string; hp: number; max_hp: number; mp: number; max_mp: number }>(
    "SELECT name, hp, max_hp, mp, max_mp FROM monsters WHERE id = ?",
    id,
  );
  return mob ? { name: mob.name, hp: mob.hp, max: mob.max_hp, mp: mob.mp, maxMp: mob.max_mp } : null;
}

function actionsOf(who: Player, scaled: boolean, focus: string | null, talk: View["talk"], combat: View["combat"], quests: Quest[]): Action[] {
  const actions: Action[] = [];
  if (who.mode === "combat" && combat) {
    actions.push({ id: "attack", label: "打" });
    if (scaled && who.skill_a_name) actions.push({ id: "skill:a", label: who.skill_a_name });
    if (scaled && who.skill_b_name) actions.push({ id: "skill:b", label: who.skill_b_name });
    const extra = scaled ? wornSkill(who) : undefined;
    if (extra) actions.push({ id: "skill:x", label: extra.name });
    if (scaled && who.charge_name) actions.push({ id: "charge", label: who.charge_name });
    if (hasFood()) actions.push({ id: "food", label: "吃东西" });
    actions.push({ id: "flee", label: "退开" });
    return actions;
  }
  if (who.mode === "talk" && focus) {
    for (const item of talk?.shop ?? []) actions.push({ id: `buy:${item.id}`, label: `买${item.name}（${item.price}）` });
    for (const quest of quests) {
      if (quest.status === "offered" && quest.giver_id === focus) {
        actions.push({ id: `accept:${quest.id}`, label: quest.phrase || "答应" });
      }
      if (quest.allow_betray && (quest.status === "offered" || quest.status === "active") && quest.giver_id === focus) {
        actions.push({ id: `betray:${quest.id}`, label: "翻脸" });
      }
      if (quest.status === "active" && ready(quest, focus)) {
        actions.push({ id: `turnin:${quest.id}`, label: `交差：${quest.phrase || quest.target_name}` });
      }
    }
    if (who.hp < who.max_hp && hasFood()) actions.push({ id: "food", label: "吃东西" });
  }
  return actions;
}

function ready(quest: Quest, focus: string): boolean {
  if (quest.template === "deliver") {
    const [itemId, receiver] = quest.target_ref.split("|");
    return focus === receiver && Boolean(itemId) && hasItem(itemId);
  }
  return focus === quest.giver_id && quest.count_have >= quest.count_need;
}

function questLine(quest: Quest): string {
  const state = quest.status === "offered" ? "未答应" : quest.status === "active" ? "进行中" : "已完成";
  return `${state} ${quest.phrase || quest.target_name}`;
}

function hasFood(): boolean {
  return Boolean(
    get("SELECT items.id FROM inventory JOIN items ON items.id = inventory.item_id WHERE items.kind = 'food' AND inventory.qty > 0 LIMIT 1"),
  );
}
