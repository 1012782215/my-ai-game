import { SKILLS } from "../skills.ts";
import { completeJson } from "../llm.ts";
import { text } from "../util.ts";
import type { NameContext } from "./name.ts";

export type BondForm = "person" | "pet" | "thing";

export type BondDraft = {
  bond: string;
  aRole: string;
  bRole: string;
  form: BondForm;
  say: string;
  wronged: string;
  cares: boolean;
  mark: string;
};

export async function inventBonds(ctx: NameContext): Promise<BondDraft[]> {
  const data = await completeJson(
    SKILLS.bond,
    [`世界观：${ctx.pitch.trim() || "玩家没写"}`, `调子：${ctx.tone.trim() || "没有"}`, `已经成立的事：${ctx.truths.filter(Boolean).join("；") || "没有"}`].join("\n"),
  );
  return normalizeBonds(data);
}

export function normalizeBonds(data: unknown): BondDraft[] {
  const rows = data && typeof data === "object" && Array.isArray((data as { bonds?: unknown }).bonds)
    ? (data as { bonds: unknown[] }).bonds
    : [];
  return rows.map(readBond).filter((row): row is BondDraft => Boolean(row)).slice(0, 4);
}

function readBond(value: unknown): BondDraft | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const bond = text(row.bond, "").slice(0, 12);
  const aRole = text(row.a, "").slice(0, 24);
  const bRole = text(row.b, "").slice(0, 24);
  if (!bond || !aRole || !bRole) return null;
  const form = readForm(row.form);
  return {
    bond,
    aRole,
    bRole,
    form,
    say: text(row.say, `我这边有一桩${bond}，是{other}。`).slice(0, 40),
    wronged: text(row.wronged, `{other}的事，我记着。`).slice(0, 40),
    cares: row.cares !== false && row.cares !== 0 && row.cares !== "false",
    mark: text(row.mark, "").slice(0, 16),
  };
}

function readForm(value: unknown): BondForm {
  const form = text(value, "");
  if (form === "pet" || form.includes("宠") || form.includes("动物")) return "pet";
  if (form === "thing" || form === "item" || form.includes("东西") || form.includes("物品")) return "thing";
  return "person";
}

