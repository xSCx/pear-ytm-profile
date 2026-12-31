import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { patchAsar, readAsarFile, readAsarHeader } from "../patches/asar-lib.mjs";
import {
  CUSTOM_EQ_PRESETS,
  findEqualizerMainEntry,
  PROFILE_PATCH_MARKER,
  transformMainEqualizerCode,
  transformRendererEqualizerCode,
} from "../patches/equalizer.mjs";
import { transformRendererPlayerControlsCode } from "../patches/player-controls.mjs";
import { transformRendererSyncedLyricsCode } from "../patches/synced-lyrics.mjs";
import {
  detectPaths,
  isAppRunning,
  launchApp,
  quitAppGracefully,
  updateMacAsarIntegrityAndSign,
} from "./platform.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const PROFILE_DIR = path.join(ROOT_DIR, "profile");
const TEMPLATE_CONFIG_PATH = path.join(PROFILE_DIR, "config.template.json");
const CUSTOM_CSS_SOURCE_PATH = path.join(PROFILE_DIR, "synced-lyrics-custom.css");
const BACKUP_DIR = path.join(ROOT_DIR, "backups");
const MANIFEST_PATH = path.join(BACKUP_DIR, "manifest.json");

const SUPPORTED_APP_VERSION = "3.12.1";
const BRIDGE_PATCH_MARKER = "/* YTM_DESKTOP_BRIDGE_PATCHED */";
const CUSTOM_CSS_FILENAME = "synced-lyrics-custom.css";

function parseArgs(argv) {
  const getVal = (flag) => {
    const idx = argv.indexOf(flag);
    return idx !== -1 && argv[idx + 1] && !argv[idx + 1].startsWith("--") ? argv[idx + 1] : null;
  };
  return {
    help: argv.includes("--help") || argv.includes("-h"),
    restart: argv.includes("--restart"),
    configOnly: argv.includes("--config-only"),
    noEq: argv.includes("--no-eq"),
    noLyricsPatch: argv.includes("--no-lyrics-patch"),
    noPrevPatch: argv.includes("--no-prev-patch"),
    noLikeToastPatch: argv.includes("--no-like-toast-patch"),
    resetEqPreset: argv.includes("--reset-eq-preset"),
    appPath: getVal("--app"),
    asarPath: getVal("--asar"),
    baseAsarPath: getVal("--base-asar"),
    configDir: getVal("--config-dir"),
  };
}

function printHelp() {
  console.log(`用法: node scripts/apply.mjs [选项]

选项:
  --restart             自动退出并重启 YouTube Music
  --config-only         仅同步自定义 CSS 与 config.json，不修改 app.asar
  --no-eq               不打 EQ 补丁（仍同步配置与歌词修复）
  --no-lyrics-patch     不打 synced-lyrics 补丁
  --no-prev-patch       不改上一曲按钮单击直切行为
  --no-like-toast-patch 不隐藏点赞/取消点赞后的提示条
  --reset-eq-preset     强制将 EQ 预设重置为模板默认（否则保留本机当前所选预设）
  --app <路径>          手动指定应用目录（macOS .app 或 Windows 安装目录）
  --asar <路径>         手动指定 app.asar 路径（适合 Windows Portable 版）
  --base-asar <路径>    指定未打补丁的原始 app.asar 作为基底
  --config-dir <路径>   手动指定客户端配置目录
  -h, --help            显示帮助`);
}

function sha256File(filePath) {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

function formatStamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

function deepMerge(target, source) {
  const out = isPlainObject(target) ? structuredClone(target) : {};
  for (const [k, v] of Object.entries(source || {})) {
    if (isPlainObject(v) && isPlainObject(out[k])) {
      out[k] = deepMerge(out[k], v);
    } else {
      out[k] = structuredClone(v);
    }
  }
  return out;
}

function deleteNestedKey(obj, dottedKey) {
  const parts = dottedKey.split(".").filter(Boolean);
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!isPlainObject(cur?.[parts[i]])) return;
    cur = cur[parts[i]];
  }
  if (isPlainObject(cur)) {
    delete cur[parts[parts.length - 1]];
  }
}

