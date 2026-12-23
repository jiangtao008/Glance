/**
 * 前端入口
 */
import "./devtoolsFlag"; // 须为第一个导入
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";

if (navigator.userAgent.includes("Electron") && /Mac/.test(navigator.platform)) document.documentElement.dataset.shell = "electron-mac";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
