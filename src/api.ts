/**
 * 前端与 Bridge 通信的类型与请求封装
 */
export interface Settings {
  provider: string;
  baseUrl: string;
  model: string;
  language: "zh" | "en";
  theme: "light" | "dark" | "system";
  accent: "indigo" | "emerald" | "rose" | "amber";
  showRaw: boolean;
  devtools: boolean;
  hasKey: boolean;
  keyHint: string;
  secureStorage: boolean;
}

export interface Preset {
  id: string;
  name: string;
  kind: string;
  baseUrl: string;
  defaultModel: string;
  keyOptional?: boolean;
}

export interface HistoryItem {
  id: number;
  title: string;
  code: string;
  source: string;
  ts: number;
}

async function json<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as any).error ?? `HTTP ${res.status}`);
  return data as T;
}

const post = (url: string, body: unknown) =>
  fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export const api = {
  settings: () => fetch("/api/settings").then((r) => json<Settings>(r)),
  saveSettings: (patch: Partial<Settings> & { apiKey?: string }) =>
    fetch("/api/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) }).then((r) => json<Settings>(r)),
  providers: () => fetch("/api/providers").then((r) => json<Preset[]>(r)),
  models: (body: object) => post("/api/models", body).then((r) => json<{ models: string[] }>(r)),
  test: (body: object) => post("/api/test", body).then((r) => json<{ ok: boolean; reply: string }>(r)),
  setSwitch: (enabled: boolean) => post("/api/switch", { enabled }).then((r) => json<{ enabled: boolean }>(r)),
  clearHistory: () => fetch("/api/history", { method: "DELETE" }),
  queueAction: (a: { type: string; message: string; params: unknown }) => post("/api/actions", a),
  mcpConfig: () => fetch("/api/mcp-config").then((r) => json<object>(r)),
  syntaxPrompt: () => fetch("/api/system-prompt?mode=agent").then((r) => r.text()),
};
