import { createHash } from "node:crypto";
import { readConfig } from "./config.ts";
import { get, run } from "./db.ts";

export function llmReady(): boolean {
  const config = readConfig();
  return Boolean(config.llm.apiKey && config.llm.model && config.llm.baseUrl);
}

export async function completeJson(system: string, user: string): Promise<unknown | null> {
  const started = Date.now();
  if (!llmReady()) {
    console.log(`[gen] 问模型 ${Date.now() - started}ms 模型=否`);
    return null;
  }
  try {
    const config = readConfig();
    const hash = createHash("sha256").update(`${config.llm.model}\n${system}\n${user}`).digest("hex");
    const cached = get<{ body: string }>("SELECT body FROM llm_cache WHERE hash = ?", hash);
    if (cached) {
      console.log(`[gen] 问模型 ${Date.now() - started}ms 模型=缓存`);
      try {
        return JSON.parse(cached.body) as unknown;
      } catch {
        return null;
      }
    }
    const body = await callModel(system, user, 0.8);
    const parsed = parseJson(body);
    if (!parsed) {
      const repair = await callModel("把下面的文字收成一个 JSON 对象，不要 markdown。", body || user, 0.2);
      const repaired = parseJson(repair);
      if (!repaired) {
        console.log(`[gen] 问模型 ${Date.now() - started}ms 模型=否`);
        return null;
      }
      store(hash, repaired);
      console.log(`[gen] 问模型 ${Date.now() - started}ms 模型=是`);
      return repaired;
    }
    store(hash, parsed);
    console.log(`[gen] 问模型 ${Date.now() - started}ms 模型=是`);
    return parsed;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.log(`[gen] 问模型 ${Date.now() - started}ms 模型=否 ${message.slice(0, 120)}`);
    return null;
  }
}

function store(hash: string, body: unknown): void {
  run("INSERT INTO llm_cache (hash, body) VALUES (?, ?) ON CONFLICT (hash) DO NOTHING", hash, JSON.stringify(body));
}

async function callModel(system: string, user: string, temperature: number): Promise<string> {
  const config = readConfig();
  const response = await fetch(`${config.llm.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${config.llm.apiKey}`,
    },
    body: JSON.stringify({
      model: config.llm.model,
      temperature,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
  });
  if (!response.ok) {
    throw new Error(`模型请求失败 ${response.status}`);
  }
  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return data.choices?.[0]?.message?.content ?? "";
}

export function parseJson(text: string): unknown | null {
  if (!text) return null;
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fenced ? fenced[1] : text;
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end < start) return null;
  try {
    return JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
}

export async function listModels(): Promise<string[]> {
  const config = readConfig();
  const response = await fetch(`${config.llm.baseUrl}/models`, {
    headers: { authorization: `Bearer ${config.llm.apiKey}` },
  });
  if (!response.ok) throw new Error(`读取模型列表失败 ${response.status}`);
  const data = (await response.json()) as { data?: Array<{ id: string }> };
  return (data.data ?? []).map((item) => item.id).filter(Boolean);
}

export async function testModel(): Promise<string> {
  const text = await callModel("只回答一个字：好", "试一下", 0);
  return text.slice(0, 80);
}
