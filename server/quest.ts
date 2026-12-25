import { get } from "./db.ts";
import { hasItem } from "./util.ts";

export type QuestRow = {
  id: string;
  giver_id: string;
  template: string;
  target_ref: string;
  target_name: string;
  count_need: number;
  count_have: number;
  status: string;
  reward_gold: number;
  reward_item: string | null;
  phrase: string;
  say: string;
  brief: string;
  allow_betray: number;
  chain_id?: string;
  chain_step?: number;
  chain_kind?: string;
  world_id?: string;
  edge?: string;
  gives_key?: number;
};

export function questSay(quest: QuestRow): string {
  return (quest.say || quest.phrase || quest.target_name).trim();
}

export function questReady(quest: QuestRow, focus: string | null): boolean {
  if (quest.status !== "active") return false;
  if (quest.template === "deliver") {
    const [itemId, receiver] = quest.target_ref.split("|");
    return focus === receiver && Boolean(itemId) && hasItem(itemId);
  }
  return focus === quest.giver_id && quest.count_have >= quest.count_need;
}

export function questCanTurn(quest: QuestRow): boolean {
  if (quest.status !== "active") return false;
  if (quest.template === "deliver") {
    const itemId = quest.target_ref.split("|")[0] ?? "";
    return Boolean(itemId) && hasItem(itemId);
  }
  return quest.count_have >= quest.count_need;
}

export function questStatusLabel(quest: QuestRow): string {
  if (quest.status === "offered") return "未答应";
  if (quest.status === "done") return "已完成";
  if (quest.status === "active" && questCanTurn(quest)) return "可交差";
  if (quest.status === "active") return "进行中";
  return quest.status;
}

export function liveBrief(quest: QuestRow): string {
  const giver = npcName(quest.giver_id);
  const reward = rewardText(quest);
  if (quest.template === "visit") {
    const place = quest.target_name || regionName(quest.target_ref) || "那里";
    const done = quest.count_have >= quest.count_need;
    const progress = done ? `已到，回来找${giver || "托付的人"}。` : "未到。";
    return `到${place}走一趟。${progress}${reward}`;
  }
  if (quest.template === "kill") {
    const place = quest.target_name || regionName(quest.target_ref) || "那里";
    const done = quest.count_have >= quest.count_need;
    const progress = done ? `已打倒，回来找${giver || "托付的人"}。` : "未打倒。";
    return `在${place}打倒挡路的。${progress}${reward}`;
  }
  if (quest.template === "talk") {
    const person = quest.target_name || npcName(quest.target_ref) || "那个人";
    const place = npcPlace(quest.target_ref);
    const done = quest.count_have >= quest.count_need;
    const where = place ? `去${place}找${person}` : `去找${person}`;
    const progress = done ? `话已带到，回来找${giver || "托付的人"}。` : "话还没带到。";
    return `${where}把话带到，再回来。${progress}${reward}`;
  }
  if (quest.template === "deliver") {
    const [itemId, receiverId] = quest.target_ref.split("|");
    const item = itemName(itemId) || quest.target_name || "那件东西";
    const receiver = npcName(receiverId) || "收东西的人";
    const held = itemId && hasItem(itemId) ? "东西在你身上。" : "东西还不在你身上。";
    return `把${item}送到${receiver}手上。${held}${reward}`;
  }
  if (quest.template === "boss") {
    const place = quest.target_name || regionName(quest.target_ref) || "那里";
    const done = quest.count_have >= quest.count_need;
    const progress = done ? `已打倒，回来找${giver || "托付的人"}。` : "未打倒。";
    const lock = quest.chain_kind === "main" && isFinalBossRegion(quest.target_ref) ? "那一间锁着，要先拿到钥匙。" : "";
    return `到${place}打倒最难对付的。${lock}${progress}${reward}`;
  }
  if (quest.template === "cross") {
    const dir = quest.target_name || "边境外";
    const done = quest.count_have >= quest.count_need;
    const progress = done ? "已经走出去了。" : "还没走出去。";
    return `到当前世界的${dir}走出去。${progress}${reward}`;
  }
  const old = (quest.brief || quest.phrase || quest.target_name).trim();
  return old ? `${old}${reward}` : reward.trim();
}

