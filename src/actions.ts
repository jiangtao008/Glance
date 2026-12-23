/**
 * 统一处理 Renderer 的 onAction 回调（画布与内置对话共用）
 */
import type { LibraryActionEvent } from "@openuidev/react-lang";
import type { library } from "./library";

export type UIEvent = LibraryActionEvent<typeof library>;

export interface ActionDeps {
  toast: (text: string, level?: string) => void;
  record: (type: string, detail: string) => void;
  /** @ToAssistant：画布里是转交给 Agent，对话里是继续发消息 */
  onAssistant: (message: string, context?: unknown) => void;
}

export function makeActionHandler({ toast, record, onAssistant }: ActionDeps) {
  return (event: UIEvent) => {
    record(event.type, JSON.stringify({ message: event.humanFriendlyMessage, params: event.params }));
    switch (event.type) {
      case "Notify":
        toast(event.params.message, event.params.level);
        break;
      case "open_url":
        window.open(String(event.params.url), "_blank", "noopener");
        break;
      case "continue_conversation":
        onAssistant(event.humanFriendlyMessage, event.params?.context);
        break;
    }
  };
}
