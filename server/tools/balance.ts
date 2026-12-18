import { completeJson } from "../llm.ts";
import { BOSS_STATS, LARGE_KIND, NORMAL_KINDS } from "../moves.ts";

export type AffixEffect = "skill" | "curse" | "steady";

export type Rated = {
  foods: number[];
  weapons: Array<{ power: number; durability: number }>;
  armor: { power: number; durability: number };
  trinket: { durability: number };
  normals: Array<{ hp: number; dmg: number }>;
  large: { hp: number; dmg: number };
  boss: { hp: number; dmg: number };
  affix: AffixEffect;
};

function band(value: unknown, min: number, max: number): number | null {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(number) || number < min || number > max) return null;
  return number;
}

function affixOf(value: unknown): AffixEffect | null {
  if (value === "skill" || value === "curse" || value === "steady") return value;
  return null;
}

export function packFrom(raw: string, seed: number): Rated {
  const fallback = fixedRated(seed);
  if (!raw) return fallback;
  try {
    return readRated(JSON.parse(raw) as unknown, fallback).value;
  } catch {
    return fallback;
  }
}

export function fixedRated(seed: number): Rated {
  const affixes: AffixEffect[] = ["skill", "curse", "steady"];
  return {
    foods: [20, 30],
    weapons: [
      { power: 28, durability: 20 },
      { power: 36, durability: 20 },
    ],
    armor: { power: 4 + (seed % 7), durability: 20 },
    trinket: { durability: 20 },
    normals: NORMAL_KINDS.map((row) => ({ hp: row.hp, dmg: row.dmg })),
    large: { hp: LARGE_KIND.hp, dmg: LARGE_KIND.dmg },
    boss: { hp: BOSS_STATS.hp, dmg: BOSS_STATS.dmg },
    affix: affixes[seed % affixes.length] ?? "curse",
  };
}

function readRated(data: unknown, fallback: Rated): { value: Rated; clean: boolean } {
  const row = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  let clean = true;
  const take = (value: unknown, min: number, max: number, backup: number): number => {
    const got = band(value, min, max);
    if (got == null) clean = false;
    return got ?? backup;
  };
  const foodsRaw = Array.isArray(row.foods) ? row.foods : [];
  const weaponsRaw = Array.isArray(row.weapons) ? row.weapons : [];
  const normalsRaw = Array.isArray(row.normals) ? row.normals : [];
  const armor = row.armor && typeof row.armor === "object" ? (row.armor as Record<string, unknown>) : {};
  const trinket = row.trinket && typeof row.trinket === "object" ? (row.trinket as Record<string, unknown>) : {};
  const large = row.large && typeof row.large === "object" ? (row.large as Record<string, unknown>) : {};
  const boss = row.boss && typeof row.boss === "object" ? (row.boss as Record<string, unknown>) : {};
  const affix = affixOf(row.affix);
  if (!affix) clean = false;
  return {
    clean,
    value: {
      foods: fallback.foods.map((backup, index) => take(foodsRaw[index], 10, 40, backup)),
      weapons: fallback.weapons.map((backup, index) => {
        const item = weaponsRaw[index] && typeof weaponsRaw[index] === "object" ? (weaponsRaw[index] as Record<string, unknown>) : {};
        return {
          power: take(item.power, 24, 40, backup.power),
          durability: take(item.durability, 16, 24, backup.durability),
        };
      }),
      armor: {
        power: take(armor.power, 4, 10, fallback.armor.power),
        durability: take(armor.durability, 16, 24, fallback.armor.durability),
      },
      trinket: { durability: take(trinket.durability, 16, 24, fallback.trinket.durability) },
      normals: fallback.normals.map((backup, index) => {
        const item = normalsRaw[index] && typeof normalsRaw[index] === "object" ? (normalsRaw[index] as Record<string, unknown>) : {};
        return { hp: take(item.hp, 40, 80, backup.hp), dmg: take(item.dmg, 12, 20, backup.dmg) };
      }),
      large: { hp: take(large.hp, 100, 160, fallback.large.hp), dmg: take(large.dmg, 16, 22, fallback.large.dmg) },
      boss: { hp: take(boss.hp, 192, 320, fallback.boss.hp), dmg: take(boss.dmg, 20, 28, fallback.boss.dmg) },
      affix: affix ?? fallback.affix,
    },
  };
}

export async function ratePack(fallback: Rated, pitch: string, tone: string): Promise<Rated> {
  const ask = async (again: boolean): Promise<{ value: Rated; clean: boolean }> => {
    const data = await completeJson(
      "只评数字，不起名字。按主角体力 100、空手伤害 16，把下面的数改到范围内，让普通怪大约 2 到 4 下被打倒、5 到 8 下才能打倒人，头目大约 6 到 10 下、大约 4 下会威胁到人。食物 10 到 40。武器伤害 24 到 40，防具减伤 4 到 10。耐久都是 16 到 24。普通怪体力 40 到 80、伤害 12 到 20。大型怪体力 100 到 160、伤害 16 到 22。头目体力 192 到 320、伤害 20 到 28。affix 只能是 skill、curse、steady。只返回同一个 JSON 形状。",
      `${again ? "上一次有数不在范围内。按范围重给。\n" : ""}世界观：${pitch}\n调子：${tone}\n${JSON.stringify(fallback)}`,
    );
    if (!data) return { value: fallback, clean: false };
    return readRated(data, fallback);
  };
  const first = await ask(false);
  if (first.clean) return first.value;
  const second = await ask(true);
  return second.clean ? second.value : fallback;
}
