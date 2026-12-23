/**
 * 主界面：顶栏（接收开关 / 设置）、左侧历史与交互日志、画布、底部可展开的内置对话。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { OpenUIDevtools } from "@openuidev/devtools";
import { api, type HistoryItem, type Preset, type Settings } from "./api";
import { makeActionHandler } from "./actions";
import { Canvas } from "./Canvas";
import { ChatDock } from "./ChatDock";
import { dict, I18nContext } from "./i18n";
import { SettingsDrawer } from "./SettingsDrawer";
import { IconHistory, IconReceive, IconSettings } from "./icons";
import { ToastProvider, useToast } from "./ui";
import { useChat } from "./useChat";

type LogItem = { id: number; type: string; detail: string };
let logSeq = 0;

const FALLBACK: Settings = {
  provider: "deepseek", baseUrl: "", model: "", language: "zh", theme: "system", accent: "indigo",
  showRaw: false, devtools: false, hasKey: false, keyHint: "", secureStorage: false,
};

function Shell() {
  const toast = useToast();
  const [settings, setSettings] = useState<Settings>(FALLBACK);
  const [presets, setPresets] = useState<Preset[]>([]);
  const [enabled, setEnabled] = useState(false);
  const [online, setOnline] = useState(false);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [log, setLog] = useState<LogItem[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [resolvedTheme, setResolvedTheme] = useState<"light" | "dark">("light");
  const [sideOpen, setSideOpen] = useState(false);
  const t = dict[settings.language];

  useEffect(() => {
    api.settings().then(setSettings).catch(() => {});
    api.providers().then(setPresets).catch(() => {});
  }, []);

  // 主题：data-theme / data-accent，system 时跟随系统
  useEffect(() => {
    const root = document.documentElement;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const theme = settings.theme === "system" ? (mq.matches ? "dark" : "light") : settings.theme;
      root.dataset.theme = theme;
      setResolvedTheme(theme);
    };
    apply();
    root.dataset.accent = settings.accent;
    root.lang = settings.language;
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [settings.theme, settings.accent, settings.language]);

  // Bridge 事件流
  useEffect(() => {
    const es = new EventSource("/api/events");
    es.onopen = () => setOnline(true);
    es.onerror = () => setOnline(false);
    es.addEventListener("hello", (e) => {
      const d = JSON.parse((e as MessageEvent).data) as { enabled: boolean; history: HistoryItem[] };
      setEnabled(d.enabled);
      setHistory(d.history);
      setSelected(d.history.at(-1)?.id ?? null);
    });
    es.addEventListener("state", (e) => setEnabled(JSON.parse((e as MessageEvent).data).enabled));
    es.addEventListener("push", (e) => {
      const item = JSON.parse((e as MessageEvent).data) as HistoryItem;
      setHistory((h) => [...h.filter((x) => x.id !== item.id), item]);
      setSelected(item.id);
    });
    es.addEventListener("clear", () => {
      setHistory([]);
      setSelected(null);
    });
    return () => es.close();
  }, []);

  const record = useCallback((type: string, detail: string) => setLog((l) => [{ id: ++logSeq, type, detail }, ...l].slice(0, 30)), []);

  const current = history.find((h) => h.id === selected) ?? null;
  const currentRef = useRef(current);
  currentRef.current = current;
  const chat = useChat({
    t,
    toast,
    onNeedSettings: () => setSettingsOpen(true),
    getCurrentCode: useCallback(() => currentRef.current?.code, []),
  });

  // 画布中的 @ToAssistant：内置对话生成的界面 → 继续对话；Agent 发来的界面 → 排队供 Agent 读取
  const canvasAction = useMemo(
    () =>
      makeActionHandler({
        toast,
        record,
        onAssistant: (message, context) => {
          if (currentRef.current?.source === "chat") {
            void chat.send(context ? `${message}\n\nContext: ${JSON.stringify(context)}` : message);
            return;
          }
          api.queueAction({ type: "continue_conversation", message, params: { context } }).then(() => toast(t.queued, "success"));
        },
      }),
    [toast, record, t, chat.send], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const toggle = async (v: boolean) => {
    setEnabled(v);
    try {
      setEnabled((await api.setSwitch(v)).enabled);
    } catch {
      setEnabled(!v);
    }
  };

  return (
    <I18nContext.Provider value={t}>
      <div className={`shell ${settings.devtools ? "with-devtools" : ""}`}>
        <header className="topbar">
          <div className="top-actions">
            <span className={`status ${online ? "on" : ""}`} title={online ? t.connected : t.disconnected}>
              <i /><span className="status-text">{online ? t.connected : t.disconnected}</span>
            </span>
            <button
              role="switch"
              aria-checked={enabled}
              aria-label={t.receive}
              className={`icon-btn receive-btn ${enabled ? "on" : ""}`}
              onClick={() => toggle(!enabled)}
              data-tip={`${t.receive}：${enabled ? t.on : t.off}`}
            >
              <IconReceive />
            </button>
            <button
              className={`icon-btn ${sideOpen ? "active" : ""}`}
              onClick={() => setSideOpen((o) => !o)}
              aria-label={t.toggleSide}
              aria-expanded={sideOpen}
              data-tip={t.toggleSide}
            >
              <IconHistory />
            </button>
            <button className="icon-btn settings-btn" onClick={() => setSettingsOpen(true)} aria-label={t.settings} data-tip={t.settings}>
              <IconSettings />
            </button>
          </div>
        </header>

        <div className="body">
          <aside className={`side ${sideOpen ? "open" : ""}`} aria-hidden={!sideOpen}>
            <div className="side-head">
              <h3>{t.history}</h3>
              {history.length > 0 && <button className="link" onClick={() => api.clearHistory()}>{t.clear}</button>}
            </div>
            <div className="history">
              {history.length === 0 && <p className="muted">{t.noHistory}</p>}
              {[...history].reverse().map((h) => (
                <button key={h.id} className={`h-item ${h.id === selected ? "active" : ""}`} onClick={() => setSelected(h.id)}>
                  <b>{h.title}</b>
                  <span>{new Date(h.ts).toLocaleTimeString()} · {h.source}</span>
                </button>
              ))}
            </div>
            <div className="side-head"><h3>{t.actionLog}</h3></div>
            <div className="actions-log">
              {log.length === 0 && <p className="muted">{t.noActions}</p>}
              {log.map((l) => (
                <div key={l.id} className="log-item"><b>{l.type}</b><code>{l.detail}</code></div>
              ))}
            </div>
          </aside>

          <main className="stage">
            <Canvas item={current} draft={chat.draft} enabled={enabled} showRaw={settings.showRaw} onAction={canvasAction} />
          </main>
        </div>

        <ChatDock chat={chat} contextTitle={current?.title ?? null} />
        {/* 调试面板：按设置显示；固定 CDN 主版本 0，与官方自动挂载一致 */}
        <OpenUIDevtools enabled={settings.devtools} position="bottom-left" theme={resolvedTheme} version="0" />
        <SettingsDrawer open={settingsOpen} onClose={() => setSettingsOpen(false)} settings={settings} presets={presets} onChange={setSettings} />
      </div>
    </I18nContext.Provider>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <Shell />
    </ToastProvider>
  );
}
