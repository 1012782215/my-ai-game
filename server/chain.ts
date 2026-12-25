import { all, get, run } from "./db.ts";
import { hashSeed, parseGrid } from "./mapgen.ts";
import { draftReward, draftSay, liveBrief, type QuestRow } from "./quest.ts";
import { nameBatch, type NameContext } from "./tools/name.ts";
import { addItem, journal, nid, player } from "./util.ts";

export type Edge = "N" | "S" | "E" | "W";
export type ChainKind = "main" | "side" | "cross";
export type Cell = { x: number; y: number; biome: string };

type Home = { x: number; y: number; biome: string; name: string; id: string; boss_role: string };
type StepDraft = {
  template: string;
  giverX: number;
  giverY: number;
  atX: number;
  atY: number;
  reserved: string;
  targetName: string;
  targetRef: string;
  note: string;
};

const EDGES: Edge[] = ["N", "E", "S", "W"];
const EDGE_WORD: Record<Edge, string> = { N: "北边", S: "南边", E: "东边", W: "西边" };
const FILL = ["visit", "talk", "kill", "deliver"] as const;

export function edgeWord(edge: string): string {
  return EDGE_WORD[edge as Edge] ?? "边境外";
}

export function oppositeEdge(edge: Edge): Edge {
  if (edge === "N") return "S";
  if (edge === "S") return "N";
  if (edge === "E") return "W";
  return "E";
}

export function bossCountFor(cells: number): number {
  return Math.max(3, Math.min(5, Math.round(cells / 40) || 3));
}

export function mainBossCount(bosses: number): number {
  return bosses <= 3 ? 2 : 3;
}

export function mainLength(bosses: number): number {
  return bosses <= 3 ? 12 : 16;
}

export function assignBossRoles(worldId: string, start: Cell): void {
  const homes = all<Home>(
    "SELECT id, x, y, biome, name FROM regions WHERE world_id = ? AND boss_home = 1",
    worldId,
  );
  homes.sort((a, b) => dist(a, start) - dist(b, start) || a.y - b.y || a.x - b.x);
  const mainNeed = mainBossCount(homes.length);
  homes.forEach((home, index) => {
    const role = index >= mainNeed ? "side" : index === mainNeed - 1 ? "final" : "main";
    run("UPDATE regions SET boss_role = ? WHERE id = ?", role, home.id);
  });
}

export async function planChains(
  worldId: string,
  cells: Cell[],
  brief: { name: string; tone: string; truths: string[] },
  pitch: string,
  parentNote: string,
): Promise<void> {
  const start = cells.filter((cell) => cell.biome === "town").sort(byCoord)[0] ?? cells[0];
  if (!start) return;
  assignBossRoles(worldId, start);
  const spots = spreadCells(cells, start);
  const homes = all<Home>(
    "SELECT id, x, y, biome, name, boss_role FROM regions WHERE world_id = ? AND boss_home = 1",
    worldId,
  );
  await nameNeeded(worldId, [start, ...homes], brief, pitch);
  const namedHomes = all<Home>(
    "SELECT id, x, y, biome, name, boss_role FROM regions WHERE world_id = ? AND boss_home = 1",
    worldId,
  );
  homes.splice(0, homes.length, ...namedHomes);
  const mainHomes = homes.filter((home) => home.boss_role === "main" || home.boss_role === "final")
    .sort((a, b) => dist(a, start) - dist(b, start));
  const sideHomes = homes.filter((home) => home.boss_role === "side");
  const length = mainLength(homes.length);
  const people = await reservePeople(worldId, spots, brief, pitch, length + sideHomes.length * 4 + 8);
  const item = get<{ id: string; name: string }>(
    "SELECT id, name FROM items WHERE world_id = ? AND kind = 'trade' LIMIT 1",
    worldId,
  );
  writeChain(worldId, "main", length, "", buildMainSteps(length, start, spots, mainHomes, people, item));
  sideHomes.forEach((home, index) => {
    const sideLen = Math.max(4, length - 1);
    writeChain(worldId, "side", sideLen, "", buildSideSteps(sideLen, start, spots, home, people, index, item));
  });
  const crossNeed = 2 + (hashSeed(`${worldId}:cross`) % 3);
  for (let index = 0; index < crossNeed; index += 1) {
    const edge = EDGES[(hashSeed(`${worldId}:edge:${index}`) + index) % EDGES.length] ?? "N";
    const crossLen = 3 + (hashSeed(`${worldId}:clen:${index}`) % 2);
    writeChain(worldId, "cross", Math.min(crossLen, length - 1), edge, buildCrossSteps(crossLen, start, spots, people, edge, index));
  }
  if (parentNote.split("\n").some((line) => line.startsWith("未了："))) {
    // 旧事仍走原来的零散线索，不并进主线。
  }
  const used = all<{ giver_x: number; giver_y: number; at_x: number; at_y: number }>(
    "SELECT giver_x, giver_y, at_x, at_y FROM chain_steps WHERE world_id = ?",
    worldId,
  );
  await nameNeeded(
    worldId,
    used.flatMap((row) => [
      { x: row.giver_x, y: row.giver_y },
      { x: row.at_x, y: row.at_y },
    ]).filter((cell) => cell.x >= 0 && cell.y >= 0),
    brief,
    pitch,
  );
  refreshStepPlaces(worldId);
  syncReservedPlaces(worldId);
}

