/**
 * Electron 主进程：
 *  - 内嵌启动 Bridge（HTTP/SSE，供 MCP stdio 进程转发数据）
 *  - API Key 用系统级 safeStorage 加密落盘，渲染进程永远拿不到明文
 *  - 外链交给系统浏览器，限制窗口内导航
 *  - 画布导出图片：页面经 preload 调 save-image，由主进程弹保存对话框并写文件
 */
import "dotenv/config";
import { app, BrowserWindow, dialog, ipcMain, nativeImage, safeStorage, shell } from "electron";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createBridge } from "../server/bridge.ts";

const PORT = Number(process.env.PORT ?? 8787);
const DEV_URL = "http://localhost:5173";
const isDev = process.env.ELECTRON_DEV === "1";

app.setName("Glance");
if (!app.requestSingleInstanceLock()) app.quit();

let win: BrowserWindow | null = null;

async function createWindow() {
  win = new BrowserWindow({
    width: 600,
    height: 820,
    minWidth: 480,
    minHeight: 520,
    show: false,
    title: "Glance",
    icon: join(app.getAppPath(), "assets", "icon.png"),
    backgroundColor: "#0b0d17",
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: join(app.getAppPath(), "dist-electron", "preload.cjs"),
    },
  });
  // 始终悬浮置顶：floating 层级；macOS 下同时可显示在全屏应用之上（不隐藏 Dock 图标）
  win.setAlwaysOnTop(true, "floating");
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  win.once("ready-to-show", () => win?.show());

  const origin = isDev ? DEV_URL : `http://127.0.0.1:${PORT}`;
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    if (!url.startsWith(origin)) {
      e.preventDefault();
      if (/^https?:\/\//.test(url)) void shell.openExternal(url);
    }
  });

  // 开发模式下 Vite 可能还没就绪，重试加载
  for (let i = 0; i < 30; i++) {
    try {
      await win.loadURL(origin);
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  dialog.showErrorBox("Glance", `Cannot load ${origin}`);
}

const PNG_PREFIX = "data:image/png;base64,";
// 只接受本窗口发来的 PNG data URL；保存位置由用户在系统对话框中选择
ipcMain.handle("save-image", async (e, dataUrl: unknown, name: unknown) => {
  if (!win || e.sender !== win.webContents) return null;
  if (typeof dataUrl !== "string" || !dataUrl.startsWith(PNG_PREFIX)) throw new Error("Invalid image data");
  const base = (typeof name === "string" ? name : "").replace(/[\\/:*?"<>|\r\n]+/g, "_").slice(0, 100) || "glance";
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    defaultPath: join(app.getPath("downloads"), `${base}.png`),
    filters: [{ name: "PNG", extensions: ["png"] }],
  });
  if (canceled || !filePath) return null;
  await writeFile(filePath, Buffer.from(dataUrl.slice(PNG_PREFIX.length), "base64"));
  return filePath;
});
app.whenReady().then(async () => {
  // 兜底：直接用 node_modules 里的 Electron 启动时，Dock 图标也换成 Glance
  if (process.platform === "darwin") app.dock?.setIcon(nativeImage.createFromPath(join(app.getAppPath(), "assets", "icon.png")));
  const canEncrypt = safeStorage.isEncryptionAvailable();
  const bridge = createBridge({
    dataDir: app.getPath("userData"),
    cipher: canEncrypt
      ? {
          encrypt: (s) => safeStorage.encryptString(s).toString("base64"),
          decrypt: (s) => safeStorage.decryptString(Buffer.from(s, "base64")),
        }
      : undefined,
    staticDir: join(app.getAppPath(), "dist"),
    mcpScript: join(app.getAppPath(), "dist-electron", "mcp-stdio.mjs"),
  });

  try {
    await bridge.start(PORT);
  } catch (err) {
    dialog.showErrorBox("Glance", `Cannot start the bridge on port ${PORT}: ${(err as Error).message}\nIs another instance running?`);
    app.quit();
    return;
  }

  await createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) void createWindow();
  });
});

app.on("second-instance", () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});
app.on("window-all-closed", () => app.quit());
