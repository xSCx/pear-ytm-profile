import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { patchAsar, readAsarFile, readAsarHeader } from "../patches/asar-lib.mjs";
import { findEqualizerMainEntry, PROFILE_PATCH_MARKER } from "../patches/equalizer.mjs";
import { buildPatchedAsarFiles, mergeProfileConfig, readAsarAppVersion } from "./apply.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const TEMPLATE = JSON.parse(
  fs.readFileSync(path.join(ROOT_DIR, "profile", "config.template.json"), "utf8")
);

function testConfigMerge() {
  // 1. Fresh Windows install (no existing config)
  const winCss = "C:\\Users\\Alice\\AppData\\Roaming\\YouTube Music\\synced-lyrics-custom.css";
  const freshWin = mergeProfileConfig({}, TEMPLATE, winCss);
  assert.equal(freshWin.options.autoUpdates, false);
  assert.equal(freshWin.options.language, "zh-CN");
  assert.deepEqual(freshWin.options.themes, [winCss]);
  assert.equal("preferredProvider" in freshWin.plugins["synced-lyrics"], false);
  assert.equal(freshWin.plugins.equalizer.presets["airpods4-warm-neutral"], true);
  assert.equal("api-server" in freshWin.plugins, false);

  // 2. Existing Mac config migrating to Windows: removes stale Mac CSS path, clears preferredProvider,
  //    preserves window size, url, savedVolume, custom active AirPods EQ preset, and other themes
  const existing = {
    url: "https://music.youtube.com/watch?v=test",
    "window-size": { width: 1200, height: 800 },
    options: {
      themes: [
        "/Users/olduser/Library/Application Support/YouTube Music/synced-lyrics-custom.css",
        "C:\\custom\\extra.css",
      ],
    },
    plugins: {
      "synced-lyrics": {
        enabled: true,
        preferredProvider: "LRCLib",
      },
      equalizer: {
        enabled: true,
        presets: {
          "airpods4-warm-neutral": false,
          "airpods4-lounge-warm": true,
        },
      },
      "precise-volume": {
        savedVolume: 65,
      },
    },
  };

  const merged = mergeProfileConfig(existing, TEMPLATE, winCss);
  assert.equal(merged.url, "https://music.youtube.com/watch?v=test");
  assert.deepEqual(merged["window-size"], { width: 1200, height: 800 });
  assert.equal(merged.plugins["precise-volume"].savedVolume, 65);
  assert.equal("preferredProvider" in merged.plugins["synced-lyrics"], false);
  assert.equal(merged.plugins.equalizer.presets["airpods4-lounge-warm"], true);
  assert.equal(merged.plugins.equalizer.presets["airpods4-warm-neutral"], false);
  assert.deepEqual(merged.options.themes, ["C:\\custom\\extra.css", winCss]);

  // 3. Reset EQ preset flag overrides active preset back to template default
  const mergedReset = mergeProfileConfig(existing, TEMPLATE, winCss, { resetEqPreset: true });
  assert.equal(mergedReset.plugins.equalizer.presets["airpods4-warm-neutral"], true);
  assert.equal(mergedReset.plugins.equalizer.presets["airpods4-lounge-warm"], false);

  console.log("[PASS] config.json 跨平台深合并、去旧路径与预设保留测试通过");
}

function testAsarPatchOnTempCopy() {
  const candidateOriginals = [
    process.env.PEAR_TEST_ASAR,
    path.join(os.homedir(), "youtube-music-bridge", "backups", "app.asar.orig.20261215-190712"),
    path.join(ROOT_DIR, "backups", "app.asar.orig"),
  ].filter(Boolean);

  const origAsar = candidateOriginals.find((p) => fs.existsSync(p));
  if (!origAsar) {
    console.log("[SKIP] 未提供原版 app.asar，跳过 ASAR 端到端重打包测试（可设 PEAR_TEST_ASAR 运行）");
    return;
  }

  const version = readAsarAppVersion(origAsar);
  assert.equal(version, "3.12.1", `Expected Pear Desktop 3.12.1, got ${version}`);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pear-ytm-profile-test-"));
  try {
    const outAsar = path.join(tmpDir, "app.patched.asar");
    const replacements = buildPatchedAsarFiles(origAsar);
    assert.equal(replacements.size, 2, "Should patch main equalizer + renderer bundle");

    const packRes = patchAsar(origAsar, outAsar, replacements);
    assert.ok(packRes.totalPackedFiles > 100, "Packed file count should match full ASAR");
    assert.equal(packRes.headerHash.length, 64, "Header SHA256 should be 64 hex chars");

    // Re-read patched ASAR and verify contents + syntax
    const patchedHeader = readAsarHeader(outAsar);
    assert.equal(patchedHeader.headerHash, packRes.headerHash);

    const eqMainPath = findEqualizerMainEntry(patchedHeader.header);
    const eqMainCode = readAsarFile(outAsar, eqMainPath).toString("utf8");
    assert.ok(eqMainCode.includes(PROFILE_PATCH_MARKER));
    assert.ok(eqMainCode.includes("airpods4-warm-neutral"));

    const rendererCode = readAsarFile(outAsar, "dist/renderer/youtube-music.iife.js").toString(
      "utf8"
    );
    assert.ok(rendererCode.includes("__ytmEqState"));
    assert.ok(rendererCode.includes("__ytmSyncedLyricsPatch"));
    assert.ok(rendererCode.includes("b-ytmbrowseproxy.zvz.be"));
    assert.ok(rendererCode.includes("__t2s"));
    new vm.Script(rendererCode, { filename: "youtube-music.iife.js" });

    console.log(
      `[PASS] 原版 app.asar (v${version}) 临时副本重打包、SHA256 校验与 JS 语法验证通过 (${packRes.totalPackedFiles} files)`
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

testConfigMerge();
testAsarPatchOnTempCopy();
console.log("ALL TESTS PASSED");