export function offerChainQuests(worldId: string, region: { id: string; x: number; y: number }): void {
  bindReserved(worldId, region);
  const hold = get<{ main_hold: number; guide_quest: string }>(
    "SELECT main_hold, guide_quest FROM worlds WHERE id = ?",
    worldId,
  );
  const chains = all<{ id: string; kind: string; length: number; edge: string; dest_world: string; done: number }>(
    "SELECT id, kind, length, edge, dest_world, done FROM chains WHERE world_id = ? AND done = 0",
    worldId,
  );
  const incoming = all<{ id: string; kind: string; length: number; edge: string; dest_world: string; world_id: string }>(
    "SELECT id, kind, length, edge, dest_world, world_id FROM chains WHERE dest_world = ? AND done = 0 AND kind = 'cross'",
    worldId,
  );
  const mainDone = mainStepsDone(worldId);
  const start = get<{ x: number; y: number }>(
    "SELECT x, y FROM regions WHERE world_id = ? AND biome = 'town' ORDER BY y, x LIMIT 1",
    worldId,
  );
  const opening = !hold?.main_hold && mainDone === 0 && start && region.x === start.x && region.y === start.y;
  for (const chain of chains) {
    if (chain.kind === "main" && hold?.main_hold) continue;
    if (chain.kind === "side" && mainDone < 2) continue;
    if (opening && chain.kind !== "main") continue;
    offerNext(chain.id, worldId, region);
  }
  if (!opening) {
    for (const chain of incoming) offerNext(chain.id, worldId, region);
    offerCasual(worldId, region);
  }
}

export function advanceChain(quest: QuestRow): void {
  if (!quest.chain_id) return;
  const chain = get<{ id: string; world_id: string; kind: string; length: number; dest_world: string; done: number }>(
    "SELECT id, world_id, kind, length, dest_world, done FROM chains WHERE id = ?",
    quest.chain_id,
  );
  if (!chain) return;
  if (quest.gives_key) giveFinalKey(chain.world_id);
  if ((quest.chain_step ?? 0) >= chain.length) {
    run("UPDATE chains SET done = 1 WHERE id = ?", chain.id);
    if (chain.kind === "cross") releaseHold(chain.dest_world, quest.id);
    return;
  }
  const who = player();
  if (!who?.world_id) return;
  const region = get<{ id: string; x: number; y: number }>(
    "SELECT id, x, y FROM regions WHERE world_id = ? AND x = ? AND y = ?",
    who.world_id,
    who.rx,
    who.ry,
  );
  if (region) offerNext(chain.id, who.world_id, region);
}

export function bindCrossWorld(fromWorld: string, edge: string, destWorld: string, created: boolean): QuestRow | undefined {
  run("UPDATE chains SET dest_world = ? WHERE world_id = ? AND kind = 'cross' AND edge = ? AND dest_world = ''", destWorld, fromWorld, edge);
  const accepted = all<QuestRow>(
    `SELECT * FROM quests WHERE chain_kind = 'cross' AND edge = ? AND world_id = ? AND status = 'active' ORDER BY rowid`,
    edge,
    fromWorld,
  );
  for (const quest of accepted) {
    if (quest.template === "cross" && quest.count_have < quest.count_need) {
      run("UPDATE quests SET count_have = count_need WHERE id = ?", quest.id);
    }
  }
  if (!created || !accepted.length) return undefined;
  const guide = accepted[0];
  run("UPDATE worlds SET main_hold = 1, guide_quest = ? WHERE id = ?", guide.id, destWorld);
  return guide;
}

export function releaseHold(destWorld: string, questId: string): void {
  if (!destWorld) return;
  const hold = get<{ guide_quest: string; main_hold: number }>(
    "SELECT guide_quest, main_hold FROM worlds WHERE id = ?",
    destWorld,
  );
  if (!hold?.main_hold) return;
  if (hold.guide_quest && hold.guide_quest !== questId) {
    const lead = get<{ chain_id: string }>("SELECT chain_id FROM quests WHERE id = ?", hold.guide_quest);
    const done = get<{ chain_id: string }>("SELECT chain_id FROM quests WHERE id = ?", questId);
    if (!lead?.chain_id || lead.chain_id !== done?.chain_id) return;
  }
  run("UPDATE worlds SET main_hold = 0, guide_quest = '' WHERE id = ?", destWorld);
  const who = player();
  if (!who?.world_id || who.world_id !== destWorld) return;
  const region = get<{ id: string; x: number; y: number }>(
    "SELECT id, x, y FROM regions WHERE world_id = ? AND x = ? AND y = ?",
    destWorld,
    who.rx,
    who.ry,
  );
  if (region) offerChainQuests(destWorld, region);
}

