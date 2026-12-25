import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

let db: DatabaseSync | null = null;
let dbError = "";

export function databaseError(): string {
  return dbError;
}

export function databaseFile(): string {
  return process.env.GAME_DB || path.join(process.cwd(), "data", "game.sqlite");
}

export function closeDatabase(): void {
  db?.close();
  db = null;
}

export function initDatabase(): boolean {
  try {
    const file = databaseFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    db = new DatabaseSync(file);
    db.exec("PRAGMA foreign_keys = ON");
    const sql = fs.readFileSync(path.join(process.cwd(), "server", "schema.sql"), "utf8");
    db.exec(sql);
    ensureColumn("npcs", "relations", "ALTER TABLE npcs ADD COLUMN relations text NOT NULL DEFAULT '[]'");
    ensureColumn("npcs", "sex", "ALTER TABLE npcs ADD COLUMN sex text NOT NULL DEFAULT ''");
    ensureColumn("npcs", "age", "ALTER TABLE npcs ADD COLUMN age text NOT NULL DEFAULT ''");
    ensureColumn("npcs", "look", "ALTER TABLE npcs ADD COLUMN look text NOT NULL DEFAULT ''");
    ensureColumn("npcs", "stock_hold", "ALTER TABLE npcs ADD COLUMN stock_hold integer NOT NULL DEFAULT 0");
    ensureColumn("items", "note", "ALTER TABLE items ADD COLUMN note text NOT NULL DEFAULT ''");
    ensureColumn("items", "relations", "ALTER TABLE items ADD COLUMN relations text NOT NULL DEFAULT '[]'");
    ensureColumn("props", "item_id", "ALTER TABLE props ADD COLUMN item_id text");
    ensureColumn("regions", "boss_home", "ALTER TABLE regions ADD COLUMN boss_home integer NOT NULL DEFAULT 0");
    ensureColumn("monsters", "boss", "ALTER TABLE monsters ADD COLUMN boss integer NOT NULL DEFAULT 0");
    ensureColumn("props", "heals", "ALTER TABLE props ADD COLUMN heals integer NOT NULL DEFAULT 0");
    ensureColumn("items", "heal", "ALTER TABLE items ADD COLUMN heal integer NOT NULL DEFAULT 0");
    ensureColumn("items", "power", "ALTER TABLE items ADD COLUMN power integer NOT NULL DEFAULT 0");
    ensureColumn("items", "trait", "ALTER TABLE items ADD COLUMN trait text NOT NULL DEFAULT ''");
    ensureColumn("items", "durability", "ALTER TABLE items ADD COLUMN durability integer NOT NULL DEFAULT 0");
    ensureColumn("items", "affix", "ALTER TABLE items ADD COLUMN affix text NOT NULL DEFAULT ''");
    ensureColumn("items", "affix_name", "ALTER TABLE items ADD COLUMN affix_name text NOT NULL DEFAULT ''");
    ensureColumn("items", "affix_skill_name", "ALTER TABLE items ADD COLUMN affix_skill_name text NOT NULL DEFAULT ''");
    ensureColumn("items", "affix_skill_effect", "ALTER TABLE items ADD COLUMN affix_skill_effect text NOT NULL DEFAULT ''");
    ensureColumn("items", "affix_skill_cost", "ALTER TABLE items ADD COLUMN affix_skill_cost integer NOT NULL DEFAULT 0");
    ensureColumn("items", "price", "ALTER TABLE items ADD COLUMN price integer NOT NULL DEFAULT 0");
    ensureColumn("worlds", "balance_json", "ALTER TABLE worlds ADD COLUMN balance_json text NOT NULL DEFAULT ''");
    ensureColumn("worlds", "palette_json", "ALTER TABLE worlds ADD COLUMN palette_json text NOT NULL DEFAULT ''");
    ensureColumn("worlds", "goal_done", "ALTER TABLE worlds ADD COLUMN goal_done text NOT NULL DEFAULT ''");
    ensureColumn("worlds", "scaled", "ALTER TABLE worlds ADD COLUMN scaled integer NOT NULL DEFAULT 0");
    ensureColumn("worlds", "skill_a_name", "ALTER TABLE worlds ADD COLUMN skill_a_name text NOT NULL DEFAULT ''");
    ensureColumn("worlds", "skill_a_effect", "ALTER TABLE worlds ADD COLUMN skill_a_effect text NOT NULL DEFAULT ''");
    ensureColumn("worlds", "skill_a_cost", "ALTER TABLE worlds ADD COLUMN skill_a_cost integer NOT NULL DEFAULT 0");
    ensureColumn("worlds", "skill_b_name", "ALTER TABLE worlds ADD COLUMN skill_b_name text NOT NULL DEFAULT ''");
    ensureColumn("worlds", "skill_b_effect", "ALTER TABLE worlds ADD COLUMN skill_b_effect text NOT NULL DEFAULT ''");
    ensureColumn("worlds", "skill_b_cost", "ALTER TABLE worlds ADD COLUMN skill_b_cost integer NOT NULL DEFAULT 0");
    ensureColumn("worlds", "charge_name", "ALTER TABLE worlds ADD COLUMN charge_name text NOT NULL DEFAULT ''");
    ensureColumn("player", "mp", "ALTER TABLE player ADD COLUMN mp integer NOT NULL DEFAULT 0");
    ensureColumn("player", "max_mp", "ALTER TABLE player ADD COLUMN max_mp integer NOT NULL DEFAULT 0");
    ensureColumn("player", "skill_a_name", "ALTER TABLE player ADD COLUMN skill_a_name text NOT NULL DEFAULT ''");
    ensureColumn("player", "skill_a_effect", "ALTER TABLE player ADD COLUMN skill_a_effect text NOT NULL DEFAULT ''");
    ensureColumn("player", "skill_a_cost", "ALTER TABLE player ADD COLUMN skill_a_cost integer NOT NULL DEFAULT 0");
    ensureColumn("player", "skill_b_name", "ALTER TABLE player ADD COLUMN skill_b_name text NOT NULL DEFAULT ''");
    ensureColumn("player", "skill_b_effect", "ALTER TABLE player ADD COLUMN skill_b_effect text NOT NULL DEFAULT ''");
    ensureColumn("player", "skill_b_cost", "ALTER TABLE player ADD COLUMN skill_b_cost integer NOT NULL DEFAULT 0");
    ensureColumn("player", "charge_name", "ALTER TABLE player ADD COLUMN charge_name text NOT NULL DEFAULT ''");
    ensureColumn("player", "worn_weapon", "ALTER TABLE player ADD COLUMN worn_weapon text NOT NULL DEFAULT ''");
    ensureColumn("player", "worn_armor", "ALTER TABLE player ADD COLUMN worn_armor text NOT NULL DEFAULT ''");
    ensureColumn("player", "worn_trinket", "ALTER TABLE player ADD COLUMN worn_trinket text NOT NULL DEFAULT ''");
    ensureColumn("player", "last_fight", "ALTER TABLE player ADD COLUMN last_fight text NOT NULL DEFAULT ''");
    ensureColumn("player", "name", "ALTER TABLE player ADD COLUMN name text NOT NULL DEFAULT ''");
    ensureColumn("player", "hints", "ALTER TABLE player ADD COLUMN hints text NOT NULL DEFAULT '[]'");
    ensureColumn("player", "hints_on", "ALTER TABLE player ADD COLUMN hints_on integer NOT NULL DEFAULT 1");
    ensureColumn("player", "opened", "ALTER TABLE player ADD COLUMN opened integer NOT NULL DEFAULT 0");
    ensureColumn("quests", "say", "ALTER TABLE quests ADD COLUMN say text NOT NULL DEFAULT ''");
    ensureColumn("quests", "brief", "ALTER TABLE quests ADD COLUMN brief text NOT NULL DEFAULT ''");
    ensureColumn("worlds", "guide_id", "ALTER TABLE worlds ADD COLUMN guide_id text NOT NULL DEFAULT ''");
    ensureColumn("worlds", "hero_name", "ALTER TABLE worlds ADD COLUMN hero_name text NOT NULL DEFAULT ''");
    ensureColumn("worlds", "final_key_id", "ALTER TABLE worlds ADD COLUMN final_key_id text NOT NULL DEFAULT ''");
    ensureColumn("worlds", "main_hold", "ALTER TABLE worlds ADD COLUMN main_hold integer NOT NULL DEFAULT 0");
    ensureColumn("worlds", "guide_quest", "ALTER TABLE worlds ADD COLUMN guide_quest text NOT NULL DEFAULT ''");
    ensureColumn("regions", "boss_role", "ALTER TABLE regions ADD COLUMN boss_role text NOT NULL DEFAULT ''");
    ensureColumn("monsters", "final_boss", "ALTER TABLE monsters ADD COLUMN final_boss integer NOT NULL DEFAULT 0");
    ensureColumn("quests", "chain_id", "ALTER TABLE quests ADD COLUMN chain_id text NOT NULL DEFAULT ''");
    ensureColumn("quests", "chain_step", "ALTER TABLE quests ADD COLUMN chain_step integer NOT NULL DEFAULT 0");
    ensureColumn("quests", "chain_kind", "ALTER TABLE quests ADD COLUMN chain_kind text NOT NULL DEFAULT ''");
    ensureColumn("quests", "world_id", "ALTER TABLE quests ADD COLUMN world_id text NOT NULL DEFAULT ''");
    ensureColumn("quests", "edge", "ALTER TABLE quests ADD COLUMN edge text NOT NULL DEFAULT ''");
    ensureColumn("quests", "gives_key", "ALTER TABLE quests ADD COLUMN gives_key integer NOT NULL DEFAULT 0");
    ensureColumn("player", "saved_step", "ALTER TABLE player ADD COLUMN saved_step integer NOT NULL DEFAULT 0");
    ensureColumn("monsters", "mp", "ALTER TABLE monsters ADD COLUMN mp integer NOT NULL DEFAULT 0");
    ensureColumn("monsters", "max_mp", "ALTER TABLE monsters ADD COLUMN max_mp integer NOT NULL DEFAULT 0");
    ensureColumn("monsters", "skill_a_name", "ALTER TABLE monsters ADD COLUMN skill_a_name text NOT NULL DEFAULT ''");
    ensureColumn("monsters", "skill_a_effect", "ALTER TABLE monsters ADD COLUMN skill_a_effect text NOT NULL DEFAULT ''");
    ensureColumn("monsters", "skill_a_cost", "ALTER TABLE monsters ADD COLUMN skill_a_cost integer NOT NULL DEFAULT 0");
    ensureColumn("monsters", "skill_b_name", "ALTER TABLE monsters ADD COLUMN skill_b_name text NOT NULL DEFAULT ''");
    ensureColumn("monsters", "skill_b_effect", "ALTER TABLE monsters ADD COLUMN skill_b_effect text NOT NULL DEFAULT ''");
    ensureColumn("monsters", "skill_b_cost", "ALTER TABLE monsters ADD COLUMN skill_b_cost integer NOT NULL DEFAULT 0");
    ensureColumn("monsters", "charge_name", "ALTER TABLE monsters ADD COLUMN charge_name text NOT NULL DEFAULT ''");
    ensureColumn("monsters", "temperament", "ALTER TABLE monsters ADD COLUMN temperament text NOT NULL DEFAULT ''");
    ensureColumn("monsters", "kind_id", "ALTER TABLE monsters ADD COLUMN kind_id text NOT NULL DEFAULT ''");
    dbError = "";
    return true;
  } catch (error) {
    dbError = error instanceof Error ? error.message : String(error);
    db = null;
    return false;
  }
}

function ensureColumn(table: string, column: string, ddl: string): void {
  const rows = db?.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }> | undefined;
  if (rows?.some((row) => row.name === column)) return;
  db?.exec(ddl);
}

function handle(): DatabaseSync {
  if (!db) throw new Error(dbError || "存档文件打不开");
  return db;
}

export function all<T>(sql: string, ...params: unknown[]): T[] {
  return handle().prepare(sql).all(...(params as never[])) as T[];
}

export function get<T>(sql: string, ...params: unknown[]): T | undefined {
  return handle().prepare(sql).get(...(params as never[])) as T | undefined;
}

export function run(sql: string, ...params: unknown[]): void {
  handle().prepare(sql).run(...(params as never[]));
}
