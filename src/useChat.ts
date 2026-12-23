/**
 * 基于「当前画布」的持续对话：
 *  - 每次发送都把当前界面的 OpenUI Lang 作为上下文，模型输出完整的新版本
 *  - 输出流式渲染在画布上（draft），完成后提交为一条新的历史记录
 */
import { useCallback, useRef, useState } from "react";
import type { Dict } from "./i18n";

export interface ThreadItem {
  id: number;
  role: "user" | "assistant";
  text: string;
  ok?: boolean;
}

export interface Draft {
  code: string;
  title: string;
}

let seq = 0;

/** 流式阶段去掉模型可能带出的 markdown 围栏，便于渐进渲染 */
const stripFence = (s: string) => s.replace(/^\s*```[\w-]*\s*\n?/, "").replace(/\n?```[\s\S]*$/, "");

export function useChat(opts: {
  t: Dict;
  toast: (text: string, level?: string) => void;
  onNeedSettings: () => void;
  /** 返回当前画布上的界面源码，用作上下文 */
  getCurrentCode: () => string | undefined;
}) {
  const { t, toast, onNeedSettings, getCurrentCode } = opts;
  const [thread, setThread] = useState<ThreadItem[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [streaming, setStreaming] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const threadRef = useRef<ThreadItem[]>([]);
  threadRef.current = thread;

  const add = (item: Omit<ThreadItem, "id">) => setThread((th) => [...th, { id: ++seq, ...item }]);

  const send = useCallback(
    async (text: string) => {
      const message = text.trim();
      if (!message || abortRef.current) return;
      const recent = threadRef.current.filter((m) => m.role === "user").map((m) => m.text);
      add({ role: "user", text: message });
      setStreaming(true);
      setDraft({ code: "", title: message });

      const ctl = new AbortController();
      abortRef.current = ctl;
      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message, currentUi: getCurrentCode(), recent }),
          signal: ctl.signal,
        });
        if (!res.ok || !res.body) {
          const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
          if (err.error === "NO_API_KEY" || err.error === "NO_MODEL") {
            toast(err.error === "NO_API_KEY" ? t.needKey : t.needModel, "warning");
            onNeedSettings();
          } else toast(String(err.error), "warning");
          add({ role: "assistant", text: t.failed, ok: false });
          return;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let acc = "";
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          acc += decoder.decode(value, { stream: true });
          setDraft({ code: stripFence(acc), title: message });
        }

        const commit = await fetch("/api/commit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ openui_lang: acc, title: message }),
        });
        if (commit.ok) {
          add({ role: "assistant", text: t.updated, ok: true });
        } else {
          const err = await commit.json().catch(() => ({ errors: [] }));
          toast(String(err.errors?.[0] ?? t.failed), "warning");
          add({ role: "assistant", text: t.failed, ok: false });
        }
      } catch (e) {
        if (!ctl.signal.aborted) {
          toast(String((e as Error).message ?? e), "warning");
          add({ role: "assistant", text: t.failed, ok: false });
        }
      } finally {
        abortRef.current = null;
        setStreaming(false);
        setDraft(null);
      }
    },
    [getCurrentCode, onNeedSettings, t, toast],
  );

  const stop = useCallback(() => abortRef.current?.abort(), []);
  return { thread, draft, streaming, send, stop };
}