export function reviveRegion(regionId: string): void {
  run(
    "UPDATE monsters SET hp = max_hp, dead_until_step = NULL WHERE region_id = ? AND hp <= 0 AND final_boss = 0",
    regionId,
  );
}

export function reviveQuestTargets(): void {
  const quests = all<QuestRow>("SELECT * FROM quests WHERE status = 'active' AND template IN ('kill', 'boss') AND count_have < count_need");
  for (const quest of quests) {
    if (!quest.target_ref) continue;
    if (quest.template === "boss") {
      run("UPDATE monsters SET hp = max_hp, dead_until_step = NULL WHERE region_id = ? AND boss = 1 AND hp <= 0 AND final_boss = 0", quest.target_ref);
    } else {
      run("UPDATE monsters SET hp = max_hp, dead_until_step = NULL WHERE region_id = ? AND boss = 0 AND hp <= 0", quest.target_ref);
    }
  }
}

export function pulseSave(): void {
  const who = player();
  if (!who) return;
  run("UPDATE player SET saved_step = ? WHERE id = 1", who.steps);
}

export function rimState(worldId: string): { n: boolean; s: boolean; e: boolean; w: boolean; notes: Record<Edge, string> } {
  const notes: Record<Edge, string> = {
    N: "世界北边，走出去会到另一处。",
    S: "世界南边，走出去会到另一处。",
    E: "世界东边，走出去会到另一处。",
    W: "世界西边，走出去会到另一处。",
  };
  const hot = { n: false, s: false, e: false, w: false };
  const quests = all<QuestRow>(
    "SELECT * FROM quests WHERE chain_kind = 'cross' AND status IN ('offered', 'active')",
  );
  for (const quest of quests) {
    const edge = rimEdge(worldId, quest);
    if (!edge) continue;
    hot[edge.toLowerCase() as "n" | "s" | "e" | "w"] = true;
    notes[edge] = `世界${edgeWord(edge)}。这里有事要往那边去。`;
  }
  return { ...hot, notes };
}

function rimEdge(worldId: string, quest: QuestRow): Edge | "" {
  const chain = get<{ world_id: string; dest_world: string; edge: string }>(
    "SELECT world_id, dest_world, edge FROM chains WHERE id = ?",
    quest.chain_id,
  );
  if (!chain?.edge) return "";
  if (chain.world_id === worldId) return chain.edge as Edge;
  if (chain.dest_world === worldId) {
    const seam = get<{ a_world: string; a_edge: string; b_world: string; b_edge: string }>(
      "SELECT a_world, a_edge, b_world, b_edge FROM seams WHERE (a_world = ? AND b_world = ?) OR (a_world = ? AND b_world = ?)",
      chain.world_id,
      worldId,
      worldId,
      chain.world_id,
    );
    if (!seam) return oppositeEdge(chain.edge as Edge);
    return (seam.a_world === worldId ? seam.a_edge : seam.b_edge) as Edge;
  }
  return "";
}

function offerNext(chainId: string, worldId: string, region: { id: string; x: number; y: number }): void {
  const open = get<{ id: string }>(
    "SELECT id FROM quests WHERE chain_id = ? AND status IN ('offered', 'active') LIMIT 1",
    chainId,
  );
  if (open) return;
  const done = get<{ n: number }>("SELECT COUNT(*) AS n FROM quests WHERE chain_id = ? AND status = 'done'", chainId)?.n ?? 0;
  const step = get<StepRow>("SELECT * FROM chain_steps WHERE chain_id = ? AND step = ?", chainId, done + 1);
  if (!step || step.offered) return;
  const chain = get<{ kind: string; edge: string; dest_world: string; world_id: string }>(
    "SELECT kind, edge, dest_world, world_id FROM chains WHERE id = ?",
    chainId,
  );
  if (!chain) return;
  const giver = resolveGiver(step, worldId, region, chain);
  if (!giver) return;
  plantQuest(step, giver, chain, worldId);
}

