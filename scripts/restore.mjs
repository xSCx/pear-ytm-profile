import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { detectPaths, isAppRunning, launchApp, quitAppGracefully } from "./platform.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const BACKUP_DIR = path.join(ROOT_DIR, "backups");
const MANIFEST_PATH = path.join(BACKUP_DIR, "manifest.json");

function parseArgs(argv) {
  const getVal = (flag) => {
    const idx = argv.indexOf(flag);
    return idx !== -1 && argv[idx + 1] && !argv[idx + 1].startsWith("--") ? argv[idx + 1] : null;
  };
  return {
    restart: argv.includes("--restart"),
    restoreConfig: argv.includes("--with-config"),
    appPath: getVal("--app"),
    asarPath: getVal("--asar"),
    configDir: getVal("--config-dir"),
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(MANIFEST_PATH)) {
    throw new Error(`未找到备份清单 (${MANIFEST_PATH})，无法自动恢复。`);
  }

  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
  const paths = detectPaths({
    appPath: opts.appPath,
    asarPath: opts.asarPath || manifest.targetAsarPath,
    configDir: opts.configDir,
  });

  if (!manifest.originalAsarPath || !fs.existsSync(manifest.originalAsarPath)) {
    throw new Error(`找不到原版 app.asar 备份: ${manifest.originalAsarPath || "无"}`);
  }

  const wasRunning = isAppRunning(paths);
  if (wasRunning && !opts.restart) {
    throw new Error("检测到 YouTube Music 正在运行，请先关闭或使用 `npm run restore:restart`。");
  }
  if (wasRunning && opts.restart) {
    await quitAppGracefully(paths);
  }

  fs.copyFileSync(manifest.originalAsarPath, paths.asarPath);
  console.log(`已恢复原版 app.asar -> ${paths.asarPath}`);

  if (
    paths.platform === "darwin" &&
    manifest.originalInfoPlistPath &&
    fs.existsSync(manifest.originalInfoPlistPath) &&
    paths.infoPlistPath
  ) {
    fs.copyFileSync(manifest.originalInfoPlistPath, paths.infoPlistPath);
    console.log(`已恢复原版 Info.plist -> ${paths.infoPlistPath}`);
    execFileSync("codesign", ["--force", "--sign", "-", paths.appPath], { stdio: "inherit" });
    execFileSync("codesign", ["--verify", "--verbose=2", paths.appPath], { stdio: "inherit" });
  }

  if (opts.restoreConfig) {
    const backups = fs
      .readdirSync(BACKUP_DIR)
      .filter((f) => f.startsWith("config.json.bak."))
      .sort();
    if (backups.length > 0) {
      const oldest = path.join(BACKUP_DIR, backups[0]);
      fs.copyFileSync(oldest, paths.configPath);
      console.log(`已恢复初始 config.json (${backups[0]}) -> ${paths.configPath}`);
    }
  }

  if (opts.restart) {
    console.log("正在重新启动 YouTube Music ...");
    launchApp(paths);
  }
}

main().catch((err) => {
  console.error("恢复失败:", err.message || err);
  process.exit(1);
});
