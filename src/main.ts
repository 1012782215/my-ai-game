// 页面只负责画。格子、对话、战斗和存档都由服务器算好再送来。
type Cell = { ch: string; kind: string; note: string };
type Action = { id: string; label: string };
type View = {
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

type Palette = { paper: string; ink: string; muted: string; quest: string; shop: string; foe: string };

const app = document.querySelector("#app");
let view: View | null = null;
let tab = "地图";
let busy = false;
let pending: string | null = null;
let atlasLine = "";
let note = "";
let models: string[] = [];
let watching = 0;
let watchToken = 0;

type Progress = {
  busy: boolean;
  lines: string[];
  current: string;
  atlas: Array<{ x: number; y: number; biome: string }>;
  palette: Palette | null;
  model: { yes: number; no: number; cache: number };
};

const legend = [
  ["*", "你"],
  ["-", "城里的路"],
  ['"', "村里的路"],
  ["~", "野地"],
  ["+", "过不去"],
  ["!", "这里有事可以接"],
  ["?", "可以把事情交上"],
  ["i", "接了还没做完"],
  ["$", "商人"],
  ["p", "没有事情的人"],
  ["%", "能用的东西"],
  ["w", "会挡路的怪物"],
  ["W", "这一带最难对付的"],
  ["<", "世界西边，走出去会到另一处"],
  [">", "世界东边"],
  ["^", "世界北边"],
  ["v", "世界南边"],
  ["·", "还没看见"],
];

window.addEventListener("keydown", (event) => {
  const tag = (event.target as HTMLElement | null)?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
  const dir: Record<string, string> = { w: "n", a: "w", s: "s", d: "e" };
  const next = dir[event.key.toLowerCase()];
  if (!next || view?.screen !== "play") return;
  event.preventDefault();
  void go(next);
});

async function go(dir: string): Promise<void> {
  if (busy) {
    pending = dir;
    return;
  }
  busy = true;
  try {
    if (needsFresh(dir)) watchGeneration();
    view = await post("/api/move", { dir });
    render();
  } catch (error) {
    note = error instanceof Error ? error.message : String(error);
    render();
  } finally {
    stopWatch();
    busy = false;
    const next = pending;
    pending = null;
    if (next) void go(next);
  }
}

async function post(url: string, body: unknown): Promise<View> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const next = (await response.json()) as Partial<View> & { error?: string };
  if (!response.ok || !next.screen || (next.screen !== "title" && next.screen !== "play" && next.screen !== "error")) {
    throw new Error(typeof next.error === "string" && next.error ? next.error : "请求失败，请稍后再试。");
  }
  const viewNext = next as View;
  if (typeof viewNext.note === "string") note = viewNext.note;
  return viewNext;
}

function needsFresh(dir: string): boolean {
  if (!view?.map.length) return false;
  const height = view.map.length;
  const width = view.map[0]?.length ?? 0;
  let px = -1;
  let py = -1;
  view.map.forEach((row, y) => {
    row.forEach((cell, x) => {
      if (cell.ch === "*") {
        px = x;
        py = y;
      }
    });
  });
  const step: Record<string, [number, number]> = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] };
  const delta = step[dir];
  if (!delta || px < 0) return false;
  const nx = px + delta[0];
  const ny = py + delta[1];
  if (ny >= 0 && nx >= 0 && ny < height && nx < width) return false;
  const here = view.atlas.find((cell) => cell.here);
  if (!here) return true;
  const next = view.atlas.find((cell) => cell.x === here.x + delta[0] && cell.y === here.y + delta[1]);
  if (!next) return true;
  return !next.generated;
}

function watchGeneration(): void {
  stopWatch();
  const token = ++watchToken;
  const paint = (): void => {
    if (token !== watchToken) return;
    void fetch("/api/progress")
      .then((response) => response.json())
      .then((data: Progress) => {
        if (token !== watchToken) return;
        paintGeneration(data);
      })
      .catch(() => undefined);
  };
  paint();
  watching = window.setInterval(paint, 500);
}

function stopWatch(): void {
  watchToken += 1;
  if (!watching) return;
  window.clearInterval(watching);
  watching = 0;
}

