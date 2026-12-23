/**
 * 画布：渲染当前界面；对话生成时显示流式草稿；无内容时显示引导。
 * 卡片下方固定提供「导出图片」，导出范围为全部卡片（不含标题）。
 */
import { useRef, useState } from "react";
import { Renderer, type OpenUIError } from "@openuidev/react-lang";
import { exportNodeAsPng } from "./exportImage";
import { useToast } from "./ui";
import type { HistoryItem } from "./api";
import { useT } from "./i18n";
import { library } from "./library";
import type { UIEvent } from "./actions";
import type { Draft } from "./useChat";

export function Canvas({
  item,
  draft,
  enabled,
  showRaw,
  onAction,
}: {
  item: HistoryItem | null;
  draft: Draft | null;
  enabled: boolean;
  showRaw: boolean;
  onAction: (e: UIEvent) => void;
}) {
  const t = useT();
  const toast = useToast();
  const cardsRef = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState(false);
  const onError = (errors: OpenUIError[]) => {
    const real = errors.filter((e) => e.severity !== "warning");
    if (real.length) console.warn("[openui] errors", real);
  };

  // 草稿还没出任何内容时，继续显示旧界面并盖一层进度条，避免画布闪空
  const showDraft = !!draft && draft.code.trim().length > 0;

  if (!item && !showDraft) {
    return (
      <div className="empty-stage">
        <div className={`orb ${enabled || draft ? "live" : ""}`} />
        <h2>{t.emptyTitle}</h2>
        <p>{enabled ? t.emptyOn : t.emptyOff}</p>
        <p className="muted">{t.emptyConfig}</p>
        {draft && <div className="progress" />}
      </div>
    );
  }

  const code = showDraft ? draft!.code : item!.code;
  const title = showDraft ? `${t.generating} ${draft!.title}` : item!.title;
  const onExport = async () => {
    if (!cardsRef.current || exporting) return;
    setExporting(true);
    try {
      const r = await exportNodeAsPng(cardsRef.current, item!.title);
      if (r.kind === "saved") toast(`${t.exportSaved}${r.path}`, "success");
      else if (r.kind === "downloaded") toast(`${t.exportDownloaded}${r.name}`, "success");
    } catch (err) {
      console.warn("[export] failed", err);
      toast(t.exportFailed, "warning");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="canvas" key={showDraft ? "draft" : item!.id}>
      {draft && <div className="progress" />}
      <div className="canvas-title">{title}</div>
      <div className="export-area" ref={cardsRef}>
        <Renderer library={library} response={code} isStreaming={showDraft} onAction={onAction} onError={onError} />
      </div>
      {!draft && (
        <div className="canvas-footer">
          <button type="button" className="btn" onClick={onExport} disabled={exporting}>
            {exporting ? t.exporting : t.exportImage}
          </button>
        </div>
      )}
      {showRaw && <pre className="raw">{code}</pre>}
    </div>
  );
}