export function mergeProfileConfig(existingConfig, templateConfig, installedCssPath, opts = {}) {
  const next = deepMerge(existingConfig || {}, {
    options: templateConfig.options || {},
    plugins: templateConfig.plugins || {},
  });

  // Remove explicitly cleared keys (e.g., plugins.synced-lyrics.preferredProvider)
  for (const dotted of templateConfig.removeKeys || []) {
    deleteNestedKey(next, dotted);
  }

  // Keep user's currently active custom AirPods EQ preset unless --reset-eq-preset is set
  const presetIds = CUSTOM_EQ_PRESETS.map((p) => p.id);
  const existingPresets = existingConfig?.plugins?.equalizer?.presets || {};
  const existingActive = presetIds.find((id) => Boolean(existingPresets[id]));
  if (next.plugins?.equalizer) {
    if (!opts.resetEqPreset && existingActive) {
      next.plugins.equalizer.presets = Object.fromEntries(
        presetIds.map((id) => [id, id === existingActive])
      );
    } else {
      next.plugins.equalizer.presets = structuredClone(
        templateConfig.plugins?.equalizer?.presets || {}
      );
    }
  }

  // Replace any stale synced-lyrics-custom.css path (from another OS/user) with this machine's path
  const prevThemes = Array.isArray(existingConfig?.options?.themes)
    ? existingConfig.options.themes
    : [];
  const filteredThemes = prevThemes.filter(
    (p) => typeof p === "string" && !p.replace(/\\/g, "/").endsWith(`/${CUSTOM_CSS_FILENAME}`) && p !== CUSTOM_CSS_FILENAME
  );
  next.options = next.options || {};
  next.options.themes = [...filteredThemes, installedCssPath];

  return next;
}

export function readAsarAppVersion(asarPath) {
  try {
    const pkg = JSON.parse(readAsarFile(asarPath, "package.json").toString("utf8"));
    return pkg?.version || "unknown";
  } catch {
    return "unknown";
  }
}

export function buildPatchedAsarFiles(baseAsarPath, opts = {}) {
  const applyEq = opts.noEq !== true;
  const applyLyrics = opts.noLyricsPatch !== true;
  const applyPrev = opts.noPrevPatch !== true;
  const applyLikeToast = opts.noLikeToastPatch !== true;

  const baseHeaderInfo = readAsarHeader(baseAsarPath);
  const replacements = new Map();

  if (applyEq) {
    const eqMainRelPath = findEqualizerMainEntry(baseHeaderInfo.header);
    const origEqMainCode = readAsarFile(baseAsarPath, eqMainRelPath).toString("utf8");
    const patchedEqMainCode = transformMainEqualizerCode(origEqMainCode);
    replacements.set(eqMainRelPath, Buffer.from(patchedEqMainCode, "utf8"));
  }

  const rendererRelPath = "dist/renderer/youtube-music.iife.js";
  let rendererCode = readAsarFile(baseAsarPath, rendererRelPath).toString("utf8");
  let rendererChanged = false;

  if (applyEq) {
    rendererCode = transformRendererEqualizerCode(rendererCode);
    rendererChanged = true;
  }
  if (applyLyrics) {
    rendererCode = transformRendererSyncedLyricsCode(rendererCode);
    rendererChanged = true;
  }
  if (applyPrev || applyLikeToast) {
    rendererCode = transformRendererPlayerControlsCode(rendererCode, {
      singleClickPrevious: applyPrev,
      suppressLikeToast: applyLikeToast,
    });
    rendererChanged = true;
  }

  if (rendererChanged) {
    // Syntax check final renderer bundle before writing into app.asar
    new vm.Script(rendererCode, { filename: "youtube-music.iife.js" });
    replacements.set(rendererRelPath, Buffer.from(rendererCode, "utf8"));
  }

  return replacements;
}

function loadManifest() {
  if (!fs.existsSync(MANIFEST_PATH)) return null;
  try {
    return JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
  } catch {
    return null;
  }
}

