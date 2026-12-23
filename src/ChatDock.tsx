/**
 * 底部常驻输入栏：针对「当前画布」继续提问，结果直接在画布上流式更新。
 * 生成进度由画布顶部进度条和「停止」按钮体现，失败通过 Toast 提示。
 */
import { useState } from "react";
import { useT } from "./i18n";
import type { useChat } from "./useChat";

export function ChatDock({ chat, contextTitle }: { chat: ReturnType<typeof useChat>; contextTitle: string | null }) {
  const t = useT();
  const [input, setInput] = useState("");
  const { streaming, send, stop } = chat;

  const submit = (text: string) => {
    if (!text.trim() || streaming) return;
    setInput("");
    void send(text);
  };

  return (
    <footer className="dock">
      <form className="composer" onSubmit={(e) => { e.preventDefault(); submit(input); }}>
        <input value={input} onChange={(e) => setInput(e.target.value)} placeholder={contextTitle ? t.refinePlaceholder : t.chatPlaceholder} disabled={streaming} />
        {streaming ? (
          <button type="button" className="btn" onClick={stop}>{t.stop}</button>
        ) : (
          <button type="submit" className="btn primary" disabled={!input.trim()}>{t.send}</button>
        )}
      </form>
    </footer>
  );
}
