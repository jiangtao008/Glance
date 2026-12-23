/**
 * 多模型 Provider 适配层。
 * kind=openai 覆盖所有 OpenAI 兼容接口；anthropic / gemini 为原生协议。
 * 所有适配器统一对外暴露：流式文本 (streamChat) 与模型列表 (listModels)。
 */

export type ProviderKind = "openai" | "anthropic" | "gemini";

export interface ProviderPreset {
  id: string;
  name: string;
  kind: ProviderKind;
  baseUrl: string;
  defaultModel: string;
  /** 本地模型等不需要 Key 的平台 */
  keyOptional?: boolean;
}

// 默认地址与模型名为常见取值，实际可用的模型以「获取模型列表」为准
export const PRESETS: ProviderPreset[] = [
  { id: "openai", name: "OpenAI", kind: "openai", baseUrl: "https://api.openai.com/v1", defaultModel: "gpt-4o-mini" },
  { id: "anthropic", name: "Anthropic Claude", kind: "anthropic", baseUrl: "https://api.anthropic.com", defaultModel: "claude-sonnet-4-20250514" },
  { id: "gemini", name: "Google Gemini", kind: "gemini", baseUrl: "https://generativelanguage.googleapis.com", defaultModel: "gemini-2.0-flash" },
  { id: "deepseek", name: "DeepSeek", kind: "openai", baseUrl: "https://api.deepseek.com/v1", defaultModel: "deepseek-chat" },
  { id: "qwen", name: "Qwen (DashScope)", kind: "openai", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", defaultModel: "qwen-plus" },
  { id: "zhipu", name: "Zhipu GLM", kind: "openai", baseUrl: "https://open.bigmodel.cn/api/paas/v4", defaultModel: "glm-4-plus" },
  { id: "moonshot", name: "Moonshot Kimi", kind: "openai", baseUrl: "https://api.moonshot.cn/v1", defaultModel: "moonshot-v1-32k" },
  { id: "siliconflow", name: "SiliconFlow", kind: "openai", baseUrl: "https://api.siliconflow.cn/v1", defaultModel: "deepseek-ai/DeepSeek-V3" },
  { id: "openrouter", name: "OpenRouter", kind: "openai", baseUrl: "https://openrouter.ai/api/v1", defaultModel: "openai/gpt-4o-mini" },
  { id: "groq", name: "Groq", kind: "openai", baseUrl: "https://api.groq.com/openai/v1", defaultModel: "llama-3.3-70b-versatile" },
  { id: "mistral", name: "Mistral", kind: "openai", baseUrl: "https://api.mistral.ai/v1", defaultModel: "mistral-large-latest" },
  { id: "xai", name: "xAI Grok", kind: "openai", baseUrl: "https://api.x.ai/v1", defaultModel: "grok-2-latest" },
  { id: "ollama", name: "Ollama (local)", kind: "openai", baseUrl: "http://localhost:11434/v1", defaultModel: "qwen2.5:14b", keyOptional: true },
  { id: "custom", name: "Custom (OpenAI compatible)", kind: "openai", baseUrl: "", defaultModel: "", keyOptional: true },
];

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ProviderConfig {
  kind: ProviderKind;
  baseUrl: string;
  model: string;
  apiKey: string;
}

const trimUrl = (u: string) => u.replace(/\/+$/, "");

/** 逐行解析 SSE，回调每个 data 负载 */
async function* sseData(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let buffer = "";
  for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
    buffer += decoder.decode(chunk, { stream: true });
    let nl: number;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (line.startsWith("data:")) yield line.slice(5).trim();
    }
  }
}

async function failure(res: Response): Promise<Error> {
  const detail = (await res.text().catch(() => "")).slice(0, 300);
  return new Error(`Upstream ${res.status}${detail ? `: ${detail}` : ""}`);
}

export async function* streamChat(
  cfg: ProviderConfig,
  system: string,
  messages: ChatMessage[],
  signal?: AbortSignal,
): AsyncGenerator<string> {
  const base = trimUrl(cfg.baseUrl);

  if (cfg.kind === "openai") {
    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json", ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}) },
      body: JSON.stringify({ model: cfg.model, stream: true, messages: [{ role: "system", content: system }, ...messages] }),
    });
    if (!res.ok || !res.body) throw await failure(res);
    for await (const data of sseData(res.body)) {
      if (data === "[DONE]") continue;
      try {
        const delta = JSON.parse(data).choices?.[0]?.delta?.content;
        if (delta) yield delta as string;
      } catch {
        /* 心跳或非 JSON 行 */
      }
    }
    return;
  }

  if (cfg.kind === "anthropic") {
    const res = await fetch(`${base}/v1/messages`, {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json", "x-api-key": cfg.apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: cfg.model, max_tokens: 8192, stream: true, system, messages }),
    });
    if (!res.ok || !res.body) throw await failure(res);
    for await (const data of sseData(res.body)) {
      try {
        const evt = JSON.parse(data);
        if (evt.type === "content_block_delta" && evt.delta?.text) yield evt.delta.text as string;
      } catch {
        /* ignore */
      }
    }
    return;
  }

  // gemini
  const res = await fetch(`${base}/v1beta/models/${encodeURIComponent(cfg.model)}:streamGenerateContent?alt=sse`, {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json", "x-goog-api-key": cfg.apiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
    }),
  });
  if (!res.ok || !res.body) throw await failure(res);
  for await (const data of sseData(res.body)) {
    try {
      const parts = JSON.parse(data).candidates?.[0]?.content?.parts ?? [];
      for (const p of parts) if (p.text) yield p.text as string;
    } catch {
      /* ignore */
    }
  }
}

export async function listModels(cfg: Omit<ProviderConfig, "model">): Promise<string[]> {
  const base = trimUrl(cfg.baseUrl);
  let res: Response;
  if (cfg.kind === "openai") {
    res = await fetch(`${base}/models`, { headers: cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {} });
  } else if (cfg.kind === "anthropic") {
    res = await fetch(`${base}/v1/models?limit=100`, { headers: { "x-api-key": cfg.apiKey, "anthropic-version": "2023-06-01" } });
  } else {
    res = await fetch(`${base}/v1beta/models?pageSize=100`, { headers: { "x-goog-api-key": cfg.apiKey } });
  }
  if (!res.ok) throw await failure(res);
  const json = (await res.json()) as any;
  const raw: any[] = json.data ?? json.models ?? [];
  return raw
    .map((m) => String(m.id ?? m.name ?? "").replace(/^models\//, ""))
    .filter(Boolean)
    .sort();
}
