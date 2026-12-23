/**
 * 关闭 @openuidev/react-lang 在开发模式下的 OpenUI Inspect 自动挂载，
 * 改由设置项控制（见 App.tsx 中的 <OpenUIDevtools />）。
 * 必须在 react-lang 之前被导入：react-lang 求值时同步检查这个全局标记。
 */
(globalThis as Record<symbol, unknown>)[Symbol.for("openui.devtools.autoMount")] = true;
export {};
