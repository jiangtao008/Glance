/**
 * 用 @openuidev/lang-core 的 generateSystemPrompt + 组件库 spec 生成 System Prompt。
 * chat  : 内置对话，模型直接输出 OpenUI Lang
 * agent : 外部 Agent（如 Kiro），通过 MCP 的 render_ui 工具提交 OpenUI Lang
 */
import { generateSystemPrompt, type LibrarySpec } from "@openuidev/lang-core";
import spec from "./generated/system-prompt.spec.json" with { type: "json" };
import { promptOptions } from "../src/promptOptions.ts";

export type PromptMode = "chat" | "agent";

const LANG_NAME = { zh: "Simplified Chinese", en: "English" } as const;

export function buildSystemPrompt(mode: PromptMode, language?: "zh" | "en"): string {
  const preamble =
    mode === "agent"
      ? "You write OpenUI Lang programs that are passed to the render_ui tool to be shown in a visual window. The tool argument must contain ONLY OpenUI Lang (no prose, no markdown fences). Use only the components listed below."
      : "You are a data dashboard assistant. Always answer with OpenUI Lang using only the components listed below. Never wrap the output in markdown fences.";

  const rules = [...(promptOptions.additionalRules ?? [])];
  if (language) rules.push(`Write all user-visible text in ${LANG_NAME[language]}.`);
  if (mode === "chat") {
    rules.push(
      "The user message may contain a [Current UI] block (the program on screen), an [Earlier requests] block and a [Request] block. When [Current UI] is present, apply the request to it: output the COMPLETE updated program (every statement, starting with root =), changing only what the request needs. Output only OpenUI Lang, no explanations.",
    );
  }
  if (mode === "agent") {
    rules.push("When a user clicks a @ToAssistant button in the window, the message is queued; read it with the get_ui_actions tool.");
  }

  return generateSystemPrompt({
    library: spec as unknown as LibrarySpec,
    promptOptions: { ...promptOptions, preamble, additionalRules: rules },
  });
}