function paintGeneration(progress: Progress): void {
  if (!app) return;
  const width = Math.max(0, ...progress.atlas.map((cell) => cell.x)) + 1;
  const height = Math.max(0, ...progress.atlas.map((cell) => cell.y)) + 1;
  const grid: string[] = [];
  if (progress.atlas.length) {
    for (let y = 0; y < height; y += 1) {
      let line = "";
      for (let x = 0; x < width; x += 1) {
        const cell = progress.atlas.find((item) => item.x === x && item.y === y);
        const ch = !cell ? " " : cell.biome === "town" ? "0" : cell.biome === "village" ? '"' : "~";
        line += `<span>${esc(ch)}</span>`;
      }
      grid.push(line);
    }
  }
  const lines = progress.lines.length ? progress.lines : ["正在准备…"];
  const model = progress.model ?? { yes: 0, no: 0, cache: 0 };
  const modelLine = `模型：用上 ${model.yes} 次，离线 ${model.no} 次，缓存 ${model.cache} 次`;
  applyPalette(progress.palette);
  app.innerHTML = `<div id="column"><h1>my-ai-game</h1>${grid.length ? `<div id="atlas">${grid.join("<br>")}</div>` : ""}<div id="log">${lines.map((line) => `<div>${esc(line)}</div>`).join("")}<div>${esc(modelLine)}</div></div></div>`;
}

function applyPalette(palette: Partial<Palette> | null | undefined): void {
  const plain: Palette = { paper: "#ffffff", ink: "#000000", muted: "#666666", quest: "#000000", shop: "#000000", foe: "#000000" };
  const root = document.documentElement;
  (["paper", "ink", "muted", "quest", "shop", "foe"] as const).forEach((key) => {
    const value = palette?.[key] ?? "";
    root.style.setProperty(`--${key}`, /^#[0-9a-fA-F]{6}$/.test(value) ? value : plain[key]);
  });
}

async function load(): Promise<void> {
  const response = await fetch("/api/state");
  view = (await response.json()) as View;
  if (typeof view.note === "string") note = view.note;
  render();
}

function render(): void {
  if (!app || !view) return;
  if (view.screen === "error") {
    applyPalette(null);
    app.innerHTML = `<div id="column"><h1>my-ai-game</h1><p>${esc(view.error || "存档打不开")}</p></div>`;
    return;
  }
  if (view.screen === "title") {
    applyPalette(null);
    if (view.note) note = view.note;
    app.innerHTML = `<div id="column">
      <h1>my-ai-game</h1>
      <p>写一段话，说明你要去的地方。</p>
      <textarea id="pitch"></textarea>
      <div><button id="enter" type="button">进入</button></div>
      <p>可以不填模型，不填也能进。填了名字和见闻会更贴这段话。</p>
      ${settingsForm()}
      <p id="hint">${esc(note)}</p>
    </div>`;
    bindSettings();
    document.querySelector("#enter")?.addEventListener("click", () => {
      const pitch = (document.querySelector("#pitch") as HTMLTextAreaElement | null)?.value ?? "";
      watchGeneration();
      void post("/api/start", { pitch })
        .then((next) => {
          view = next;
          if (typeof next.note === "string") note = next.note;
          render();
        })
        .catch((error: unknown) => {
          note = error instanceof Error ? error.message : String(error);
          render();
        })
        .finally(() => stopWatch());
    });
    return;
  }
  const saved = view.saved ? " 已记下" : "";
  if (typeof view.note === "string") note = view.note;
  applyPalette(view.palette);
  app.innerHTML = `<div id="column">
    <h1>my-ai-game</h1>
    <div id="status">体力 ${meter(view.hp, view.maxHp)} ${view.hp}/${view.maxHp}${view.maxMp > 0 ? `　蓝 ${meter(view.mp, view.maxMp)} ${view.mp}/${view.maxMp}` : ""}　钱 ${view.gold}　步 ${view.steps}${saved}<br>${esc(view.world)} · ${esc(view.region)}${view.goal ? `<br>大事：${esc(view.goal)}` : ""}${view.combat ? `<br>${esc(view.combat.name)} 体力 ${meter(view.combat.hp, view.combat.max)} ${view.combat.hp}/${view.combat.max}${view.combat.maxMp > 0 ? `　蓝 ${meter(view.combat.mp, view.combat.maxMp)} ${view.combat.mp}/${view.combat.maxMp}` : ""}` : ""}</div>
    ${note ? `<p id="hint">${esc(note)}</p>` : ""}
    <div id="map">${drawMap(view.map)}</div>
    <div id="log">${view.log.map((line) => `<div>${esc(line)}</div>`).join("") || "<div>……</div>"}</div>
    <div id="tabs">${["地图", "舆图", "行囊", "任务", "图例", "设置"].map((name) => `<button type="button" class="${tab === name ? "on" : ""}" data-tab="${name}">${name}</button>`).join("")}</div>
    <div id="panel">${panel()}</div>
    <div id="actions">${view.actions.map((action) => `<button type="button" data-act="${esc(action.id)}">${esc(action.label)}</button>`).join("")}</div>
    ${view.talk ? `<form id="say"><input id="line" autocomplete="off" placeholder="对${esc(view.talk.name)}说"><button type="submit">说</button></form>${memories(view.talk)}` : ""}
  </div>`;
  const log = document.querySelector("#log");
  if (log) log.scrollTop = log.scrollHeight;
  document.querySelectorAll<HTMLButtonElement>("[data-tab]").forEach((button) => {
    button.addEventListener("click", () => {
      const name = button.dataset.tab ?? "地图";
      tab = tab === "图例" && name === "图例" ? "地图" : name;
      render();
    });
  });
  document.querySelectorAll<HTMLButtonElement>("[data-act]").forEach((button) => {
    button.addEventListener("click", () => {
      void post("/api/act", { action: button.dataset.act }).then((next) => {
        view = next;
        render();
      });
    });
  });
  document.querySelector("#say")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const input = document.querySelector("#line") as HTMLInputElement | null;
    const text = input?.value ?? "";
    void post("/api/talk", { text }).then((next) => {
      view = next;
      render();
    });
  });
  bindPanel();
}