function installProfileFiles(paths, opts, backupDir) {
  fs.mkdirSync(paths.configDir, { recursive: true });
  const installedCssPath = path.join(paths.configDir, CUSTOM_CSS_FILENAME);
  fs.copyFileSync(CUSTOM_CSS_SOURCE_PATH, installedCssPath);

  const template = JSON.parse(fs.readFileSync(TEMPLATE_CONFIG_PATH, "utf8"));
  let existing = {};
  let cfgBackup = null;
  if (fs.existsSync(paths.configPath)) {
    fs.mkdirSync(backupDir, { recursive: true });
    cfgBackup = path.join(backupDir, `config.json.bak.${formatStamp()}`);
    fs.copyFileSync(paths.configPath, cfgBackup);
    existing = JSON.parse(fs.readFileSync(paths.configPath, "utf8"));
  }

  const merged = mergeProfileConfig(existing, template, installedCssPath, opts);
  fs.writeFileSync(paths.configPath, JSON.stringify(merged, null, "\t"), "utf8");

  return { installedCssPath, cfgBackup, configPath: paths.configPath };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  const paths = detectPaths(opts);
  console.log(`平台: ${paths.platform}`);
  console.log(`配置目录: ${paths.configDir}`);
  if (!opts.configOnly) {
    console.log(`目标 app.asar: ${paths.asarPath}`);
  }

  const wasRunning = isAppRunning(paths);
  if (wasRunning && !opts.restart) {
    throw new Error(
      "检测到 YouTube Music 正在运行。请先完全退出（含托盘图标），或改用 `npm run apply:restart` 自动重启。"
    );
  }
  if (wasRunning && opts.restart) {
    await quitAppGracefully(paths);
  }

  fs.mkdirSync(BACKUP_DIR, { recursive: true });

  // 1. Always sync CSS + merged config.json
  const profileResult = installProfileFiles(paths, opts, BACKUP_DIR);
  console.log(`已安装自定义歌词样式: ${profileResult.installedCssPath}`);
  console.log(`已合并客户端配置: ${profileResult.configPath}`);
  if (profileResult.cfgBackup) {
    console.log(`已备份原配置: ${profileResult.cfgBackup}`);
  }

  // 2. Patch app.asar unless --config-only
  if (
    !opts.configOnly &&
    !(opts.noEq && opts.noLyricsPatch && opts.noPrevPatch && opts.noLikeToastPatch)
  ) {
    if (!fs.existsSync(paths.asarPath)) {
      throw new Error(
        `未找到 app.asar (${paths.asarPath})。请先安装 Pear Desktop ${SUPPORTED_APP_VERSION}，或通过 --asar <路径> 手动指定。`
      );
    }

    const liveHeaderInfo = readAsarHeader(paths.asarPath);
    const liveEqRelPath = findEqualizerMainEntry(liveHeaderInfo.header);
    const liveEqCode = readAsarFile(paths.asarPath, liveEqRelPath).toString("utf8");
    const liveRendererCode = readAsarFile(
      paths.asarPath,
      "dist/renderer/youtube-music.iife.js"
    ).toString("utf8");

    const hasBridgePatch =
      liveEqCode.includes(BRIDGE_PATCH_MARKER) || liveRendererCode.includes(BRIDGE_PATCH_MARKER);
    const hasProfilePatch =
      liveEqCode.includes(PROFILE_PATCH_MARKER) ||
      liveRendererCode.includes("__ytmSyncedLyricsPatch") ||
      liveRendererCode.includes("__ytmPreviousTrackPatch") ||
      liveRendererCode.includes("__ytmLikeToastPatch");

    let manifest = loadManifest();
    let baseAsarPath = opts.baseAsarPath || null;

    if (!baseAsarPath) {
      if (hasBridgePatch && !manifest?.originalAsarPath) {
        throw new Error(
          "检测到当前 app.asar 已打过 youtube-music-bridge 补丁。为避免覆盖本地歌单桥接，已安全中止；如确需用本仓库覆盖，请先恢复原版或传入 --base-asar <原版路径>。"
        );
      }

      if (!hasProfilePatch && !hasBridgePatch) {
        const stamp = formatStamp();
        const origAsarBackup = path.join(BACKUP_DIR, `app.asar.orig.${stamp}`);
        fs.copyFileSync(paths.asarPath, origAsarBackup);

        let origPlistBackup = null;
        if (paths.infoPlistPath && fs.existsSync(paths.infoPlistPath)) {
          origPlistBackup = path.join(BACKUP_DIR, `Info.plist.orig.${stamp}`);
          fs.copyFileSync(paths.infoPlistPath, origPlistBackup);
        }

        const appVersion = readAsarAppVersion(origAsarBackup);
        manifest = {
          platform: paths.platform,
          appVersion,
          targetAsarPath: paths.asarPath,
          targetInfoPlistPath: paths.infoPlistPath,
          originalAsarPath: origAsarBackup,
          originalInfoPlistPath: origPlistBackup,
          originalAsarSha256: sha256File(origAsarBackup),
          backedUpAt: new Date().toISOString(),
        };
        fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + "\n", "utf8");
        baseAsarPath = origAsarBackup;
        console.log(`已备份原版 app.asar (v${appVersion}) -> ${origAsarBackup}`);
      } else {
        if (!manifest?.originalAsarPath || !fs.existsSync(manifest.originalAsarPath)) {
          throw new Error(
            `当前 app.asar 已打过补丁，但找不到原版备份 (${manifest?.originalAsarPath || "无记录"})。请重装原版 Pear Desktop 或传入 --base-asar。`
          );
        }
        baseAsarPath = manifest.originalAsarPath;
        console.log(`检测到已打过本仓库补丁，基于原版备份重新构建 -> ${baseAsarPath}`);
      }
    }

    const appVersion = readAsarAppVersion(baseAsarPath);
    if (appVersion !== SUPPORTED_APP_VERSION) {
      console.warn(
        `警告: 当前 Pear Desktop 版本为 ${appVersion}（已验证版本为 ${SUPPORTED_APP_VERSION}），将尝试匹配补丁锚点...`
      );
    }

    const replacements = buildPatchedAsarFiles(baseAsarPath, opts);
    const tmpAsarPath = path.join(BACKUP_DIR, `.app.asar.patched.${Date.now()}.tmp`);
    const packResult = patchAsar(baseAsarPath, tmpAsarPath, replacements);
    fs.copyFileSync(tmpAsarPath, paths.asarPath);
    fs.unlinkSync(tmpAsarPath);

    const appliedList = [
      !opts.noEq ? "EQ(串联Parametric+AirPods 4预设)" : null,
      !opts.noLyricsPatch ? "synced-lyrics(YTMusic直连+LRCLib原生语种+首句定位)" : null,
      !opts.noPrevPatch ? "player-controls(上一曲单击直切)" : null,
      !opts.noLikeToastPatch ? "like-toast(隐藏点赞/取消点赞提示条)" : null,
    ]
      .filter(Boolean)
      .join(" + ");
    console.log(
      `已写入补丁 [${appliedList}]，共 ${packResult.totalPackedFiles} 个打包文件，header SHA256=${packResult.headerHash.slice(0, 12)}...`
    );

    if (paths.platform === "darwin") {
      const macSign = updateMacAsarIntegrityAndSign(paths, packResult.headerHash);
      console.log(`macOS Info.plist ElectronAsarIntegrity: ${macSign.plistStatus}`);
      if (macSign.signed) {
        console.log("macOS ad-hoc 重签名并校验通过。");
      }
    }

    if (manifest) {
      manifest.lastPatchedAt = new Date().toISOString();
      manifest.patchedAsarSha256 = sha256File(paths.asarPath);
      manifest.patchedHeaderHash = packResult.headerHash;
      manifest.targetAsarPath = paths.asarPath;
      fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + "\n", "utf8");
    }
  }

  if (opts.restart) {
    console.log("正在重新启动 YouTube Music ...");
    launchApp(paths);
  } else {
    console.log("全部改动已写入磁盘，手动重启 YouTube Music 后生效。");
  }
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main().catch((err) => {
    console.error("应用个性化配置失败:", err.message || err);
    process.exit(1);
  });
}