export function spineBrief(worldId: string, quests: QuestRow[]): string {
  const done = get<{ goal_done: string }>("SELECT goal_done FROM worlds WHERE id = ?", worldId)?.goal_done?.trim();
  const main = quests.filter((quest) => quest.chain_kind === "main" && quest.world_id === worldId);
  if (main.some((quest) => quest.template === "boss" && quest.status === "done" && isFinalBossRegion(quest.target_ref))) {
    return done || "大事已了结。";
  }
  const current = main.find((quest) => quest.status === "offered" || quest.status === "active");
  if (current) {
    if (current.status === "offered") {
      const guide = npcName(current.giver_id);
      return guide ? `听${guide}说。${liveBrief(current)}` : liveBrief(current);
    }
    return liveBrief(current);
  }
  const hold = get<{ main_hold: number; guide_quest: string }>("SELECT main_hold, guide_quest FROM worlds WHERE id = ?", worldId);
  if (hold?.main_hold) {
    const lead = quests.find((quest) => quest.id === hold.guide_quest);
    return lead ? liveBrief(lead) : "先把带来的事办了。";
  }
  const legacy = quests.find((quest) => quest.template === "boss" && !quest.chain_id);
  if (legacy?.status === "done") return done || "大事已了结。";
  if (!legacy || legacy.status === "offered") {
    const guide = npcName(legacy?.giver_id || guideId(worldId));
    return guide ? `听${guide}说。` : "听引路人说。";
  }
  return liveBrief(legacy);
}

export function nextHint(quests: QuestRow[]): string {
  const open = quests.filter((quest) => quest.chain_kind !== "main" && quest.template !== "boss" && (quest.status === "offered" || quest.status === "active"));
  const ready = open.find((quest) => questCanTurn(quest));
  const active = open.find((quest) => quest.status === "active");
  const offered = open.find((quest) => quest.status === "offered");
  const pick = ready ?? active ?? offered;
  return pick ? liveBrief(pick) : "";
}

export function draftSay(input: {
  template: string;
  giver: string;
  place: string;
  person: string;
  item: string;
  player: string;
  reward: string;
  edge?: string;
}): string {
  const you = input.player ? `${input.player}，` : "";
  const pay = input.reward ? `事成之后${input.reward}。` : "事成之后我不会亏待你。";
  if (input.template === "visit") return `${you}${input.place}那边我想知道现在怎么样。你去走一趟，回来告诉我。${pay}`;
  if (input.template === "kill") return `${you}${input.place}有挡路的，我过不去。你去打倒，回来找我。${pay}`;
  if (input.template === "talk") return `${you}有句话要带到${input.place ? input.place + "的" : ""}${input.person}那里。带到了再回来。${pay}`;
  if (input.template === "deliver") return `${you}把${input.item}送到${input.person}手上。送到了再回来。${pay}`;
  if (input.template === "boss") return `${you}${input.place}有个最难对付的。你去了结，回来找我。${pay}`;
  if (input.template === "cross") return `${you}有件事要到这片地方的${input.place || "边境外"}去办。你先走出去，再找那边的人。${pay}`;
  return `${you}有件事想拜托你。${pay}`;
}

export function draftReward(gold: number, itemId: string | null): string {
  const item = itemName(itemId);
  if (gold > 0 && item) return `给你${gold}钱，还有${item}`;
  if (gold > 0) return `给你${gold}钱`;
  if (item) return `给你${item}`;
  if (itemId) return "给你一件东西";
  return "";
}

function rewardText(quest: QuestRow): string {
  const pay = draftReward(quest.reward_gold, quest.reward_item);
  if (!pay) {
    if (quest.template === "boss" && quest.chain_kind === "main") return "交差后给你一件东西。";
    return "";
  }
  return `交差后${pay}。`;
}

function isFinalBossRegion(regionId: string): boolean {
  if (!regionId) return false;
  return get<{ boss_role: string }>("SELECT boss_role FROM regions WHERE id = ?", regionId)?.boss_role === "final";
}

function npcName(id: string | null | undefined): string {
  if (!id) return "";
  return get<{ name: string }>("SELECT name FROM npcs WHERE id = ?", id)?.name ?? "";
}

function itemName(id: string | null | undefined): string {
  if (!id) return "";
  return get<{ name: string }>("SELECT name FROM items WHERE id = ?", id)?.name ?? "";
}

function regionName(id: string): string {
  if (!id) return "";
  return get<{ name: string }>("SELECT name FROM regions WHERE id = ?", id)?.name ?? "";
}

function npcPlace(id: string): string {
  if (!id) return "";
  return (
    get<{ name: string }>(
      "SELECT regions.name AS name FROM npcs JOIN regions ON regions.id = npcs.region_id WHERE npcs.id = ?",
      id,
    )?.name ?? ""
  );
}

function guideId(worldId: string): string {
  return get<{ guide_id: string }>("SELECT guide_id FROM worlds WHERE id = ?", worldId)?.guide_id ?? "";
}