function meter(current: number, max: number): string {
  const width = max > 0 ? Math.max(0, Math.min(100, Math.round((current / max) * 100))) : 0;
  return `<span class="meter"><i style="width:${width}%"></i></span>`;
}

function drawMap(rows: Cell[][]): string {
  return rows
    .map((row) => row.map((cell) => `<span class="${esc(cell.kind)}" title="${esc(cell.note)}">${esc(cell.ch)}</span>`).join(""))
    .join("<br>");
}

function memories(_talk: NonNullable<View["talk"]>): string {
  return "";
}

function panel(): string {
  if (!view) return "";
  if (tab === "舆图") {
    const width = Math.max(0, ...view.atlas.map((cell) => cell.x)) + 1;
    const height = Math.max(0, ...view.atlas.map((cell) => cell.y)) + 1;
    const grid: string[] = [];
    for (let y = 0; y < height; y += 1) {
      let line = "";
      for (let x = 0; x < width; x += 1) {
        const cell = view.atlas.find((item) => item.x === x && item.y === y);
        if (!cell) {
          line += " ";
          continue;
        }
        const cls = cell.here ? "here" : cell.seen ? "" : "unseen";
        line += `<span class="${cls}" data-x="${cell.x}" data-y="${cell.y}">${esc(cell.ch)}</span>`;
      }
      grid.push(line);
    }
    return `<div id="atlas">${grid.join("<br>")}</div><div id="atlas-line">${esc(atlasLine || "点一格，看名字和见闻。")}</div>`;
  }
  if (tab === "行囊") {
    if (!view) return "";
    const page = view;
    const worn = `<div class="row">手上：${esc(page.worn.hand || "空")}　身上：${esc(page.worn.body || "空")}　佩着：${esc(page.worn.wear || "空")}</div>`;
    const rows = page.bag.map((item) => {
      const sell = item.kind === "key" || item.kind === "thing" ? "" : ` <button type="button" data-sell="${esc(item.id)}">卖</button>`;
      const wear = page.canWear && item.slot
        ? item.worn
          ? ` <button type="button" data-unwear="${esc(item.slot)}">卸下</button>`
          : ` <button type="button" data-wear="${esc(item.id)}">换上</button>`
        : "";
      const affix = item.affixName ? `（${item.affixName}）` : "";
      const left = item.durability > 0 ? ` 耐久${item.durability}` : "";
      return `<div class="row">${esc(item.name)}${esc(affix)} × ${item.qty}${left}${item.worn ? "（带着）" : ""}${wear}${sell}</div>`;
    });
    return worn + (rows.join("") || "<div>空的。</div>");
  }
  if (tab === "任务") {
    const goal = view.goal ? `<div class="row">大事：${esc(view.goal)}</div>` : "";
    const rows = view.quests.map((quest) => `<div class="row">${esc(quest.line)}</div>`).join("");
    return goal + (rows || "<div>还没有人拜托你。</div>");
  }
  if (tab === "图例") {
    return legend.map(([ch, name]) => `<div class="row">${esc(ch)}　${esc(name)}</div>`).join("") + "<div class=\"row\">走路用 W A S D。输入文字时，这些键只打字。</div>";
  }
  if (tab === "设置") {
    return `${settingsForm()}
      <div class="row"><textarea id="again" placeholder="另开一局：再写一段话"></textarea></div>
      <button type="button" id="again-go">另开一局</button>
      <button type="button" id="export-save">导出一份给人看</button>
      <div class="row">存档文件：${esc(view.settings.saveFile)}</div>
      <div class="row">删档：先关掉正在跑的服务，删掉上面这个文件，再启动，然后刷新网页。</div>
      <div class="row">导出：先关服务，把上面这个文件复制到别处。上面那个按钮只是给人读的记录，不是存档。</div>
      <div class="row">导入：先关服务，用备份覆盖上面这个文件，再启动并刷新。</div>
      <p id="hint">${esc(note)}</p>`;
  }
  return "<div>W 上，A 左，S 下，D 右。走上一个人就能说话。</div>";
}

