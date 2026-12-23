/**
 * 开发期品牌化：把 node_modules 里的 Electron.app 复制为 .glance/Glance.app，
 * 改掉 Dock / 菜单栏显示的名字和图标，再做 ad-hoc 重签名。
 * Electron 版本或图标变化时自动重建，否则跳过。仅 macOS。
 */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, readFileSync, rmSync, statSync, writeFileSync, copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

if (process.platform !== "darwin") process.exit(0);

const root = process.cwd();
const require = createRequire(import.meta.url);
const electronVersion = require("electron/package.json").version;
const src = join(root, "node_modules/electron/dist/Electron.app");
const outDir = join(root, ".glance");
const app = join(outDir, "Glance.app");
const icon = join(root, "assets/icon.icns");
const stamp = join(outDir, "stamp.json");
const want = JSON.stringify({ electronVersion, icon: statSync(icon).mtimeMs });

if (existsSync(app) && existsSync(stamp) && readFileSync(stamp, "utf8") === want) process.exit(0);

console.log("[brand] building .glance/Glance.app …");
rmSync(app, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
// cpSync 会保留符号链接（Framework 内部依赖它）
cpSync(src, app, { recursive: true, verbatimSymlinks: true });

const plist = join(app, "Contents/Info.plist");
const set = (key, value) => execFileSync("/usr/libexec/PlistBuddy", ["-c", `Set :${key} ${value}`, plist]);
set("CFBundleName", "Glance");
set("CFBundleDisplayName", "Glance");
set("CFBundleIdentifier", "dev.glance.app");
copyFileSync(icon, join(app, "Contents/Resources/electron.icns"));

execFileSync("codesign", ["--force", "--deep", "--sign", "-", app], { stdio: "ignore" });
writeFileSync(stamp, want);
console.log("[brand] done");
