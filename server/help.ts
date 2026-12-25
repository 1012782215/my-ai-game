import { completeJsonSoft, llmReady } from "./llm.ts";
import { all, get } from "./db.ts";
import { player } from "./util.ts";
import { glyphLegendText } from "./hints.ts";
import { liveBrief, questSay, spineBrief, type QuestRow } from "./quest.ts";

export async function answerHelp(question: string): Promise<string> {
  const who = player();
  const q = question.trim();
  if (!q) return "想问哪一件？";
  if (/符号|字符|这个.*(是什么|什么意思)|图例/.test(q)) {
    return `地图是一字一地。对照如下：\n${glyphLegendText()}`;
  }
  if (!llmReady()) return offlineHelp(q);
  const known = knownFacts();
  const data = await completeJsonSoft(
    "只根据下面已经知道的事回答玩家怎么玩、或本局已经知道的内容。不知道就说还不知道。不要编新的地名、人名、物品名，不要透露还没去过、还没看见的地方。地图符号按给出的对照解释。只返回 JSON：{\"say\":\"\"}。",
    `问题：${q}\n称呼：${who?.name || "你"}\n已知：\n${known}\n符号对照：\n${glyphLegendText()}`,
  );
  const say = data && typeof data === "object" ? String((data as { say?: unknown }).say ?? "").trim() : "";
  return say.slice(0, 200) || offlineHelp(q);
}

function offlineHelp(q: string): string {
  if (/走路|怎么走| wasd/i.test(q)) return "走路用 W A S D。走上一个人就能说话。";
  if (/任务/.test(q)) return "任务页先写要你做什么和进度，底下是对方原话。答应和交差在对话里点。";
  if (/打架|战斗|招式/.test(q)) return "打架时先选这一下做什么。把鼠标放在按钮上能看到说明。";
  if (/主线|大事/.test(q)) return "每个世界有一条主线，一步一步往外走，最后才打倒这片地方最难对付的。可以不接。";
  return "没接上模型，只能答走路、任务、打架和符号。符号全表在帮助和图例里。";
}

function knownFacts(): string {
  const who = player();
  if (!who?.world_id) return "还没进世界。";
  const world = get<{ name: string; tone: string }>("SELECT name, tone FROM worlds WHERE id = ?", who.world_id);
  const here = get<{ name: string }>(
    "SELECT name FROM regions WHERE world_id = ? AND x = ? AND y = ?",
    who.world_id,
    who.rx,
    who.ry,
  );
  const seen = all<{ name: string; sighting: string }>(
    "SELECT name, sighting FROM regions WHERE world_id = ? AND (sighting != '' OR generated = 1) AND name != ''",
    who.world_id,
  );
  const people = all<{ name: string; role: string }>(
    `SELECT npcs.name AS name, npcs.role AS role FROM npcs
     JOIN regions ON regions.id = npcs.region_id
     WHERE regions.world_id = ? AND regions.generated = 1`,
    who.world_id,
  );
  const quests = all<QuestRow>("SELECT * FROM quests");
  const bag = all<{ name: string }>(
    "SELECT items.name AS name FROM inventory JOIN items ON items.id = inventory.item_id",
  );
  return [
    `世界：${world?.name || ""}`,
    `调子：${world?.tone || ""}`,
    `所在：${here?.name || ""}`,
    `去过：${seen.map((row) => (row.sighting ? `${row.name}（${row.sighting}）` : row.name)).join("；") || "还少"}`,
    `见过的人：${people.map((row) => (row.role ? `${row.name}（${row.role}）` : row.name)).join("、") || "还没有"}`,
    `主线：${spineBrief(who.world_id, quests)}`,
    `事情：${quests.map((quest) => `${liveBrief(quest)} 原话：${questSay(quest)}`).join(" / ") || "还没有"}`,
    `行囊：${bag.map((row) => row.name).join("、") || "空"}`,
  ].join("\n");
}
