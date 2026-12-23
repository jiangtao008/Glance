/**
 * Bridge：本地 HTTP 服务，同时承担
 *  - 接收外部 Agent 推送的 OpenUI Lang（MCP stdio 进程转发到 /api/push）
 *  - 通过 SSE 把内容推给窗口，并维护「接收开关」
 *  - 设置、模型列表、内置对话（/api/chat）
 * 只监听 127.0.0.1，并校验 Host 头以防 DNS rebinding。
 */
import express from "express";
import { existsSync } from "node:fs";
import type { Server } from "node:http";
import { join } from "node:path";
import { extractOpenUI, validateOpenUI } from "./extract.ts";
import { buildSystemPrompt } from "./prompt.ts";
import { listModels, PRESETS, streamChat, type ChatMessage, type ProviderConfig } from "./providers.ts";
import { SettingsStore, type Cipher } from "./settings.ts";

export interface HistoryItem {
  id: number;
  title: string;
  code: string;
  source: string;
  ts: number;
}

export interface BridgeOptions {
  dataDir?: string;
  cipher?: Cipher;
  /** 生产模式下托管前端构建产物 */
  staticDir?: string;
  /** MCP stdio 脚本的绝对路径，用于生成给 Kiro 的 mcp.json 片段 */
  mcpScript?: string;
}

const HISTORY_LIMIT = 50;
const ACTION_LIMIT = 100;

