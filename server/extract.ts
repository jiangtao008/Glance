/**
 * 从任意文本里识别 OpenUI Lang，并用库的 JSON Schema 做服务端校验。
 */
import { createParser } from "@openuidev/lang-core";
import spec from "./generated/system-prompt.spec.json" with { type: "json" };

const parser = createParser((spec as any).schema, (spec as any).root);

const ROOT_LINE = /^\s*root\s*=/m;

/** 优先取 ```openui 代码块，其次任意含 root= 的代码块，最后从 root= 行起取到文本末尾 */
export function extractOpenUI(text: string): string | null {
  const fences = [...text.matchAll(/```([\w-]*)[^\n]*\n([\s\S]*?)```/g)];
  const tagged = fences.find((m) => /^openui/i.test(m[1]));
  if (tagged) return tagged[2].trim();
  const anyFence = fences.find((m) => ROOT_LINE.test(m[2]));
  if (anyFence) return anyFence[2].trim();
  const m = ROOT_LINE.exec(text);
  return m ? text.slice(m.index).trim() : null;
}

export interface Validation {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

export function validateOpenUI(code: string): Validation {
  try {
    const r = parser.parse(code);
    const errors: string[] = [];
    const warnings: string[] = [];
    if (!r.root) errors.push("No usable root statement. Start with: root = Stack([...])");
    for (const e of r.meta.errors) {
      const line = `${e.statementId ? `"${e.statementId}": ` : ""}${e.message}`;
      (e.severity === "warning" || e.code === "excess-args" ? warnings : errors).push(line);
    }
    if (r.meta.unresolved.length) errors.push(`Undefined references: ${r.meta.unresolved.join(", ")}`);
    return { ok: errors.length === 0, errors, warnings };
  } catch (err) {
    return { ok: false, errors: [`Parse failed: ${(err as Error).message}`], warnings: [] };
  }
}
