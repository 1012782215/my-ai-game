import { SKILLS } from "../skills.ts";
import { completeJson } from "../llm.ts";
import { text } from "../util.ts";

export type NameKind = "world" | "region" | "person" | "item" | "prop" | "monster" | "skill" | "affix";

export type NameSlot = {
  kind: NameKind;
  hint: string;
};

export type NameContext = {
  pitch: string;
  tone: string;
  truths: string[];
  avoid?: string[];
};

const STOP = new Set("的一是有在了和与或个也就都而把被这那你我他她它不没要会能可很又还让向从对".split(""));

export async function nameBatch(ctx: NameContext, slots: NameSlot[]): Promise<string[]> {
  if (!slots.length) return [];
  const started = Date.now();
  try {
    const used = new Set((ctx.avoid ?? []).map((name) => name.trim()).filter(Boolean));
    let got = await ask(ctx, slots, false);
    if (got.filter(Boolean).length !== slots.length) {
      const again = await ask(ctx, slots, true);
      got = slots.map((_, index) => got[index] || again[index] || "");
    }
    const names = slots.map((slot, index) => {
      const given = got[index];
      if (given && !used.has(given)) {
        used.add(given);
        return given;
      }
      const made = fillName(ctx, slot, index, used);
      used.add(made);
      return made;
    });
    console.log(`[gen] 起名 ${slots[0]?.kind ?? ""}×${slots.length} ${Date.now() - started}ms`);
    return names;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.log(`[gen] 起名 ${slots[0]?.kind ?? ""}×${slots.length} 失败 ${Date.now() - started}ms ${message.slice(0, 120)}`);
    throw error;
  }
}

export async function nameGaps(ctx: NameContext, slots: NameSlot[], prefer: string[]): Promise<string[]> {
  const pending: NameSlot[] = [];
  const indexes: number[] = [];
  slots.forEach((slot, index) => {
    if (!text(prefer[index], "")) {
      pending.push(slot);
      indexes.push(index);
    }
  });
  const named = pending.length
    ? await nameBatch(
        { ...ctx, avoid: [...(ctx.avoid ?? []), ...prefer.map((name) => text(name, "")).filter(Boolean)] },
        pending,
      )
    : [];
  const out = slots.map((_, index) => text(prefer[index], ""));
  indexes.forEach((index, nth) => {
    out[index] = named[nth] || "";
  });
  return out;
}

export function fillName(ctx: NameContext, slot: NameSlot, index: number, used: Set<string>): string {
  const pieces = sourcePieces(ctx);
  for (let hop = 0; hop < pieces.length + 24; hop += 1) {
    const stem = stemAt(pieces, index + hop);
    const plain = shape(slot, stem, "");
    if (plain && !used.has(plain)) return plain;
    const marked = shape(slot, stem, mark(hop + 1));
    if (marked && !used.has(marked)) return marked;
  }
  const last = shape(slot, "未名", mark(index + 1));
  return used.has(last) ? `${last}${index + 1}` : last;
}

function sourcePieces(ctx: NameContext): string[] {
  const raw = [ctx.pitch, ctx.tone, ...ctx.truths].join("");
  const chars = [...raw].filter((ch) => /[\u4e00-\u9fff]/.test(ch) && !STOP.has(ch));
  if (chars.length >= 2) return chars;
  const words = [ctx.pitch, ctx.tone, ...ctx.truths]
    .join(" ")
    .split(/[^\p{L}\p{N}]+/u)
    .map((word) => word.trim())
    .filter((word) => word.length > 1);
  return words.length ? words : ["未名"];
}

function stemAt(pieces: string[], index: number): string {
  const piece = pieces[index % pieces.length] ?? "未名";
  if (piece.length > 1) return piece.slice(0, 4);
  const next = pieces[(index + 1) % pieces.length] ?? "";
  return `${piece}${next}`.slice(0, 4);
}

function shape(slot: NameSlot, stem: string, extra: string): string {
  const body = `${stem}${extra}`.slice(0, 8);
  if (slot.kind === "world") return /[界岛星洲]$/.test(body) ? body : `${body}界`;
  if (slot.kind === "region" && slot.hint === "town") return /[城市]$/.test(body) ? body : `${body}城`;
  if (slot.kind === "region" && slot.hint === "village") return /镇$/.test(body) ? body : `${body}镇`;
  if (slot.kind === "region") return body.replace(/[城镇]$/u, "") || body;
  if (slot.kind === "person") return (body.replace(/[城镇界]$/u, "") || body).slice(0, 3);
  return body.slice(0, 8);
}

function mark(n: number): string {
  const digit = "零一二三四五六七八九";
  if (n <= 0) return "";
  if (n < 10) return digit[n] ?? "";
  if (n === 10) return "十";
  if (n < 20) return `十${digit[n - 10] ?? ""}`;
  const tens = Math.floor(n / 10);
  const ones = n % 10;
  return `${digit[tens] ?? ""}${tens === 1 ? "" : ""}十${ones ? digit[ones] ?? "" : ""}`.replace(/^一十/, "十");
}

async function ask(ctx: NameContext, slots: NameSlot[], retry: boolean): Promise<string[]> {
  const data = await completeJson(SKILLS.name, prompt(ctx, slots, retry));
  const names = data && typeof data === "object" && Array.isArray((data as { names?: unknown }).names)
    ? (data as { names: unknown[] }).names
    : [];
  return slots.map((slot, index) => clean(names[index], slot.kind));
}

function prompt(ctx: NameContext, slots: NameSlot[], retry: boolean): string {
  const lines = slots.map((slot, index) => `${index + 1}. ${label(slot)}`);
  return [
    `世界观：${ctx.pitch.trim() || "玩家没写"}`,
    `调子：${ctx.tone.trim() || "没有"}`,
    `已经成立的事：${ctx.truths.filter(Boolean).join("；") || "没有"}`,
    `不要再用这些名字：${(ctx.avoid ?? []).filter(Boolean).join("、") || "没有"}`,
    `按顺序起 ${slots.length} 个名字：`,
    lines.join("\n"),
    retry ? "上一次数量不够。按上面的位置补全，只返回这些名字。" : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function label(slot: NameSlot): string {
  if (slot.kind === "world") return "这个世界的名字";
  if (slot.kind === "region" && slot.hint === "town") return "城镇的短名";
  if (slot.kind === "region" && slot.hint === "village") return "村庄的短名";
  if (slot.kind === "region") return "野外的短名";
  if (slot.kind === "person") return `人名。${slot.hint}`;
  if (slot.kind === "item") return `物品名。这是${slot.hint}`;
  if (slot.kind === "prop") return `可看的物件名。${slot.hint}`;
  if (slot.kind === "skill") return `招式的名字。${slot.hint}`;
  if (slot.kind === "affix") return `装备词缀的名字。${slot.hint}`;
  return `会挡路的东西的名字。${slot.hint}`;
}

function clean(value: unknown, kind: NameKind): string {
  const name = text(value, "").replace(/\s+/g, "");
  if (!name) return "";
  const max = kind === "person" ? 8 : 12;
  return name.slice(0, max);
}
