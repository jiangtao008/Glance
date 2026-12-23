/**
 * 设置抽屉：模型（多 Provider）/ 外观（语言、主题、主题色）/ Agent 接入。
 */
import { useEffect, useState } from "react";
import { api, type Preset, type Settings } from "./api";
import { useT } from "./i18n";
import { Switch, useToast } from "./ui";

type Tab = "model" | "look" | "agent";

export function SettingsDrawer({
  open,
  onClose,
  settings,
  presets,
  onChange,
}: {
  open: boolean;
  onClose: () => void;
  settings: Settings;
  presets: Preset[];
  onChange: (s: Settings) => void;
}) {
  const t = useT();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("model");
  const [draft, setDraft] = useState({ provider: settings.provider, baseUrl: settings.baseUrl, model: settings.model, apiKey: "" });
  const [models, setModels] = useState<string[]>([]);
  const [busy, setBusy] = useState<"" | "models" | "test" | "save">("");
  const [mcpJson, setMcpJson] = useState("");

  useEffect(() => {
    if (open) {
      setDraft({ provider: settings.provider, baseUrl: settings.baseUrl, model: settings.model, apiKey: "" });
      setModels([]);
    }
  }, [open, settings.provider, settings.baseUrl, settings.model]);

  useEffect(() => {
    if (open && tab === "agent" && !mcpJson) api.mcpConfig().then((c) => setMcpJson(JSON.stringify(c, null, 2))).catch(() => {});
  }, [open, tab, mcpJson]);

  const preset = presets.find((p) => p.id === draft.provider);

  const pickProvider = async (id: string) => {
    const p = presets.find((x) => x.id === id);
    if (!p) return;
    // 切换平台：先落库，让 hasKey / keyHint 反映该平台已保存的 Key
    setBusy("save");
    try {
      const next = await api.saveSettings({ provider: id, baseUrl: p.baseUrl, model: p.defaultModel });
      onChange(next);
      setDraft({ provider: id, baseUrl: next.baseUrl, model: next.model, apiKey: "" });
      setModels([]);
    } finally {
      setBusy("");
    }
  };

  const call = async (kind: "models" | "test") => {
    setBusy(kind);
    try {
      const body = { provider: draft.provider, baseUrl: draft.baseUrl, model: draft.model, apiKey: draft.apiKey || undefined };
      if (kind === "models") {
        const r = await api.models(body);
        setModels(r.models);
        if (!r.models.length) toast("0 models", "warning");
      } else {
        await api.test(body);
        toast(t.testOk, "success");
      }
    } catch (e) {
      toast(String((e as Error).message), "warning");
    } finally {
      setBusy("");
    }
  };

  const save = async () => {
    setBusy("save");
    try {
      const next = await api.saveSettings({ provider: draft.provider, baseUrl: draft.baseUrl, model: draft.model, ...(draft.apiKey ? { apiKey: draft.apiKey } : {}) });
      onChange(next);
      setDraft((d) => ({ ...d, apiKey: "" }));
      toast(t.saved, "success");
    } catch (e) {
      toast(String((e as Error).message), "warning");
    } finally {
      setBusy("");
    }
  };

  const clearKey = async () => {
    onChange(await api.saveSettings({ apiKey: "" }));
    toast(t.saved, "success");
  };

  const quick = async (patch: Partial<Settings>) => onChange(await api.saveSettings(patch));
  const copy = async (text: string) => {
    await navigator.clipboard.writeText(text);
    toast(t.copied, "success");
  };

  const accents = ["indigo", "emerald", "rose", "amber"] as const;

  return (
    <>
      <div className={`scrim ${open ? "show" : ""}`} onClick={onClose} />
      <aside className={`drawer ${open ? "open" : ""}`} aria-hidden={!open}>
        <div className="drawer-head">
          <h2>{t.settings}</h2>
          <button className="icon-btn" onClick={onClose} aria-label={t.close}>✕</button>
        </div>
        <div className="tabs">
          {([["model", t.sModel], ["look", t.sAppearance], ["agent", t.sAgent]] as const).map(([id, label]) => (
            <button key={id} className={tab === id ? "active" : ""} onClick={() => setTab(id)}>{label}</button>
          ))}
        </div>

        <div className="drawer-body">
          {tab === "model" && (
            <div className="form">
              <label>{t.provider}
                <select value={draft.provider} onChange={(e) => pickProvider(e.target.value)}>
                  {presets.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
              <label>{t.baseUrl}
                <input value={draft.baseUrl} onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })} placeholder="https://…" />
              </label>
              <label>{t.model}
                <input list="model-list" value={draft.model} onChange={(e) => setDraft({ ...draft, model: e.target.value })} />
                <datalist id="model-list">{models.map((m) => <option key={m} value={m} />)}</datalist>
              </label>
              <label>{t.apiKey}{preset?.keyOptional ? " (optional)" : ""}
                <input type="password" autoComplete="off" value={draft.apiKey} onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })} placeholder={t.apiKeyPlaceholder} />
              </label>
              <div className="key-line">
                <span className={`pill ${settings.hasKey ? "ok" : ""}`}>{settings.hasKey ? `${t.keySaved} ${settings.keyHint}` : t.keyNone}</span>
                {settings.hasKey && <button className="link" onClick={clearKey}>{t.clearKey}</button>}
              </div>
              <p className="note">{settings.secureStorage ? t.secure : t.insecure}</p>
              <div className="row">
                <button className="btn" disabled={!!busy} onClick={() => call("models")}>{busy === "models" ? "…" : t.fetchModels}</button>
                <button className="btn" disabled={!!busy} onClick={() => call("test")}>{busy === "test" ? "…" : t.testConn}</button>
                <button className="btn primary" disabled={!!busy} onClick={save}>{t.save}</button>
              </div>
            </div>
          )}

          {tab === "look" && (
            <div className="form">
              <label>{t.language}
                <select value={settings.language} onChange={(e) => quick({ language: e.target.value as Settings["language"] })}>
                  <option value="zh">简体中文</option>
                  <option value="en">English</option>
                </select>
              </label>
              <div className="field">{t.theme}
                <div className="seg">
                  {(["light", "dark", "system"] as const).map((v) => (
                    <button key={v} className={settings.theme === v ? "active" : ""} onClick={() => quick({ theme: v })}>
                      {v === "light" ? t.themeLight : v === "dark" ? t.themeDark : t.themeSystem}
                    </button>
                  ))}
                </div>
              </div>
              <div className="field">{t.accent}
                <div className="swatches">
                  {accents.map((a) => (
                    <button key={a} className={`swatch ${a} ${settings.accent === a ? "active" : ""}`} onClick={() => quick({ accent: a })} aria-label={a} />
                  ))}
                </div>
              </div>
              <div className="field inline">{t.showRaw}
                <Switch checked={settings.showRaw} onChange={(v) => quick({ showRaw: v })} label={t.showRaw} />
              </div>
              <div className="field inline">{t.devtools}
                <Switch checked={settings.devtools} onChange={(v) => quick({ devtools: v })} label={t.devtools} />
              </div>
              <p className="note">{t.devtoolsNote}</p>
            </div>
          )}

          {tab === "agent" && (
            <div className="form">
              <p className="note">{t.agentIntro}</p>
              <pre className="code">{mcpJson || "…"}</pre>
              <button className="btn" onClick={() => copy(mcpJson)} disabled={!mcpJson}>{t.copy}</button>
              <div className="field">{t.ruleTitle}</div>
              <pre className="code wrap">{t.rule}</pre>
              <button className="btn" onClick={() => copy(t.rule)}>{t.copy}</button>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