function resolveGiver(
  step: StepRow,
  worldId: string,
  region: { x: number; y: number },
  chain: { kind: string; dest_world: string; world_id: string },
): { id: string; name: string } | undefined {
  if (step.giver_id) {
    const npc = get<{ id: string; name: string; region_id: string }>("SELECT id, name, region_id FROM npcs WHERE id = ?", step.giver_id);
    if (!npc) return undefined;
    const here = get<{ id: string }>("SELECT id FROM regions WHERE id = ? AND x = ? AND y = ?", npc.region_id, region.x, region.y);
    return here ? { id: npc.id, name: npc.name } : undefined;
  }
  if (chain.kind === "cross" && step.step > 1 && chain.dest_world && chain.dest_world === worldId) {
    return pickNpc(region);
  }
  if (step.giver_x !== region.x || step.giver_y !== region.y) return undefined;
  if (step.step === 1 && chain.kind === "main") {
    const guideId = get<{ guide_id: string }>("SELECT guide_id FROM worlds WHERE id = ?", worldId)?.guide_id ?? "";
    const guide = guideId ? get<{ id: string; name: string }>("SELECT id, name FROM npcs WHERE id = ?", guideId) : undefined;
    if (guide) return guide;
  }
  return pickNpc(region);
}

function pickNpc(region: { x: number; y: number }): { id: string; name: string } | undefined {
  const who = player();
  if (!who?.world_id) return undefined;
  const row = get<{ id: string }>("SELECT id FROM regions WHERE world_id = ? AND x = ? AND y = ?", who.world_id, region.x, region.y);
  if (!row) return undefined;
  return get<{ id: string; name: string }>("SELECT id, name FROM npcs WHERE region_id = ? ORDER BY shop ASC, rowid LIMIT 1", row.id);
}

function plantQuest(
  step: StepRow,
  giver: { id: string; name: string },
  chain: { kind: string; edge: string; dest_world: string; world_id: string },
  worldId: string,
): void {
  const hero = player()?.name || get<{ hero_name: string }>("SELECT hero_name FROM worlds WHERE id = ?", chain.world_id)?.hero_name || "";
  const target = resolveTarget(step, chain, worldId);
  const gold = step.template === "boss" && chain.kind === "main" && step.note.includes("final") ? 0 : 8;
  const reward = gold ? rewardFood(chain.world_id) : null;
  const say = draftSay({
    template: step.template,
    giver: giver.name,
    place: target.name,
    person: step.target_name,
    item: step.template === "deliver" ? step.target_name : "",
    player: hero,
    reward: draftReward(gold, reward),
    edge: chain.edge,
  });
  const id = nid();
  run(
    `INSERT INTO quests (id, giver_id, template, target_ref, target_name, count_need, count_have, status, reward_gold, reward_item, phrase, say, brief, allow_betray, chain_id, chain_step, chain_kind, world_id, edge, gives_key)
     VALUES (?, ?, ?, ?, ?, 1, 0, 'offered', ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)`,
    id,
    giver.id,
    step.template,
    target.ref,
    target.name,
    gold,
    reward,
    step.note.slice(0, 40),
    say,
    "",
    step.chain_id,
    step.step,
    chain.kind,
    chain.world_id,
    chain.edge,
    step.note.includes("key") ? 1 : 0,
  );
  const stored = get<QuestRow>("SELECT * FROM quests WHERE id = ?", id);
  if (stored) run("UPDATE quests SET brief = ? WHERE id = ?", liveBrief(stored), id);
  run("UPDATE chain_steps SET offered = 1, giver_id = ? WHERE id = ?", giver.id, step.id);
  if (giver.name) journal(`${giver.name}有事想拜托你。`, player()?.steps ?? 0);
}

function resolveTarget(step: StepRow, chain: { dest_world: string; world_id: string; edge: string }, worldId: string): { ref: string; name: string } {
  if (step.template === "cross") return { ref: chain.edge, name: edgeWord(chain.edge) };
  if (step.template === "talk") return { ref: step.reserved_npc, name: step.target_name };
  if (step.template === "deliver") {
    const itemId = step.target_ref || get<{ id: string }>("SELECT id FROM items WHERE world_id = ? AND kind = 'trade' LIMIT 1", chain.world_id)?.id || "";
    return { ref: `${itemId}|${step.reserved_npc}`, name: step.target_name };
  }
  const dest = step.note.includes("dest") && chain.dest_world ? chain.dest_world : worldId;
  const region = get<{ id: string; name: string }>(
    "SELECT id, name FROM regions WHERE world_id = ? AND x = ? AND y = ?",
    dest,
    step.at_x,
    step.at_y,
  );
  return { ref: region?.id ?? "", name: region?.name || step.target_name || "那里" };
}

