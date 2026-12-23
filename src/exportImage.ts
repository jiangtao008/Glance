/**
 * 画布导出为 PNG：
 *  - Electron：通过 preload 暴露的 glance.saveImage 弹出系统保存对话框，返回保存路径
 *  - 浏览器：触发下载，文件进入浏览器的下载目录
 */
import { toPng } from "html-to-image";
declare global {
  interface Window {
    glance?: { saveImage: (dataUrl: string, name: string) => Promise<string | null> };
  }
}
export type ExportResult = { kind: "saved"; path: string } | { kind: "downloaded"; name: string } | { kind: "canceled" };
const safeName = (s: string) => s.replace(/[\\/:*?"<>|\r\n]+/g, "_").trim().slice(0, 80) || "glance";
const stamp = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};
export async function exportNodeAsPng(node: HTMLElement, title: string): Promise<ExportResult> {
  const bg = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim() || "#ffffff";
  // 截图期间关闭入场动画，否则克隆节点可能停在透明的首帧
  node.classList.add("exporting");
  let dataUrl: string;
  try {
    dataUrl = await toPng(node, { backgroundColor: bg, pixelRatio: 2, cacheBust: true });
  } finally {
    node.classList.remove("exporting");
  }
  const name = `${safeName(title)}-${stamp()}`;
  if (window.glance?.saveImage) {
    const path = await window.glance.saveImage(dataUrl, name);
    return path ? { kind: "saved", path } : { kind: "canceled" };
  }
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = `${name}.png`;
  a.click();
  return { kind: "downloaded", name: a.download };
}
