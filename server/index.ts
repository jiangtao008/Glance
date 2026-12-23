/**
 * 浏览器开发模式的独立入口（Electron 模式下由 electron/main.ts 内嵌启动 Bridge）。
 */
import "dotenv/config";
import { join } from "node:path";
import { createBridge } from "./bridge.ts";

const PORT = Number(process.env.PORT ?? 8787);
const bridge = createBridge({ staticDir: join(process.cwd(), "dist"), mcpScript: join(process.cwd(), "dist-electron", "mcp-stdio.mjs") });
bridge.start(PORT).then(
  () => console.log(`[bridge] http://127.0.0.1:${PORT}`),
  (err) => {
    console.error("[bridge] failed to start:", err.message);
    process.exit(1);
  },
);