export function bindDestSteps(destWorld: string, landing: { x: number; y: number }): void {
  const cells = all<{ x: number; y: number; id: string; generated: number; name: string }>(
    "SELECT id, x, y, generated, name FROM regions WHERE world_id = ? ORDER BY y, x",
    destWorld,
  );
  if (!cells.length) return;
  const incoming = all<{ id: string }>(
    "SELECT id FROM chains WHERE dest_world = ? AND kind = 'cross' AND done = 0",
    destWorld,
  );
  for (const chain of incoming) {
    const steps = all<StepRow>(
      "SELECT * FROM chain_steps WHERE chain_id = ? AND giver_x < 0 ORDER BY step",
      chain.id,
    );
    steps.forEach((step, index) => {
      const giver = index === 0 ? landing : cells[index % cells.length] ?? landing;
      const at = cells[(index + 1) % cells.length] ?? landing;
      run(
        "UPDATE chain_steps SET giver_x = ?, giver_y = ?, at_x = ?, at_y = ? WHERE id = ?",
        giver.x,
        giver.y,
        at.x,
        at.y,
        step.id,
      );
      if (!step.reserved_npc || !step.target_name) return;
      const exists = get<{ id: string }>(
        "SELECT id FROM threads WHERE reserved_npc = ? AND world_id = ?",
        step.reserved_npc,
        destWorld,
      );
      if (!exists) {
        run(
          `INSERT INTO threads (id, world_id, template, note, reserved_npc, target_ref, target_name, at_x, at_y, used)
           VALUES (?, ?, 'talk', ?, ?, '', ?, ?, ?, 1)`,
          nid(),
          destWorld,
          JSON.stringify({ personName: step.target_name }),
          step.reserved_npc,
          step.target_name,
          at.x,
          at.y,
        );
      }
      placeReserved(destWorld, at.x, at.y, step.reserved_npc, step.target_name);
    });
  }
}

export function settleCrossWalk(fromWorld: string, edge: string): void {
  const quests = all<QuestRow>(
    `SELECT * FROM quests WHERE chain_kind = 'cross' AND template = 'cross' AND edge = ? AND world_id = ? AND status = 'active'`,
    edge,
    fromWorld,
  );
  for (const quest of quests) {
    run("UPDATE quests SET status = 'done', count_have = count_need WHERE id = ?", quest.id);
    advanceChain({ ...quest, status: "done", count_have: quest.count_need });
  }
}

function bindReserved(worldId: string, region: { x: number; y: number }): void {
  bindDestSteps(worldId, region);
  const steps = all<StepRow>(
    "SELECT * FROM chain_steps WHERE reserved_npc != '' AND (at_x = ? AND at_y = ? OR giver_x = ? AND giver_y = ?)",
    region.x,
    region.y,
    region.x,
    region.y,
  );
  for (const step of steps) {
    const chain = get<{ dest_world: string; world_id: string }>("SELECT dest_world, world_id FROM chains WHERE id = ?", step.chain_id);
    if (!chain) continue;
    const host = chain.dest_world === worldId ? chain.dest_world : chain.world_id;
    if (host !== worldId) continue;
    if (!step.reserved_npc || !step.target_name) continue;
    placeReserved(worldId, step.at_x, step.at_y, step.reserved_npc, step.target_name);
  }
}

function placeReserved(worldId: string, x: number, y: number, id: string, name: string): void {
  if (get<{ id: string }>("SELECT id FROM npcs WHERE id = ?", id)) return;
  const region = get<{ id: string; generated: number; tiles: string; biome: string }>(
    "SELECT id, generated, tiles, biome FROM regions WHERE world_id = ? AND x = ? AND y = ?",
    worldId,
    x,
    y,
  );
  if (!region?.generated || !region.tiles || !name) return;
  const tiles = parseGrid(region.tiles);
  const used = new Set(
    [
      ...all<{ x: number; y: number }>("SELECT x, y FROM npcs WHERE region_id = ?", region.id),
      ...all<{ x: number; y: number }>("SELECT x, y FROM props WHERE region_id = ?", region.id),
      ...all<{ x: number; y: number }>("SELECT x, y FROM monsters WHERE region_id = ?", region.id),
    ].map((cell) => `${cell.x},${cell.y}`),
  );
  for (let row = 0; row < tiles.length; row += 1) {
    for (let col = 0; col < (tiles[row]?.length ?? 0); col += 1) {
      if (tiles[row]?.[col] === "+" || used.has(`${col},${row}`)) continue;
      run(
        `INSERT INTO npcs (id, region_id, x, y, name, role, voice, cares, never, public_line, shop, stock, sex, age, look)
         VALUES (?, ?, ?, ?, ?, '', '', '', '', '', 0, '[]', '', '', '')`,
        id,
        region.id,
        col,
        row,
        name,
      );
      return;
    }
  }
}

