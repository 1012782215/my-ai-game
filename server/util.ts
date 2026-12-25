import { randomUUID } from "node:crypto";
import { all, get, run } from "./db.ts";

export const nid = (): string => randomUUID();

export function text(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

export function json<T>(text: string | null | undefined, fallback: T): T {
  if (!text) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

export type Player = {
  id: number;
  hp: number;
  max_hp: number;
  gold: number;
  steps: number;
  world_id: string | null;
  rx: number;
  ry: number;
  x: number;
  y: number;
  mode: string;
  focus_id: string | null;
  scene_counts: string;
  open_skill: string;
  skill_marks: number;
  mp: number;
  max_mp: number;
  skill_a_name: string;
  skill_a_effect: string;
  skill_a_cost: number;
  skill_b_name: string;
  skill_b_effect: string;
  skill_b_cost: number;
  charge_name: string;
  worn_weapon: string;
  worn_armor: string;
  worn_trinket: string;
  last_fight: string;
  name: string;
  hints: string;
  hints_on: number;
  opened: number;
  saved_step: number;
};

export type Gear = {
  id: string;
  name: string;
  kind: string;
  power: number;
  trait: string;
  durability: number;
  affix: string;
  affix_name: string;
  affix_skill_name: string;
  affix_skill_effect: string;
  affix_skill_cost: number;
};

export function worldScaled(worldId: string | null | undefined): boolean {
  if (!worldId) return false;
  const row = get<{ scaled: number }>("SELECT scaled FROM worlds WHERE id = ?", worldId);
  return row?.scaled === 1;
}

export function gearOf(itemId: string): Gear | undefined {
  if (!itemId || !hasItem(itemId)) return undefined;
  return get<Gear>(
    "SELECT id, name, kind, power, trait, durability, affix, affix_name, affix_skill_name, affix_skill_effect, affix_skill_cost FROM items WHERE id = ?",
    itemId,
  );
}

export function wornSkill(who: Player): { name: string; effect: string; cost: number } | undefined {
  for (const id of [who.worn_weapon, who.worn_armor, who.worn_trinket]) {
    const gear = gearOf(id);
    if (gear?.affix === "skill" && gear.affix_skill_name && gear.affix_skill_effect) {
      return { name: gear.affix_skill_name, effect: gear.affix_skill_effect, cost: gear.affix_skill_cost };
    }
  }
  return undefined;
}

export function effectiveMaxMp(who: Player): number {
  if (who.max_mp <= 0) return 0;
  const trinket = gearOf(who.worn_trinket);
  return who.max_mp + (trinket?.trait === "mp" ? 20 : 0);
}

export function player(): Player | undefined {
  return get<Player>("SELECT * FROM player WHERE id = 1");
}

export function journal(text: string, step = 0): void {
  run("INSERT INTO journal (text, step) VALUES (?, ?)", text, step);
  run("DELETE FROM journal WHERE id < (SELECT MAX(id) - 120 FROM journal)");
}

export function recentLog(): string[] {
  return all<{ text: string }>("SELECT text FROM journal ORDER BY id DESC LIMIT 16")
    .map((row) => row.text)
    .reverse();
}

export function addItem(itemId: string, qty = 1): void {
  const row = get<{ qty: number }>("SELECT qty FROM inventory WHERE item_id = ?", itemId);
  if (row) run("UPDATE inventory SET qty = ? WHERE item_id = ?", row.qty + qty, itemId);
  else run("INSERT INTO inventory (item_id, qty) VALUES (?, ?)", itemId, qty);
}

export function takeItem(itemId: string, qty = 1): boolean {
  const row = get<{ qty: number }>("SELECT qty FROM inventory WHERE item_id = ?", itemId);
  if (!row || row.qty < qty) return false;
  if (row.qty === qty) run("DELETE FROM inventory WHERE item_id = ?", itemId);
  else run("UPDATE inventory SET qty = ? WHERE item_id = ?", row.qty - qty, itemId);
  return true;
}

export function hasItem(itemId: string): boolean {
  const row = get<{ qty: number }>("SELECT qty FROM inventory WHERE item_id = ?", itemId);
  return Boolean(row && row.qty > 0);
}

export function priceOf(kind: string, scaled = false): number {
  if (!scaled) {
    if (kind === "weapon") return 24;
    if (kind === "food") return 8;
    if (kind === "trade") return 12;
    return 0;
  }
  if (kind === "weapon") return 80;
  if (kind === "armor") return 60;
  if (kind === "trinket") return 50;
  if (kind === "food") return 24;
  if (kind === "trade") return 40;
  return 0;
}

export function shelfFloor(kind: string, ownPrice: number, scaled: boolean): number {
  const catalog = ownPrice > 0 ? ownPrice : priceOf(kind, scaled);
  return Math.max(1, catalog);
}

export function quotePrice(floor: number, gold: number, scaled: boolean): number {
  const base = Math.max(1, floor);
  const reference = Math.max(1, priceOf("weapon", scaled));
  if (gold <= reference) return base;
  return Math.max(base, Math.round((base * gold) / reference));
}

export function counts(raw: string): Record<string, number> {
  return json<Record<string, number>>(raw, {});
}
