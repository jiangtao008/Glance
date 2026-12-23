/**
 * 设置存储：普通配置存 settings.json，API Key 单独存 secrets.json。
 * Electron 下由主进程注入 safeStorage 加解密；无加密器时（浏览器开发模式）
 * 以 0600 权限明文保存，并通过 secureStorage=false 告知前端。
 */
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { PRESETS } from "./providers.ts";

export interface Cipher {
  encrypt(plain: string): string;
  decrypt(encoded: string): string;
}

export interface Settings {
  provider: string;
  baseUrl: string;
  model: string;
  language: "zh" | "en";
  theme: "light" | "dark" | "system";
  accent: "indigo" | "emerald" | "rose" | "amber";
  showRaw: boolean;
  /** 是否显示 OpenUI Inspect 调试悬浮按钮 */
  devtools: boolean;
}

export interface PublicSettings extends Settings {
  hasKey: boolean;
  keyHint: string;
  secureStorage: boolean;
}

const DEFAULTS: Settings = {
  provider: "deepseek",
  baseUrl: "https://api.deepseek.com/v1",
  model: "deepseek-chat",
  language: "zh",
  theme: "system",
  accent: "indigo",
  showRaw: false,
  devtools: false,
};

const hint = (k: string) => (k ? (k.length > 8 ? `${k.slice(0, 3)}••••${k.slice(-4)}` : "••••") : "");

export class SettingsStore {
  private settings: Settings;
  private secrets: Record<string, string> = {};
  private readonly settingsFile: string;
  private readonly secretsFile: string;

  constructor(
    private readonly dataDir: string = join(homedir(), ".openui-demo"),
    private readonly cipher?: Cipher,
  ) {
    mkdirSync(dataDir, { recursive: true });
    this.settingsFile = join(dataDir, "settings.json");
    this.secretsFile = join(dataDir, "secrets.json");
    const firstRun = !existsSync(this.settingsFile);
    this.settings = { ...DEFAULTS, ...this.readJson<Partial<Settings>>(this.settingsFile) };
    const rawSecrets = this.readJson<Record<string, string>>(this.secretsFile);
    for (const [k, v] of Object.entries(rawSecrets)) {
      try {
        this.secrets[k] = this.cipher ? this.cipher.decrypt(v) : v;
      } catch {
        /* 无法解密（换机器等）则忽略该 Key */
      }
    }
    if (firstRun) this.importFromEnv();
  }

  /** 首次运行时，把 .env 里的 OPENAI_* 迁移进设置（兼容旧版 Demo） */
  private importFromEnv() {
    const key = process.env.OPENAI_API_KEY;
    const base = process.env.OPENAI_BASE_URL;
    if (!key) return;
    const preset = PRESETS.find((p) => p.baseUrl && base && p.baseUrl === base.replace(/\/+$/, "")) ?? PRESETS.find((p) => p.id === "custom")!;
    this.settings = { ...this.settings, provider: preset.id, baseUrl: base ?? preset.baseUrl, model: process.env.OPENAI_MODEL ?? preset.defaultModel };
    this.secrets[preset.id] = key;
    this.persist();
  }

  private readJson<T extends object>(file: string): T {
    try {
      return JSON.parse(readFileSync(file, "utf8")) as T;
    } catch {
      return {} as T;
    }
  }

  private persist() {
    writeFileSync(this.settingsFile, JSON.stringify(this.settings, null, 2));
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(this.secrets)) out[k] = this.cipher ? this.cipher.encrypt(v) : v;
    writeFileSync(this.secretsFile, JSON.stringify(out, null, 2));
    try {
      chmodSync(this.secretsFile, 0o600);
    } catch {
      /* Windows 等平台忽略 */
    }
  }

  get(): Settings {
    return { ...this.settings };
  }

  getKey(provider = this.settings.provider): string {
    return this.secrets[provider] ?? "";
  }

  getPublic(): PublicSettings {
    const key = this.getKey();
    return { ...this.settings, hasKey: !!key, keyHint: hint(key), secureStorage: !!this.cipher };
  }

  /** apiKey: undefined 不改；空字符串表示清除 */
  update(patch: Partial<Settings> & { apiKey?: string }): PublicSettings {
    const { apiKey, ...rest } = patch;
    const next = { ...this.settings };
    if (rest.provider && PRESETS.some((p) => p.id === rest.provider)) next.provider = rest.provider;
    if (typeof rest.baseUrl === "string") next.baseUrl = rest.baseUrl.trim();
    if (typeof rest.model === "string") next.model = rest.model.trim();
    if (rest.language === "zh" || rest.language === "en") next.language = rest.language;
    if (rest.theme === "light" || rest.theme === "dark" || rest.theme === "system") next.theme = rest.theme;
    if (rest.accent && ["indigo", "emerald", "rose", "amber"].includes(rest.accent)) next.accent = rest.accent;
    if (typeof rest.showRaw === "boolean") next.showRaw = rest.showRaw;
    if (typeof rest.devtools === "boolean") next.devtools = rest.devtools;
    this.settings = next;
    if (typeof apiKey === "string") {
      if (apiKey) this.secrets[next.provider] = apiKey.trim();
      else delete this.secrets[next.provider];
    }
    this.persist();
    return this.getPublic();
  }
}