function offerCasual(worldId: string, region: { x: number; y: number }): void {
  const people = all<{ id: string; name: string }>(
    `SELECT npcs.id AS id, npcs.name AS name FROM npcs
     JOIN regions ON regions.id = npcs.region_id
     WHERE regions.world_id = ? AND regions.x = ? AND regions.y = ?
     ORDER BY npcs.shop ASC, npcs.rowid`,
    worldId,
    region.x,
    region.y,
  );
  if (!people.length) return;
  const busy = get<{ n: number }>(
    "SELECT COUNT(*) AS n FROM quests WHERE status = 'active' AND chain_kind != 'main'",
  )?.n ?? 0;
  if (busy >= 3) return;
  const hero = player()?.name || "";
  const threads = all<{
    id: string;
    template: string;
    note: string;
    reserved_npc: string;
    target_ref: string;
    target_name: string;
    at_x: number;
    at_y: number;
  }>(
    "SELECT id, template, note, reserved_npc, target_ref, target_name, at_x, at_y FROM threads WHERE world_id = ? AND used = 0 AND template != 'boss'",
    worldId,
  );
  let offered = 0;
  let cursor = 0;
  for (const thread of threads) {
    if (offered >= 2) break;
    const note = JSON.parse(thread.note || "{}") as { line?: string; giverX?: number; giverY?: number; itemId?: string; personName?: string };
    if (note.giverX !== region.x || note.giverY !== region.y) continue;
    const giver = people[cursor % people.length];
    cursor += 1;
    if (!giver) continue;
    const targetRef = thread.template === "deliver"
      ? `${note.itemId || thread.target_ref}|${thread.reserved_npc}`
      : thread.template === "talk"
        ? thread.reserved_npc
        : regionIdAt(worldId, thread.at_x, thread.at_y);
    const gold = 8;
    const reward = rewardFood(worldId);
    const place = thread.template === "talk" || thread.template === "deliver" ? regionNameAt(worldId, thread.at_x, thread.at_y) : thread.target_name;
    const say = draftSay({
      template: thread.template,
      giver: giver.name,
      place,
      person: note.personName || thread.target_name,
      item: thread.template === "deliver" ? thread.target_name : "",
      player: hero,
      reward: draftReward(gold, reward),
    });
    const id = nid();
    run(
      `INSERT INTO quests (id, giver_id, template, target_ref, target_name, count_need, count_have, status, reward_gold, reward_item, phrase, say, brief, allow_betray)
       VALUES (?, ?, ?, ?, ?, 1, 0, 'offered', ?, ?, ?, ?, ?, 0)`,
      id,
      giver.id,
      thread.template,
      targetRef,
      thread.target_name,
      gold,
      reward,
      (note.line || thread.target_name).slice(0, 40),
      say,
      "",
    );
    const stored = get<QuestRow>("SELECT * FROM quests WHERE id = ?", id);
    if (stored) run("UPDATE quests SET brief = ? WHERE id = ?", liveBrief(stored), id);
    run("UPDATE threads SET used = 1 WHERE id = ?", thread.id);
    offered += 1;
    if (giver.name) journal(`${giver.name}有事想拜托你。`, player()?.steps ?? 0);
  }
}

function giveFinalKey(worldId: string): void {
  const keyId = get<{ final_key_id: string }>("SELECT final_key_id FROM worlds WHERE id = ?", worldId)?.final_key_id ?? "";
  if (!keyId) return;
  addItem(keyId, 1);
  const name = get<{ name: string }>("SELECT name FROM items WHERE id = ?", keyId)?.name;
  if (name) journal(`你拿到了${name}。`, player()?.steps ?? 0);
}

function mainStepsDone(worldId: string): number {
  return get<{ n: number }>(
    "SELECT COUNT(*) AS n FROM quests WHERE world_id = ? AND chain_kind = 'main' AND status = 'done'",
    worldId,
  )?.n ?? 0;
}

