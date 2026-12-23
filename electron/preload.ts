/**
 * Electron preload：只向页面暴露最小能力（保存图片），页面拿不到 Node / ipcRenderer 本身。
 */
import { contextBridge, ipcRenderer } from "electron";
contextBridge.exposeInMainWorld("glance", {
  saveImage: (dataUrl: string, name: string) => ipcRenderer.invoke("save-image", dataUrl, name) as Promise<string | null>,
});
