/**
 * 本地 MCP（stdio）服务：由 Kiro 等客户端按 mcp.json 拉起，
 * 把工具调用转发到 OpenUI 客户端的 Bridge（HTTP）。
 * 注意：stdio 模式下 stdout 只能输出 MCP 协议，日志一律写 stderr。
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod/v4";

const BRIDGE = (process.env.OPENUI_BRIDGE_URL ?? "http://127.0.0.1:8787").replace(/\/$/, "");

const text = (t: string, isError = false) => ({ content: [{ type: "text" as const, text: t }], ...(isError ? { isError: true } : {}) });

async function call(path: string, init?: RequestInit): Promise<{ status: number; json: any; raw: string }> {
  const res = await fetch(`${BRIDGE}${path}`, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const raw = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(raw);
  } catch {
    /* 非 JSON */
  }
  return { status: res.status, json, raw };
}

const offline = () =>
  text(`Cannot reach the Glance window at ${BRIDGE}. Ask the user to start the Glance app (npm run electron) and try again.`, true);

const server = new McpServer({ name: "glance", version: "1.0.0" });

server.registerTool(
  "get_openui_syntax",
  {
    description:
      "Returns the OpenUI Lang syntax and the list of available components (Stack, Card, Metric, Chart, DataTable). Call this once before the first render_ui call in a conversation.",
    inputSchema: {},
  },
  async () => {
    try {
      const r = await call("/api/system-prompt?mode=agent");
      return r.status === 200 ? text(r.raw) : text(`Bridge error ${r.status}`, true);
    } catch {
      return offline();
    }
  },
);

server.registerTool(
  "render_ui",
  {
    description:
      "Show a visual UI (dashboards, metrics, charts, tables) in the user's Glance window. Pass OpenUI Lang source only. The user must have the 'receive' switch turned on in the window, otherwise the call is ignored. If validation fails the errors are returned so you can fix and retry.",
    inputSchema: {
      openui_lang: z.string().describe("OpenUI Lang program, starting with `root = Stack([...])`"),
      title: z.string().optional().describe("Short title shown in the window history"),
    },
  },
  async ({ openui_lang, title }) => {
    try {
      const r = await call("/api/push", { method: "POST", body: JSON.stringify({ openui_lang, title, source: "mcp" }) });
      if (r.status === 200) return text(`Rendered (id ${r.json?.id}).${r.json?.warnings?.length ? ` Warnings: ${r.json.warnings.join("; ")}` : ""}`);
      if (r.status === 202) return text("Ignored: the user has the receive switch turned off in the Glance window. Do not retry; continue with a normal text answer.");
      const errs: string[] = r.json?.errors ?? [r.raw];
      return text(`Validation failed. Fix these errors and call render_ui again:\n- ${errs.join("\n- ")}`, true);
    } catch {
      return offline();
    }
  },
);

server.registerTool(
  "get_ui_actions",
  {
    description:
      "Returns and clears the queue of actions the user triggered in the window (for example clicking a @ToAssistant button). Use it to learn what the user clicked after a render_ui call.",
    inputSchema: {},
  },
  async () => {
    try {
      const r = await call("/api/actions/drain", { method: "POST", body: "{}" });
      const list: any[] = r.json?.actions ?? [];
      return text(list.length ? JSON.stringify(list, null, 2) : "No pending actions.");
    } catch {
      return offline();
    }
  },
);

await server.connect(new StdioServerTransport());
console.error(`[glance-mcp] ready, bridge=${BRIDGE}`);