export function createBridge(opts: BridgeOptions = {}) {
  const settings = new SettingsStore(opts.dataDir, opts.cipher);
  const app = express();

  let enabled = false;
  let seq = 0;
  const history: HistoryItem[] = [];
  const actions: { ts: number; type: string; message: string; params: unknown }[] = [];
  const clients = new Set<express.Response>();

  const broadcast = (event: string, data: unknown) => {
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const c of clients) c.write(payload);
  };

  let port = 0;
  app.use((req, res, next) => {
    const host = (req.headers.host ?? "").replace(/:\d+$/, "");
    if (host !== "127.0.0.1" && host !== "localhost") return res.status(403).end("Forbidden host");
    next();
  });
  app.use(express.json({ limit: "2mb" }));

  // ---------- 状态与开关 ----------
  app.get("/api/state", (_req, res) => res.json({ enabled, count: history.length, clients: clients.size, port }));

  app.post("/api/switch", (req, res) => {
    enabled = !!req.body?.enabled;
    broadcast("state", { enabled });
    res.json({ enabled });
  });

  const addItem = (code: string, title: string, source: string): HistoryItem => {
    const item: HistoryItem = { id: ++seq, title: title || `UI #${seq}`, code, source, ts: Date.now() };
    history.push(item);
    if (history.length > HISTORY_LIMIT) history.shift();
    broadcast("push", item);
    return item;
  };

  // ---------- 推送（MCP 转发 / 其他来源） ----------
  app.post("/api/push", (req, res) => {
    const text = typeof req.body?.openui_lang === "string" ? req.body.openui_lang : "";
    const title = typeof req.body?.title === "string" ? req.body.title.slice(0, 80) : "";
    const source = typeof req.body?.source === "string" ? req.body.source.slice(0, 40) : "http";

    if (!enabled) return res.status(202).json({ status: "ignored", reason: "switch_off" });

    const code = extractOpenUI(text);
    if (!code) return res.status(400).json({ status: "invalid", errors: ["No OpenUI Lang found. Expected statements starting with: root = Stack([...])"] });

    const v = validateOpenUI(code);
    if (!v.ok) return res.status(422).json({ status: "invalid", errors: v.errors });

    const item = addItem(code, title, source);
    res.json({ status: "rendered", id: item.id, warnings: v.warnings });
  });

  // 内置对话生成完成后提交到历史，不受「接收开关」影响（开关只管外部 Agent）
  app.post("/api/commit", (req, res) => {
    const text = typeof req.body?.openui_lang === "string" ? req.body.openui_lang : "";
    const title = typeof req.body?.title === "string" ? req.body.title.slice(0, 80) : "";
    const code = extractOpenUI(text);
    if (!code) return res.status(400).json({ status: "invalid", errors: ["No OpenUI Lang found in the model output."] });
    const v = validateOpenUI(code);
    if (!v.ok) return res.status(422).json({ status: "invalid", errors: v.errors });
    res.json({ status: "rendered", id: addItem(code, title, "chat").id });
  });

  app.delete("/api/history", (_req, res) => {
    history.length = 0;
    broadcast("clear", {});
    res.json({ ok: true });
  });

  // ---------- 用户在窗口里触发的 Action（供外部 Agent 轮询） ----------
  app.post("/api/actions", (req, res) => {
    const { type, message, params } = req.body ?? {};
    actions.push({ ts: Date.now(), type: String(type ?? ""), message: String(message ?? ""), params: params ?? {} });
    if (actions.length > ACTION_LIMIT) actions.shift();
    res.json({ queued: actions.length });
  });
  app.post("/api/actions/drain", (_req, res) => res.json({ actions: actions.splice(0) }));

  // ---------- SSE ----------
  app.get("/api/events", (req, res) => {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
    res.write(`event: hello\ndata: ${JSON.stringify({ enabled, history })}\n\n`);
    clients.add(res);
    const ping = setInterval(() => res.write(": ping\n\n"), 25000);
    req.on("close", () => {
      clearInterval(ping);
      clients.delete(res);
    });
  });

  // ---------- 给外部 Agent 的接入配置 ----------
  app.get("/api/mcp-config", (_req, res) => {
    const script = opts.mcpScript ?? join(process.cwd(), "dist-electron", "mcp-stdio.mjs");
    res.json({
      mcpServers: {
        glance: { command: "node", args: [script], env: { OPENUI_BRIDGE_URL: `http://127.0.0.1:${port}` } },
      },
    });
  });

  // ---------- 设置 ----------
  app.get("/api/settings", (_req, res) => res.json(settings.getPublic()));
  app.put("/api/settings", (req, res) => res.json(settings.update(req.body ?? {})));
  app.get("/api/providers", (_req, res) => res.json(PRESETS));

  const resolveProvider = (body: any): { cfg: ProviderConfig; keyOptional: boolean; id: string } => {
    const s = settings.get();
    const id = typeof body?.provider === "string" ? body.provider : s.provider;
    const preset = PRESETS.find((p) => p.id === id) ?? PRESETS.find((p) => p.id === "custom")!;
    const cfg: ProviderConfig = {
      kind: preset.kind,
      baseUrl: (typeof body?.baseUrl === "string" && body.baseUrl) || (id === s.provider ? s.baseUrl : preset.baseUrl),
      model: (typeof body?.model === "string" && body.model) || (id === s.provider ? s.model : preset.defaultModel),
      apiKey: (typeof body?.apiKey === "string" && body.apiKey) || settings.getKey(id),
    };
    return { cfg, keyOptional: !!preset.keyOptional, id };
  };

  app.post("/api/models", async (req, res) => {
    const { cfg } = resolveProvider(req.body);
    try {
      res.json({ models: await listModels(cfg) });
    } catch (err) {
      res.status(502).json({ error: (err as Error).message });
    }
  });

  app.post("/api/test", async (req, res) => {
    const { cfg, keyOptional } = resolveProvider(req.body);
    if (!cfg.apiKey && !keyOptional) return res.status(400).json({ error: "NO_API_KEY" });
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 20000);
    try {
      let out = "";
      for await (const t of streamChat(cfg, "Reply with the single word OK.", [{ role: "user", content: "ping" }], ctl.signal)) {
        out += t;
        if (out.length > 20) break;
      }
      res.json({ ok: true, reply: out.trim().slice(0, 40) });
    } catch (err) {
      res.status(502).json({ error: ctl.signal.aborted ? "Timeout" : (err as Error).message });
    } finally {
      clearTimeout(timer);
    }
  });

  // ---------- Prompt 与内置对话 ----------
  app.get("/api/system-prompt", (req, res) => {
    const mode = req.query.mode === "chat" ? "chat" : "agent";
    res.type("text/plain").send(buildSystemPrompt(mode, mode === "chat" ? settings.get().language : undefined));
  });

  app.post("/api/chat", async (req, res) => {
    const { message, currentUi, recent } = req.body ?? {};
    if (typeof message !== "string" || !message.trim() || message.length > 4000) return res.status(400).json({ error: "Invalid message" });
    const ui = typeof currentUi === "string" ? currentUi.slice(0, 30000) : "";
    const prior: string[] = Array.isArray(recent) ? recent.filter((x: unknown): x is string => typeof x === "string").slice(-5).map((x) => x.slice(0, 500)) : [];
    const parts: string[] = [];
    if (ui) parts.push(`[Current UI]\n${ui}`);
    if (prior.length) parts.push(`[Earlier requests]\n${prior.map((p) => `- ${p}`).join("\n")}`);
    parts.push(`[Request]\n${message.trim()}`);
    const messages: ChatMessage[] = [{ role: "user", content: parts.join("\n\n") }];

    const { cfg, keyOptional } = resolveProvider({});
    if (!cfg.apiKey && !keyOptional) return res.status(400).json({ error: "NO_API_KEY" });
    if (!cfg.baseUrl || !cfg.model) return res.status(400).json({ error: "NO_MODEL" });

    const ctl = new AbortController();
    res.on("close", () => ctl.abort());
    const system = buildSystemPrompt("chat", settings.get().language);

    let started = false;
    try {
      for await (const piece of streamChat(cfg, system, messages, ctl.signal)) {
        if (!started) {
          started = true;
          res.setHeader("Content-Type", "text/plain; charset=utf-8");
          res.setHeader("Cache-Control", "no-cache");
        }
        res.write(piece);
      }
      res.end();
    } catch (err) {
      if (ctl.signal.aborted) return res.end();
      console.error("[chat]", (err as Error).message);
      if (!started) return res.status(502).json({ error: (err as Error).message });
      res.end();
    }
  });

  // ---------- 静态资源（生产） ----------
  if (opts.staticDir && existsSync(join(opts.staticDir, "index.html"))) {
    app.use(express.static(opts.staticDir));
    app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(join(opts.staticDir!, "index.html")));
  }

  const start = (p: number): Promise<Server> =>
    new Promise((resolve, reject) => {
      const server = app.listen(p, "127.0.0.1", () => {
        port = p;
        resolve(server);
      });
      server.on("error", reject);
    });

  return { app, start, settings };
}