function writeChain(worldId: string, kind: ChainKind, length: number, edge: string, steps: StepDraft[]): void {
  const id = nid();
  run(
    "INSERT INTO chains (id, world_id, kind, length, edge, dest_world, done) VALUES (?, ?, ?, ?, ?, '', 0)",
    id,
    worldId,
    kind,
    steps.length,
    edge,
  );
  steps.forEach((step, index) => {
    run(
      `INSERT INTO chain_steps (id, chain_id, world_id, step, template, giver_id, giver_x, giver_y, at_x, at_y, reserved_npc, target_name, target_ref, note, offered)
       VALUES (?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
      nid(),
      id,
      worldId,
      index + 1,
      step.template,
      step.giverX,
      step.giverY,
      step.atX,
      step.atY,
      step.reserved,
      step.targetName,
      step.targetRef,
      step.note,
    );
  });
}

function buildMainSteps(
  length: number,
  start: Cell,
  spots: Cell[],
  homes: Home[],
  people: Person[],
  item: { id: string; name: string } | undefined,
): StepDraft[] {
  const steps: StepDraft[] = [];
  const mid = homes.filter((home) => home.boss_role !== "final");
  const last = homes.find((home) => home.boss_role === "final") ?? homes[homes.length - 1];
  const bossAt = bossSlots(length, mid.length);
  let personAt = 0;
  let spotAt = 0;
  for (let index = 1; index <= length; index += 1) {
    const giver = index === 1 ? start : spots[(index - 2) % spots.length] ?? start;
    if (index === length) {
      steps.push(bossStep(giver, last, "final"));
      continue;
    }
    if (index === length - 1) {
      steps.push(fillStep("visit", giver, last ?? start, people[personAt++], item, "key"));
      continue;
    }
    const midIndex = bossAt.indexOf(index);
    if (midIndex >= 0 && mid[midIndex]) {
      steps.push(bossStep(giver, mid[midIndex], "mid"));
      continue;
    }
    const kind = FILL[spotAt % FILL.length] ?? "visit";
    spotAt += 1;
    const at = spots[spotAt % spots.length] ?? start;
    steps.push(fillStep(kind, giver, at, people[personAt++], item, ""));
  }
  return steps;
}

function buildSideSteps(
  length: number,
  start: Cell,
  spots: Cell[],
  home: Home,
  people: Person[],
  salt: number,
  item: { id: string; name: string } | undefined,
): StepDraft[] {
  const steps: StepDraft[] = [];
  for (let index = 1; index <= length; index += 1) {
    const giver = spots[(index + salt) % spots.length] ?? start;
    if (index === length) {
      steps.push(bossStep(giver, home, "side"));
      continue;
    }
    const kind = FILL[(index + salt) % FILL.length] ?? "visit";
    const at = spots[(index + salt + 1) % spots.length] ?? home;
    steps.push(fillStep(kind, giver, at, people[(index + salt) % Math.max(1, people.length)], item, "side"));
  }
  return steps;
}

function buildCrossSteps(
  length: number,
  start: Cell,
  spots: Cell[],
  people: Person[],
  edge: string,
  salt: number,
): StepDraft[] {
  const steps: StepDraft[] = [];
  const giver = spots[salt % spots.length] ?? start;
  steps.push({
    template: "cross",
    giverX: giver.x,
    giverY: giver.y,
    atX: giver.x,
    atY: giver.y,
    reserved: "",
    targetName: edgeWord(edge),
    targetRef: "",
    note: `cross:${edge}`,
  });
  for (let index = 2; index <= length; index += 1) {
    const kind = index === length ? "talk" : FILL[index % FILL.length] ?? "visit";
    const person = people[(index + salt) % Math.max(1, people.length)];
    steps.push({
      template: kind === "deliver" ? "talk" : kind,
      giverX: -1,
      giverY: -1,
      atX: 0,
      atY: 0,
      reserved: person?.id ?? "",
      targetName: person?.name ?? "",
      targetRef: "",
      note: "dest",
    });
  }
  return steps;
}

function bossSlots(length: number, midCount: number): number[] {
  if (midCount <= 0) return [];
  if (midCount === 1) return [Math.max(4, Math.floor(length / 2))];
  return [Math.max(4, Math.floor(length / 3)), Math.max(7, Math.floor((length * 2) / 3))];
}

function bossStep(giver: Cell, home: Home | undefined, tag: string): StepDraft {
  return {
    template: "boss",
    giverX: giver.x,
    giverY: giver.y,
    atX: home?.x ?? giver.x,
    atY: home?.y ?? giver.y,
    reserved: "",
    targetName: home ? regionName(home) : "那里",
    targetRef: "",
    note: tag,
  };
}

function fillStep(
  kind: string,
  giver: Cell,
  at: Cell,
  person: Person | undefined,
  item: { id: string; name: string } | undefined,
  tag: string,
): StepDraft {
  if ((kind === "talk" || kind === "deliver") && !person) kind = "visit";
  if (kind === "deliver" && !item) kind = "visit";
  return {
    template: kind,
    giverX: giver.x,
    giverY: giver.y,
    atX: at.x,
    atY: at.y,
    reserved: kind === "talk" || kind === "deliver" ? person?.id ?? "" : "",
    targetName: kind === "talk" ? person?.name ?? "" : kind === "deliver" ? item?.name ?? "" : regionName(at),
    targetRef: kind === "deliver" ? item?.id ?? "" : "",
    note: tag,
  };
}

function regionName(cell: { x: number; y: number; name?: string }): string {
  if (cell.name) return cell.name;
  return "那里";
}

function refreshStepPlaces(worldId: string): void {
  const steps = all<StepRow>("SELECT * FROM chain_steps WHERE world_id = ?", worldId);
  for (const step of steps) {
    if (step.template !== "visit" && step.template !== "kill" && step.template !== "boss") continue;
    const name = regionNameAt(worldId, step.at_x, step.at_y);
    if (name && name !== "那里") run("UPDATE chain_steps SET target_name = ? WHERE id = ?", name, step.id);
  }
}

function syncReservedPlaces(worldId: string): void {
  const steps = all<StepRow>(
    "SELECT * FROM chain_steps WHERE world_id = ? AND reserved_npc != '' ORDER BY step",
    worldId,
  );
  const placed = new Set<string>();
  for (const step of steps) {
    if (step.giver_x < 0) {
      run("DELETE FROM threads WHERE world_id = ? AND reserved_npc = ?", worldId, step.reserved_npc);
      continue;
    }
    if (placed.has(step.reserved_npc)) continue;
    placed.add(step.reserved_npc);
    run(
      "UPDATE threads SET at_x = ?, at_y = ? WHERE world_id = ? AND reserved_npc = ?",
      step.at_x,
      step.at_y,
      worldId,
      step.reserved_npc,
    );
  }
}

async function nameNeeded(
  worldId: string,
  cells: Array<{ x: number; y: number; biome?: string }>,
  brief: { name: string; tone: string; truths: string[] },
  pitch: string,
): Promise<void> {
  const pending: Array<{ x: number; y: number; biome: string }> = [];
  const seen = new Set<string>();
  for (const cell of cells) {
    const key = `${cell.x},${cell.y}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const row = get<{ name: string; biome: string }>("SELECT name, biome FROM regions WHERE world_id = ? AND x = ? AND y = ?", worldId, cell.x, cell.y);
    if (!row?.name) pending.push({ x: cell.x, y: cell.y, biome: row?.biome || cell.biome || "wild" });
  }
  if (!pending.length) return;
  const names = await nameBatch(ctx(pitch, brief), pending.map((cell) => ({ kind: "region" as const, hint: cell.biome })));
  pending.forEach((cell, index) => {
    run("UPDATE regions SET name = ? WHERE world_id = ? AND x = ? AND y = ?", (names[index] || "").slice(0, 12), worldId, cell.x, cell.y);
  });
}

type Person = { id: string; name: string };

async function reservePeople(
  worldId: string,
  spots: Cell[],
  brief: { name: string; tone: string; truths: string[] },
  pitch: string,
  count: number,
): Promise<Person[]> {
  const names = await nameBatch(
    ctx(pitch, brief),
    Array.from({ length: count }, (_, index) => ({ kind: "person" as const, hint: `路上要找的人${index + 1}` })),
  );
  return names.map((name, index) => {
    const id = nid();
    const at = spots[index % Math.max(1, spots.length)] ?? spots[0];
    const clean = (name || "").slice(0, 16);
    if (at && clean) {
      run(
        `INSERT INTO threads (id, world_id, template, note, reserved_npc, target_ref, target_name, at_x, at_y, used)
         VALUES (?, ?, 'talk', ?, ?, '', ?, ?, ?, 1)`,
        nid(),
        worldId,
        JSON.stringify({ personName: clean }),
        id,
        clean,
        at.x,
        at.y,
      );
    }
    return { id, name: clean };
  }).filter((row) => row.name);
}

function spreadCells(cells: Cell[], start: Cell): Cell[] {
  const towns = cells.filter((cell) => cell.biome === "town").sort(byCoord);
  const villages = cells.filter((cell) => cell.biome === "village").sort(byCoord);
  const wilds = cells.filter((cell) => cell.biome === "wild").sort(byCoord);
  const mixed = [...towns, ...villages, ...wilds];
  return mixed.length ? mixed : [start];
}

function rewardFood(worldId: string): string | null {
  return get<{ id: string }>("SELECT id FROM items WHERE world_id = ? AND kind = 'food' LIMIT 1", worldId)?.id ?? null;
}

function regionIdAt(worldId: string, x: number, y: number): string {
  return get<{ id: string }>("SELECT id FROM regions WHERE world_id = ? AND x = ? AND y = ?", worldId, x, y)?.id ?? "";
}

function regionNameAt(worldId: string, x: number, y: number): string {
  return get<{ name: string }>("SELECT name FROM regions WHERE world_id = ? AND x = ? AND y = ?", worldId, x, y)?.name || "那里";
}

function ctx(pitch: string, brief: { tone: string; truths: string[] }): NameContext {
  return { pitch, tone: brief.tone, truths: brief.truths };
}

function dist(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

function byCoord(a: Cell, b: Cell): number {
  return a.y - b.y || a.x - b.x;
}

type StepRow = {
  id: string;
  chain_id: string;
  world_id: string;
  step: number;
  template: string;
  giver_id: string;
  giver_x: number;
  giver_y: number;
  at_x: number;
  at_y: number;
  reserved_npc: string;
  target_name: string;
  target_ref: string;
  note: string;
  offered: number;
};

