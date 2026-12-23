/**
 * System Prompt 的附加配置（规则 / 示例），不依赖 React，服务端使用。
 * preamble 由 server/prompt.ts 按场景（内置对话 / 外部 Agent）动态生成。
 */
import type { SystemPromptOptions } from "@openuidev/lang-core";

export const promptOptions: SystemPromptOptions = {
  additionalRules: [
    "Define each child component as its own statement so the UI streams progressively.",
    "Use realistic, internally consistent data. Never invent data that the user or tools provided differently.",
    "Do not add follow-up, next-step or suggestion cards/buttons; show only the requested result.",
    "Do not add export, download, save or share buttons; the app itself provides image export.",
    'Use @Notify("message", "success") for purely local feedback such as "Saved".',
  ],
  examples: [
    `root = Stack([kpis, trendCard, tableCard])
kpis = Stack([m1, m2, m3], "row")
m1 = Metric("Revenue", "$1.2M", "+12%", "up", @ToAssistant("Explain revenue growth"))
m2 = Metric("Orders", "8,420", "+5%", "up")
m3 = Metric("Churn", "2.1%", "-0.3%", "down")
trendCard = Card("Monthly revenue", null, [trend])
trend = Chart("line", ["Jan", "Feb", "Mar"], [{name: "Revenue", values: [320, 380, 450]}], "Revenue (k$)")
tableCard = Card("Top products", "Click a row for details.", [table])
table = DataTable(["Product", "Sales"], [["Alpha", 120], ["Beta", 95]], true)`,
  ],
};
