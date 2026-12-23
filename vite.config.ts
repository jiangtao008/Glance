import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// /api 转发到本地 Express 服务，浏览器永远拿不到 API Key
export default defineConfig({
  plugins: [react()],
  server: { proxy: { "/api": "http://localhost:8787" } },
});
