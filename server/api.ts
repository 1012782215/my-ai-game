import type { IncomingMessage, ServerResponse } from "node:http";
import { databaseError, initDatabase } from "./db.ts";
import { readConfig, writeConfig } from "./config.ts";
import { isLlmHardError, listModels, testModel } from "./llm.ts";
import { act, move, startGame, talk } from "./play.ts";
import { answerHelp } from "./help.ts";
import { text } from "./util.ts";
import { buildView, snapshot } from "./view.ts";
import { progressSnapshot } from "./progress.ts";
import { clearPlayNote, setPlayNote } from "./note.ts";

let ready = false;
let chain: Promise<unknown> = Promise.resolve();

function boot(): void {
  if (ready) return;
  initDatabase();
  ready = true;
}

function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const run = chain.then(job, job);
  chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function freePath(method: string, url: string): boolean {
  if (method === "GET" && url === "/api/progress") return true;
  if (method === "GET" && url === "/api/state") return true;
  if (method === "GET" && url === "/api/export") return true;
  if (method === "GET" && url === "/api/models") return true;
  if (method === "POST" && url === "/api/settings") return true;
  if (method === "POST" && url === "/api/llm/test") return true;
  if (method === "POST" && url === "/api/help") return true;
  return false;
}

export function attachApi(req: IncomingMessage, res: ServerResponse, next: (err?: unknown) => void): void {
  const url = req.url?.split("?")[0] ?? "";
  if (!url.startsWith("/api/")) {
    next();
    return;
  }
  boot();
  const method = req.method ?? "GET";
  if (freePath(method, url)) {
    void handle(req, res, url).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      send(res, 500, { error: message });
    });
    return;
  }
  void enqueue(() => handle(req, res, url)).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    send(res, 500, { error: message });
  });
}

async function handle(req: IncomingMessage, res: ServerResponse, url: string): Promise<void> {
  if (databaseError() && url !== "/api/state") {
    send(res, 500, buildView());
    return;
  }
  if (req.method === "GET" && url === "/api/progress") {
    send(res, 200, progressSnapshot());
    return;
  }
  if (req.method === "GET" && url === "/api/export") {
    send(res, 200, snapshot());
    return;
  }
  if (req.method === "GET" && url === "/api/state") {
    send(res, 200, buildView());
    return;
  }
  if (req.method === "POST" && url === "/api/start") {
    const data = await readBody(req);
    try {
      await startGame(text(data.pitch, ""));
    } catch (error) {
      if (!isLlmHardError(error)) throw error;
      setPlayNote(error.message);
    }
    send(res, 200, buildView());
    return;
  }
  if (req.method === "POST" && url === "/api/move") {
    const data = await readBody(req);
    try {
      await move(text(data.dir, ""));
    } catch (error) {
      if (!isLlmHardError(error)) throw error;
      setPlayNote(error.message);
    }
    send(res, 200, buildView());
    return;
  }
  if (req.method === "POST" && url === "/api/talk") {
    const data = await readBody(req);
    await talk(text(data.text, ""));
    send(res, 200, buildView());
    return;
  }
  if (req.method === "POST" && url === "/api/act") {
    const data = await readBody(req);
    await act(text(data.action, ""));
    send(res, 200, buildView());
    return;
  }
  if (req.method === "GET" && url === "/api/models") {
    try {
      send(res, 200, { models: await listModels() });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      send(res, 200, { models: [], error: message });
    }
    return;
  }
  if (req.method === "POST" && url === "/api/llm/test") {
    try {
      send(res, 200, { ok: true, text: await testModel() });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      send(res, 200, { ok: false, error: message });
    }
    return;
  }
  if (req.method === "POST" && url === "/api/help") {
    const data = await readBody(req);
    send(res, 200, { say: await answerHelp(text(data.question, "")) });
    return;
  }
  if (req.method === "POST" && url === "/api/settings") {
    const prev = readConfig();
    const data = await readBody(req);
    writeConfig({
      llm: {
        baseUrl: text(data.baseUrl, prev.llm.baseUrl).replace(/\/$/, ""),
        apiKey: data.clearKey ? "" : text(data.apiKey, "") || prev.llm.apiKey,
        model: text(data.model, prev.llm.model),
      },
    });
    clearPlayNote();
    send(res, 200, buildView());
    return;
  }
  send(res, 404, { error: "没有这个接口" });
}

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  if (!chunks.length) return {};
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw.trim()) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}
