import { createHash } from "node:crypto";
import { readConfig } from "./config.ts";
import { get, run } from "./db.ts";
import { clearSoftFail, noteModelUse, noteSoftFail, shouldSkipModel } from "./progress.ts";

const HARD_STATUS = new Set([401, 402, 403, 429]);
const LLM_TIMEOUT_MS = 45_000;

export class LlmHardError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LlmHardError";
  }
}

export function isLlmHardError(error: unknown): error is LlmHardError {
  return error instanceof LlmHardError;
}

export function llmReady(): boolean {
  const config = readConfig();
  return Boolean(config.llm.apiKey && config.llm.model && config.llm.baseUrl);
}

export async function completeJson(system: string, user: string): Promise<unknown | null> {
  const started = Date.now();
  if (!llmReady()) {
    noteModelUse("no");
    console.log(`[gen] 问模型 ${Date.now() - started}ms 模型=否`);
    return null;
  }
  if (shouldSkipModel()) {
    noteModelUse("no");
    console.log(`[gen] 问模型 ${Date.now() - started}ms 模型=否 连续软失败跳过`);
    return null;
  }
  try {
    const config = readConfig();
    const hash = createHash("sha256").update(`${config.llm.model}\n${system}\n${user}`).digest("hex");
    const cached = get<{ body: string }>("SELECT body FROM llm_cache WHERE hash = ?", hash);
    if (cached) {
      try {
        const body = JSON.parse(cached.body) as unknown;
        clearSoftFail();
        noteModelUse("cache");
        console.log(`[gen] 问模型 ${Date.now() - started}ms 模型=缓存`);
        return body;
      } catch {
        noteSoftFail();
        noteModelUse("no");
        console.log(`[gen] 问模型 ${Date.now() - started}ms 模型=否`);
        return null;
      }
    }
    const body = await callModel(system, user, 0.8);
    const parsed = parseJson(body);
    if (!parsed) {
      const repair = await callModel("把下面的文字收成一个 JSON 对象，不要 markdown。", body || user, 0.2);
      const repaired = parseJson(repair);
      if (!repaired) {
        noteSoftFail();
        noteModelUse("no");
        console.log(`[gen] 问模型 ${Date.now() - started}ms 模型=否`);
        return null;
      }
      store(hash, repaired);
      clearSoftFail();
      noteModelUse("yes");
      console.log(`[gen] 问模型 ${Date.now() - started}ms 模型=是`);
      return repaired;
    }
    store(hash, parsed);
    clearSoftFail();
    noteModelUse("yes");
    console.log(`[gen] 问模型 ${Date.now() - started}ms 模型=是`);
    return parsed;
  } catch (error) {
    if (isLlmHardError(error)) {
      const message = error.message;
      noteModelUse("no");
      console.log(`[gen] 问模型 ${Date.now() - started}ms 模型=否 ${message.slice(0, 120)}`);
      throw error;
    }
    const message = error instanceof Error ? error.message : String(error);
    noteSoftFail();
    noteModelUse("no");
    console.log(`[gen] 问模型 ${Date.now() - started}ms 模型=否 ${message.slice(0, 120)}`);
    return null;
  }
}

/** 说话、见闻等零散调用：硬失败也当没连上，不踢回上一步。 */
export async function completeJsonSoft(system: string, user: string): Promise<unknown | null> {
  try {
    return await completeJson(system, user);
  } catch (error) {
    if (isLlmHardError(error)) return null;
    throw error;
  }
}

function store(hash: string, body: unknown): void {
  run("INSERT INTO llm_cache (hash, body) VALUES (?, ?) ON CONFLICT (hash) DO NOTHING", hash, JSON.stringify(body));
}

function hardMessage(status: number): string {
  if (status === 401 || status === 403) return "密钥不对或没有权限，请改配置后再试。";
  if (status === 402) return "额度用完了，请改配置后再试。";
  if (status === 429) return "请求太密，请稍后再试或改配置。";
  return "模型服务拒绝了请求，请改配置后再试。";
}

function isTimeout(error: unknown): boolean {
  return error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
}

async function callModel(system: string, user: string, temperature: number): Promise<string> {
  const config = readConfig();
  let response: Response;
  try {
    response = await fetch(`${config.llm.baseUrl}/chat/completions`, {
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
      signal: AbortSignal.timeout(LLM_TIMEOUT_MS),
    });
  } catch (error) {
    if (isTimeout(error)) throw new LlmHardError("模型响应太慢，请稍后再试或改配置。");
    throw new LlmHardError("连不上模型服务，请检查接口地址。");
  }
  if (!response.ok) {
    if (HARD_STATUS.has(response.status)) throw new LlmHardError(hardMessage(response.status));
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
  let response: Response;
  try {
    response = await fetch(`${config.llm.baseUrl}/models`, {
      headers: { authorization: `Bearer ${config.llm.apiKey}` },
      signal: AbortSignal.timeout(LLM_TIMEOUT_MS),
    });
  } catch (error) {
    if (isTimeout(error)) throw new LlmHardError("模型响应太慢，请稍后再试或改配置。");
    throw new LlmHardError("连不上模型服务，请检查接口地址。");
  }
  if (!response.ok) {
    if (HARD_STATUS.has(response.status)) throw new LlmHardError(hardMessage(response.status));
    throw new Error(`读取模型列表失败 ${response.status}`);
  }
  const data = (await response.json()) as { data?: Array<{ id: string }> };
  return (data.data ?? []).map((item) => item.id).filter(Boolean);
}

export async function testModel(): Promise<string> {
  const text = await callModel("只回答一个字：好", "试一下", 0);
  return text.slice(0, 80);
}