function settingsForm(): string {
  if (!view) return "";
  const options = models.map((model) => `<option ${model === view?.settings.model ? "selected" : ""}>${esc(model)}</option>`).join("");
  return `<div class="row">接口地址 <input id="base" value="${esc(view.settings.baseUrl)}"></div>
    <div class="row">密钥 <input id="key" type="password" placeholder="${view.settings.hasKey ? "已保存，留空则不改" : "还没有"}"></div>
    <div class="row">模型 <select id="models"><option value="">手写</option>${options}</select> <input id="model" value="${esc(view.settings.model)}"></div>
    <button type="button" id="save-set">保存</button>
    <button type="button" id="load-models">读取模型</button>
    <button type="button" id="try-model">试一下</button>
    <button type="button" id="clear-key">清除密钥</button>`;
}

function bindSettings(): void {
  document.querySelector("#save-set")?.addEventListener("click", () => void saveSettings(false));
  document.querySelector("#clear-key")?.addEventListener("click", () => void saveSettings(true));
  document.querySelector("#load-models")?.addEventListener("click", async () => {
    const response = await fetch("/api/models");
    const data = (await response.json()) as { models?: string[]; error?: string };
    models = data.models ?? [];
    note = data.error || (models.length ? `读到 ${models.length} 个模型` : "没有模型");
    render();
  });
  document.querySelector("#try-model")?.addEventListener("click", async () => {
    const response = await fetch("/api/llm/test", { method: "POST" });
    const data = (await response.json()) as { ok?: boolean; text?: string; error?: string };
    note = data.ok ? `试过了：${data.text ?? ""}` : data.error || "没连上";
    render();
  });
  document.querySelector("#models")?.addEventListener("change", (event) => {
    const value = (event.target as HTMLSelectElement).value;
    const input = document.querySelector("#model") as HTMLInputElement | null;
    if (input && value) input.value = value;
  });
}

function bindPanel(): void {
  document.querySelectorAll<HTMLElement>("#atlas span").forEach((cell) => {
    const show = () => {
      const x = Number(cell.dataset.x);
      const y = Number(cell.dataset.y);
      const found = view?.atlas.find((item) => item.x === x && item.y === y);
      atlasLine = found ? `${found.name}　${found.here && !found.sighting ? "你正在这里" : found.sighting || "还没去过"}` : "";
      const line = document.querySelector("#atlas-line");
      if (line) line.textContent = atlasLine;
    };
    cell.addEventListener("click", show);
    cell.addEventListener("mouseenter", show);
  });
  document.querySelectorAll<HTMLButtonElement>("[data-wear]").forEach((button) => {
    button.addEventListener("click", () => {
      void post("/api/act", { action: `wear:${button.dataset.wear}` }).then((next) => {
        view = next;
        render();
      });
    });
  });
  document.querySelectorAll<HTMLButtonElement>("[data-unwear]").forEach((button) => {
    button.addEventListener("click", () => {
      void post("/api/act", { action: `unwear:${button.dataset.unwear}` }).then((next) => {
        view = next;
        render();
      });
    });
  });
  document.querySelectorAll<HTMLButtonElement>("[data-sell]").forEach((button) => {
    button.addEventListener("click", () => {
      void post("/api/act", { action: `sell:${button.dataset.sell}` }).then((next) => {
        view = next;
        render();
      });
    });
  });
  bindSettings();
  document.querySelector("#export-save")?.addEventListener("click", () => void downloadSave());
  document.querySelector("#again-go")?.addEventListener("click", () => {
    const pitch = (document.querySelector("#again") as HTMLTextAreaElement | null)?.value ?? "";
    watchGeneration();
    void post("/api/start", { pitch })
      .then((next) => {
        view = next;
        if (typeof next.note === "string") note = next.note;
        render();
      })
      .catch((error: unknown) => {
        note = error instanceof Error ? error.message : String(error);
        render();
      })
      .finally(() => stopWatch());
  });
}

async function downloadSave(): Promise<void> {
  const response = await fetch("/api/export");
  const body = await response.text();
  const file = new Blob([body], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = "verge.json";
  link.click();
  URL.revokeObjectURL(link.href);
}

async function saveSettings(clearKey: boolean): Promise<void> {
  view = await post("/api/settings", {
    baseUrl: (document.querySelector("#base") as HTMLInputElement | null)?.value ?? "",
    apiKey: (document.querySelector("#key") as HTMLInputElement | null)?.value ?? "",
    model: (document.querySelector("#model") as HTMLInputElement | null)?.value ?? "",
    clearKey,
  });
  note = clearKey ? "密钥已清掉" : "已保存";
  render();
}

function esc(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] ?? ch);
}

void load();
