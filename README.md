# Glance（一瞥）

始终悬浮置顶的 Electron 小窗：接收 Kiro 等 Agent 通过本地 MCP 发来的 OpenUI Lang 并实时渲染；也内置可展开的对话，直接调用已配置的模型生成界面。基于 [OpenUI](https://github.com/thesysdev/openui)（`@openuidev/react-lang` / `@openuidev/lang-core`）。

```
Kiro ──stdio──> mcp-stdio (render_ui) ──HTTP──> Bridge(Electron 内) ──SSE──> 窗口渲染
                                                   ▲ 接收开关（关闭时丢弃，并告知 Agent）
```

## 运行

```bash
npm install
npm run electron:dev   # 开发：Vite + Electron
npm run electron       # 构建后以生产模式运行
npm run dev            # 仅浏览器模式（Bridge 在 8787，页面在 5173）
```

## 接入 Kiro

1. 设置 → Agent 接入，复制 MCP 配置，加入 Kiro 的 `mcp.json`（`npm run build:mcp` 生成 `dist-electron/mcp-stdio.mjs`，`electron:dev` 已包含）。
2. 把设置页里的建议规则加入 Kiro 的 steering。
3. 在窗口顶部打开「接收 Agent 内容」。

MCP 工具：

| 工具 | 作用 |
| --- | --- |
| `get_openui_syntax` | 返回 OpenUI Lang 语法和组件列表（由 `generateSystemPrompt` 生成） |
| `render_ui` | 提交 OpenUI Lang。开关关闭返回 Ignored；校验失败返回具体错误供 Agent 修正 |
| `get_ui_actions` | 读取用户在窗口里点击 `@ToAssistant` 等产生的事件 |

## 设置

- 模型：OpenAI 兼容（OpenAI、DeepSeek、通义、智谱、Moonshot、SiliconFlow、OpenRouter、Groq、Mistral、xAI、Ollama、自定义）+ Anthropic、Gemini 原生协议；可拉取模型列表、测试连接。
- 外观：语言（界面和模型回复）、浅/深/跟随系统、四种主题色。
- API Key：Electron 下用系统 `safeStorage` 加密保存，页面只能看到脱敏提示；浏览器模式为 0600 文件明文。首次运行会把 `.env` 里的 `OPENAI_*` 迁移进设置。

## 目录

| 路径 | 作用 |
| --- | --- |
| `src/library.tsx` | 组件库：Stack / Card / Metric / Chart / DataTable，自定义 Action `@Notify` |
| `src/promptOptions.ts`、`server/prompt.ts` | Prompt 规则与生成（chat / agent 两种场景） |
| `server/bridge.ts` | HTTP + SSE：推送、开关、设置、模型列表、内置对话 |
| `server/providers.ts` | 多 Provider 流式适配 |
| `server/extract.ts` | 识别 OpenUI Lang 并用库的 schema 校验 |
| `mcp/stdio.ts` | 本地 MCP 服务，转发到 Bridge |
| `electron/main.ts` | 主进程：内嵌 Bridge、safeStorage、外链走系统浏览器 |

Bridge 只监听 `127.0.0.1` 并校验 Host 头。接收开关默认关闭，重启后也恢复为关闭。

## 致谢

本项目基于 [OpenUI](https://github.com/thesysdev/openui)（MIT License）开发，通过 npm 引入以下包，未修改其源码：

| 包 | 用途 |
| --- | --- |
| `@openuidev/lang-core` | OpenUI Lang 解析与校验 |
| `@openuidev/react-lang` | React 渲染层 |
| `@openuidev/devtools` | 调试工具 |
| `@openuidev/cli` | `npm run generate` 从 `src/library.tsx` 生成系统提示词 |
