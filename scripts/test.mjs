import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { patchAsar, readAsarFile, readAsarHeader } from "../patches/asar-lib.mjs";
import { findEqualizerMainEntry, PROFILE_PATCH_MARKER } from "../patches/equalizer.mjs";
import {
  SINGLE_CLICK_PREVIOUS_INSTALLER,
  SUPPRESS_LIKE_TOAST_INSTALLER,
} from "../patches/player-controls.mjs";
import {
  buildTranslateModuleReplacement,
  loadCustomTranslations,
  LRCLIB_MATCH_REPLACEMENT,
  PROVIDER_SCORE_REPLACEMENT,
  TRANSLATE_MODULE_REPLACEMENT,
  YTM_BROWSE_REPLACEMENT,
} from "../patches/synced-lyrics.mjs";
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
  assert.equal(
    freshWin.plugins["synced-lyrics"].cloudTranslationBaseUrl,
    "https://raw.githubusercontent.com/xSCx/pear-ytm-profile/lyrics-data/v1"
  );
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
    assert.ok(rendererCode.includes("__ytmPreviousTrackPatch"));
    assert.ok(rendererCode.includes("__ytmLikeToastPatch"));
    assert.ok(rendererCode.includes("suppressLikeSavedToast:!0"));
    assert.ok(rendererCode.includes("suppressUnlikeToast:!0"));
    assert.ok(rendererCode.includes("ytmDirectBrowse:!0"));
    assert.ok(rendererCode.includes("ytmStaticOnVideo:!0"));
    assert.ok(rendererCode.includes("lrcLibNativeScript:!0"));
    assert.ok(rendererCode.includes("initialScrollFix:!0"));
    assert.ok(rendererCode.includes("virtuaOffsetLeakFix:!0"));
    assert.ok(rendererCode.includes("virtuaClickSeekFix:!0"));
    assert.ok(rendererCode.includes("translateBatchResilienceFix:!0"));
    assert.ok(rendererCode.includes("__shouldSkipTrans="));
    assert.ok(rendererCode.includes("__txOverride=new Map("));
    assert.ok(rendererCode.includes("cloudTranslations:!0"));
    assert.ok(rendererCode.includes("__resolveCloud=async"));
    assert.ok(rendererCode.includes("呐 仿佛遗落在某处的那些事"));
    assert.ok(rendererCode.includes("__drainTx=async"));
    assert.ok(rendererCode.includes("music.youtube.com/youtubei/v1/browse?prettyPrint=false"));
    assert.ok(rendererCode.includes("__extractAltCjk="));
    assert.ok(rendererCode.includes("singleClickPrevious:!0"));
    assert.ok(
      rendererCode.includes("case 2:x=8,(v!==hf||g||b)&&(h+=g,g=0,x+=1),v=hf,y=_f,b=null;break;")
    );
    assert.ok(rendererCode.includes("case 8:y=vf,r&&(b=null,(g||h)&&(g=0,h=0,x+=1));break;"));
    assert.ok(rendererCode.includes("e.$update(8,!r),i(g(n()),r),b()"));
    assert.equal(
      rendererCode.includes('height:r?`100%`:h()+`px`,"pointer-events":m()?`none`:void 0'),
      false,
      "VList inner container must not apply pointer-events:none during scroll"
    );
    assert.ok(rendererCode.includes("duration:c[0].timeInMs"));
    assert.ok(rendererCode.includes("onResize:__onVListResize"));
    assert.ok(rendererCode.includes("e<0||t.timeInMs>e"));
    assert.ok(rendererCode.includes("b-ytmbrowseproxy.zvz.be"));
    assert.ok(rendererCode.includes("__t2s"));
    new vm.Script(rendererCode, { filename: "youtube-music.iife.js" });

    // Execute the actual patched virtua store (_de + vde) to verify both:
    // (1) manual scroll -> scrollEnd emits state update bit 1 so VList clears scrolling state & overscan
    // (2) smooth scrollToIndex with item resize -> scrollEnd still flushes `g` into `h` without leaking offset
    const vStart = rendererCode.indexOf("{min:df,max:ff");
    const vEnd = rendererCode.indexOf("yde=e=>{");
    assert.ok(vStart !== -1 && vEnd > vStart, "Should locate patched virtua store slice");
    const vSandbox = {
      Math,
      Set,
      Array,
      Promise,
      navigator: {
        userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
        platform: "MacIntel",
        maxTouchPoints: 0,
      },
      setTimeout,
      clearTimeout,
      queueMicrotask,
    };
    vm.createContext(vSandbox);
    vm.runInContext(
      `var ${rendererCode.slice(vStart, vEnd)} __virtuaExports = { _de, vde };`,
      vSandbox
    );
    const { _de, vde } = vSandbox.__virtuaExports;
    const resizer = vde(50, 60);
    const store = _de(resizer, 0);
    let stateNotifies = 0;
    let observedScrolling = false;
    store.$subscribe(1, () => {
      stateNotifies++;
      observedScrolling = store.$isScrolling();
    });
    store.$update(4, 500); // viewport = 500px
    assert.equal(observedScrolling, false);

    // 1. Manual scroll down then scrollEnd: subscriber bit 1 MUST fire on scrollEnd so observedScrolling returns to false
    store.$update(1, 300);
    assert.equal(observedScrolling, true);
    const notifiesBeforeEnd = stateNotifies;
    store.$update(2);
    assert.equal(stateNotifies, notifiesBeforeEnd + 1, "scrollEnd after manual scroll must notify state subscriber");
    assert.equal(observedScrolling, false, "observedScrolling must clear on scrollEnd");

    // 2. Smooth scrollToIndex during item resize: `g` accumulates then flushes cleanly on scrollEnd (zero leak)
    store.$update(9, 1200);
    store.$update(8, false);
    store.$update(3, [[0, 120]]); // +60px resize before anchor accumulates into `g`
    assert.notEqual(store.$getItemOffset(0), 0, "Expected temporary g offset during smooth scroll resize");
    const notifiesBeforeSmoothEnd = stateNotifies;
    store.$update(2);
    assert.equal(stateNotifies, notifiesBeforeSmoothEnd + 1, "scrollEnd after smooth scroll resize must notify state subscriber");
    assert.equal(store.$getItemOffset(0), 0, "g must flush to 0 on scrollEnd so row 0 never drifts");
    const [jumpDelta] = store._flushJump();
    assert.equal(jumpDelta, 60, "Flushed g delta should move into pending jump h");

    // 3. Instant scroll ($update(8, true)) clears stale jump target `b` and pending `g`/`h`
    store.$update(9, 600);
    store.$update(8, false);
    store.$update(3, [[1, 100]]);
    assert.notEqual(store.$getItemOffset(0), 0);
    store.$update(8, true);
    assert.equal(store.$getItemOffset(0), 0);
    assert.equal(store._flushJump()[0], 0);

    console.log(
      `[PASS] 原版 app.asar (v${version}) 临时副本重打包、SHA256 校验、virtua 状态机回归与 JS 语法验证通过 (${packRes.totalPackedFiles} files)`
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function testSyncedLyricsScrollStateMachine() {
  const classify = (lines, timeMs) =>
    lines.map((t) =>
      timeMs < 0 || t.timeInMs > timeMs
        ? "upcoming"
        : timeMs - t.timeInMs >= t.duration
          ? "previous"
          : "current"
    );
  const pickIndex = (statuses) => {
    const cur = statuses.findIndex((s) => s === "current");
    if (cur !== -1) return cur;
    if (statuses.length === 0) return 0;
    const prev = statuses.lastIndexOf("previous");
    return prev === -1 ? 0 : prev;
  };

  // YTMusic lines with fixed intro placeholder duration = lines[1].timeInMs
  const lines = [
    { timeInMs: 0, duration: 2980, text: "" },
    { timeInMs: 2980, duration: 3000, text: "Line 1" },
    { timeInMs: 6500, duration: 3000, text: "Line 2" }, // intentional 520ms gap at 5980..6500
  ];

  // Before player ready (-1) -> all upcoming -> index 0
  assert.equal(pickIndex(classify(lines, -1)), 0);
  // Exact 0:00 -> intro placeholder is current -> index 0
  assert.equal(classify(lines, 0)[0], "current");
  assert.equal(pickIndex(classify(lines, 0)), 0);
  // Mid-intro (1.5s) -> intro placeholder is current -> index 0
  assert.equal(pickIndex(classify(lines, 1500)), 0);
  // Exact boundary (2.98s) -> no dead gap, Line 1 is current -> index 1
  assert.equal(classify(lines, 2980)[0], "previous");
  assert.equal(classify(lines, 2980)[1], "current");
  assert.equal(pickIndex(classify(lines, 2980)), 1);
  // Gap between Line 1 and Line 2 (6.2s) -> falls back to last previous (1), never stale song index
  assert.equal(pickIndex(classify(lines, 6200)), 1);
  // Empty statuses on song fetch -> resets to 0
  assert.equal(pickIndex([]), 0);

  console.log("[PASS] synced-lyrics 首句状态机与切歌/边界重置单测通过");
}

async function testTranslationBatchAndResilience() {
  function createSandbox(fetchHandler) {
    let paused = false;
    let resumeTick = 0;
    let currentSong = { data: { lines: [] } };
    let cfg = { translationLanguage: "zh-CN", romanization: false };
    const storage = new Map();
    const timers = [];
    const sandbox = {
      Date: { now: () => nowMs },
      Math,
      Map,
      WeakMap,
      Set,
      Array,
      Object,
      String,
      Number,
      Boolean,
      Error,
      Promise,
      JSON,
      encodeURIComponent,
      localStorage: {
        getItem: (k) => storage.get(k) ?? null,
        setItem: (k, v) => storage.set(k, v),
      },
      q: (init) => {
        let val = init;
        return [
          () => val,
          (next) => {
            val = typeof next === "function" ? next(val) : next;
            if (typeof init === "boolean") paused = val;
            if (typeof init === "number") resumeTick = val;
          },
        ];
      },
      sd: (fn) => fn(),
      Qp: () => currentSong,
      y7: () => cfg,
      gNs: fetchHandler,
      setTimeout: (fn, ms) => {
        const t = { fn, at: nowMs + ms, delay: ms, cleared: false };
        timers.push(t);
        return t;
      },
      clearTimeout: (t) => {
        if (t) t.cleared = true;
      },
    };
    let nowMs = 1_000_000;
    vm.createContext(sandbox);
    vm.runInContext(`var ${TRANSLATE_MODULE_REPLACEMENT};`, sandbox);

    const advance = async (ms) => {
      const target = nowMs + ms;
      while (true) {
        const due = timers
          .filter((t) => !t.cleared && t.at <= target)
          .sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        due.cleared = true;
        nowMs = due.at;
        due.fn();
        // flush microtasks
        for (let i = 0; i < 10; i++) await Promise.resolve();
      }
      nowMs = target;
      for (let i = 0; i < 10; i++) await Promise.resolve();
    };

    return {
      sandbox,
      advance,
      setSong: (lines) => {
        currentSong = { data: { lines: lines.map((text) => ({ text })) } };
      },
      setCfg: (next) => {
        cfg = { ...cfg, ...next };
      },
      getPaused: () => paused,
      getResumeTick: () => resumeTick,
      getNow: () => nowMs,
      storage,
    };
  }

  const encodeGt = (translatedText) => JSON.stringify([[[translatedText, "src"]]]);

  // 1. Full-song deduplicated single batch + skip Chinese Han-only + keep JP Han-only
  const calls = [];
  const env = createSandbox(async (url, init) => {
    const q = decodeURIComponent(init.body.slice(2));
    calls.push({ url, lines: q.split("\n") });
    return [200, encodeGt(q.split("\n").map((l) => `ZH:${l}`).join("\n"))];
  });

  // 1a. Pure Chinese song + one mixed English line -> only English line hits API
  env.setSong([
    "吹紅了桃花 吹綠了柳樹",
    "春風吹",
    "♪",
    "2024",
    "Baby I love you",
  ]);
  const zhP = Promise.all([
    env.sandbox.Hge("吹紅了桃花 吹綠了柳樹", "zh-CN"),
    env.sandbox.Hge("春風吹", "zh-CN"),
    env.sandbox.Hge("♪", "zh-CN"),
    env.sandbox.Hge("2024", "zh-CN"),
    env.sandbox.Hge("Baby I love you", "zh-CN"),
  ]);
  await env.advance(200);
  const zhRes = await zhP;
  assert.deepEqual(zhRes, ["", "", "", "", "ZH:Baby I love you"]);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].lines, ["Baby I love you"]);

  // 1b. Japanese song with Han-only line ("大丈夫") -> NOT skipped, deduped into 1 batch
  calls.length = 0;
  env.setSong(["手を握りたい", "大丈夫", "手を握りたい", "愛してる"]);
  const jpP = Promise.all([
    env.sandbox.Hge("手を握りたい", "zh-CN"),
    env.sandbox.Hge("大丈夫", "zh-CN"),
    env.sandbox.Hge("手を握りたい", "zh-CN"),
    env.sandbox.Hge("愛してる", "zh-CN"),
  ]);
  await env.advance(200);
  const jpRes = await jpP;
  assert.deepEqual(jpRes, ["ZH:手を握りたい", "ZH:大丈夫", "ZH:手を握りたい", "ZH:愛してる"]);
  assert.equal(calls.length, 1, "Repeated chorus lines should dedupe into 1 request");
  assert.deepEqual(calls[0].lines, ["手を握りたい", "大丈夫", "愛してる"]);

  // 2. Transient 502 error auto-retries once after 1.2s without pausing
  let failOnce = true;
  let retryCalls = 0;
  const retryEnv = createSandbox(async (_url, init) => {
    retryCalls++;
    const q = decodeURIComponent(init.body.slice(2));
    if (failOnce) {
      failOnce = false;
      return [502, "Bad Gateway"];
    }
    return [200, encodeGt(`ZH:${q}`)];
  });
  retryEnv.setSong(["Hello retry"]);
  const retryP = retryEnv.sandbox.Hge("Hello retry", "zh-CN");
  await retryEnv.advance(200);
  await retryEnv.advance(1500);
  assert.equal(await retryP, "ZH:Hello retry");
  assert.equal(retryCalls, 2);
  assert.equal(retryEnv.getPaused(), false);

  // 3. HTTP 429 does NOT retry immediately, cools down for 30s (not 5m), and auto-resumes via sm tick
  let rlCalls = 0;
  const rlEnv = createSandbox(async (_url, init) => {
    rlCalls++;
    const q = decodeURIComponent(init.body.slice(2));
    if (rlCalls === 1) return [429, "Too Many Requests"];
    return [200, encodeGt(`ZH:${q}`)];
  });
  rlEnv.setSong(["Rate limited line"]);
  const rlP1 = rlEnv.sandbox.Hge("Rate limited line", "zh-CN").catch((e) => e.message);
  await rlEnv.advance(200);
  assert.match(await rlP1, /HTTP 429/);
  assert.equal(rlCalls, 1, "429 must not immediately retry");
  assert.equal(rlEnv.getPaused(), true);

  // Still paused at +20s
  await rlEnv.advance(20_000);
  assert.equal(rlEnv.getPaused(), true);
  // Resumes at +30s
  await rlEnv.advance(11_000);
  assert.equal(rlEnv.getPaused(), false);
  assert.equal(rlEnv.getResumeTick(), 1);
  const rlP2 = rlEnv.sandbox.Hge("Rate limited line", "zh-CN");
  await rlEnv.advance(200);
  assert.equal(await rlP2, "ZH:Rate limited line");

  // 4. Line-count mismatch binary split + no empty-translation cache poisoning
  const splitCalls = [];
  const splitEnv = createSandbox(async (_url, init) => {
    const lines = decodeURIComponent(init.body.slice(2)).split("\n");
    splitCalls.push(lines);
    if (lines.length === 4) {
      // Simulate Google merging 2 lines (returns 3 lines instead of 4)
      return [200, encodeGt("merged12\nZH:line3\nZH:line4")];
    }
    return [200, encodeGt(lines.map((l) => `ZH:${l}`).join("\n"))];
  });
  splitEnv.setSong(["line1", "line2", "line3", "line4"]);
  const splitP = Promise.all(
    ["line1", "line2", "line3", "line4"].map((l) => splitEnv.sandbox.Hge(l, "zh-CN"))
  );
  await splitEnv.advance(200);
  await splitEnv.advance(500);
  assert.deepEqual(await splitP, ["ZH:line1", "ZH:line2", "ZH:line3", "ZH:line4"]);
  assert.equal(splitCalls.length, 3, "Should try full batch then binary split into 2 halves");

  // 5. Custom translations override stale localStorage cache and suppress explicit empty strings without calling API
  const customDict = loadCustomTranslations();
  assert.ok(
    customDict["zh-CN"]?.["ねぇ ちゃんと拾っておこう"] === "呐 还是好好拾起来吧",
    "custom-translations.json should contain Odoriko curated lines"
  );
  const overrideCalls = [];
  const ovStorage = new Map([
    [
      "synced-lyrics:google-translate-cache",
      JSON.stringify([
        [
          "zh-CN\u0000ねぇ ちゃんと拾っておこう",
          { translation: "嘿嘿，咱们好好捡起来吧。", transliteration: "" },
        ],
        [
          "zh-CN\u0000とぅるるる とぅるるる とぅるる",
          { translation: "鲁鲁鲁 鲁鲁鲁鲁 鲁鲁鲁鲁", transliteration: "" },
        ],
      ]),
    ],
  ]);
  let ovNow = 1_000_000;
  const ovTimers = [];
  const ovSandbox = {
    Date: { now: () => ovNow },
    Math,
    Map,
    WeakMap,
    Set,
    Array,
    Object,
    String,
    Number,
    Boolean,
    Error,
    Promise,
    JSON,
    encodeURIComponent,
    localStorage: {
      getItem: (k) => ovStorage.get(k) ?? null,
      setItem: (k, v) => ovStorage.set(k, v),
    },
    q: (init) => {
      let val = init;
      return [() => val, (next) => { val = typeof next === "function" ? next(val) : next; }];
    },
    sd: (fn) => fn(),
    Qp: () => ({ data: { lines: [{ text: "ねぇ ちゃんと拾っておこう" }] } }),
    y7: () => ({ translationLanguage: "zh-CN", romanization: false }),
    gNs: async (_url, init) => {
      const q = decodeURIComponent(init.body.slice(2));
      overrideCalls.push(q);
      return [200, encodeGt(`ZH:${q}`)];
    },
    setTimeout: (fn, ms) => {
      const t = { fn, at: ovNow + ms, cleared: false };
      ovTimers.push(t);
      return t;
    },
    clearTimeout: (t) => {
      if (t) t.cleared = true;
    },
  };
  vm.createContext(ovSandbox);
  vm.runInContext(`var ${buildTranslateModuleReplacement(customDict)};`, ovSandbox);
  const ovP = Promise.all([
    ovSandbox.Hge("ねぇ ちゃんと拾っておこう", "zh-CN"),
    ovSandbox.Hge("とぅるるる とぅるるる とぅるる", "zh-CN"),
    ovSandbox.Hge("未知の歌詞", "zh-CN"),
  ]);
  for (const t of ovTimers.filter((x) => !x.cleared)) {
    t.cleared = true;
    t.fn();
  }
  for (let k = 0; k < 10; k++) await Promise.resolve();
  const ovRes = await ovP;
  assert.deepEqual(ovRes, ["呐 还是好好拾起来吧", "", "ZH:未知の歌詞"]);
  assert.deepEqual(overrideCalls, ["未知の歌詞"], "Overridden lines must not call Google Translate");

  // 6. Cloud translation fetch by videoId, lyricsHash fallback (e.g. MV counterpart), single-flight dedup, and 404 fallback to Google Translate
  const cloudCalls = [];
  let cloudVid = "vidSong1";
  let cloudData = { lines: [{ text: "Hello world" }, { text: "La la la" }] };
  const cloudHash = (await import("node:crypto"))
    .createHash("sha256")
    .update("Hello world\nLa la la", "utf8")
    .digest("hex")
    .slice(0, 16);
  const cloudStorage = new Map();
  let cNow = 2_000_000;
  const cTimers = [];
  const cSandbox = {
    Date: { now: () => cNow },
    Math,
    Map,
    WeakMap,
    Set,
    Array,
    Object,
    String,
    Number,
    Boolean,
    Error,
    Promise,
    JSON,
    Uint8Array,
    TextEncoder,
    encodeURIComponent,
    globalThis: { crypto: globalThis.crypto },
    localStorage: {
      getItem: (k) => cloudStorage.get(k) ?? null,
      setItem: (k, v) => cloudStorage.set(k, v),
    },
    q: (init) => {
      let val = init;
      return [() => val, (next) => { val = typeof next === "function" ? next(val) : next; }];
    },
    sd: (fn) => fn(),
    Cf: () => ({ videoId: cloudVid }),
    Qp: () => ({ data: cloudData }),
    y7: () => ({
      translationLanguage: "zh-CN",
      romanization: false,
      cloudTranslationBaseUrl: "https://storage.googleapis.com/demo-bucket/t/abc/v1",
    }),
    gNs: async (url, init) => {
      cloudCalls.push(url);
      if (url.endsWith("/songs/vidSong1.json")) {
        return [
          200,
          JSON.stringify({
            lang: "zh-CN",
            lines: { "Hello world": "你好，世界", "La la la": "" },
          }),
        ];
      }
      if (url.endsWith("/songs/vidMv1.json")) {
        return [404, "Not Found"];
      }
      if (url.endsWith(`/hashes/${cloudHash}.json`)) {
        return [
          200,
          JSON.stringify({
            lang: "zh-CN",
            lines: { "Hello world": "你好，世界（哈希命中）", "La la la": "" },
          }),
        ];
      }
      if (url.includes("/songs/vidMiss.json") || url.includes("/hashes/")) {
        return [404, "Not Found"];
      }
      const qText = decodeURIComponent(init.body.slice(2));
      return [200, encodeGt(qText.split("\n").map((l) => `GT:${l}`).join("\n"))];
    },
    setTimeout: (fn, ms) => {
      const t = { fn, at: cNow + ms, cleared: false };
      cTimers.push(t);
      return t;
    },
    clearTimeout: (t) => {
      if (t) t.cleared = true;
    },
  };
  vm.createContext(cSandbox);
  vm.runInContext(`var ${buildTranslateModuleReplacement({})};`, cSandbox);

  // 6a. Song hit by videoId: concurrent lines dedup to 1 GCS GET, no Google Translate call
  const cRes1 = await Promise.all([
    cSandbox.Hge("Hello world", "zh-CN"),
    cSandbox.Hge("La la la", "zh-CN"),
  ]);
  assert.deepEqual(cRes1, ["你好，世界", ""]);
  assert.equal(cloudCalls.length, 1, "Concurrent lines must share 1 GCS song fetch");

  // 6b. MV counterpart (different videoId, identical lyrics) misses /songs/vidMv1.json and hits /hashes/<hash>.json
  cloudCalls.length = 0;
  cloudVid = "vidMv1";
  cloudData = { lyrics: "Hello world\nLa la la" };
  const cRes2 = await Promise.all([
    cSandbox.Hge("Hello world", "zh-CN"),
    cSandbox.Hge("La la la", "zh-CN"),
  ]);
  assert.deepEqual(cRes2, ["你好，世界（哈希命中）", ""]);
  assert.equal(cloudCalls.length, 2, "Should try videoId then lyricsHash");

  // 6c. Untranslated song (404 on song & hash) falls back cleanly to Google Translate batch
  cloudCalls.length = 0;
  cloudVid = "vidMiss";
  cloudData = { lines: [{ text: "Brand new line 1" }, { text: "Brand new line 2" }] };
  const cRes3P = Promise.all([
    cSandbox.Hge("Brand new line 1", "zh-CN"),
    cSandbox.Hge("Brand new line 2", "zh-CN"),
  ]);
  for (let tick = 0; tick < 20; tick++) {
    await new Promise((r) => setTimeout(r, 10));
    const pending = cTimers.filter((x) => !x.cleared);
    if (pending.length > 0) {
      for (const t of pending) {
        t.cleared = true;
        t.fn();
      }
      break;
    }
  }
  const cRes3 = await cRes3P;
  assert.deepEqual(cRes3, ["GT:Brand new line 1", "GT:Brand new line 2"]);

  console.log("[PASS] 歌词翻译整首合批、精译覆写、云端精译读取、中文跳过与容错单测通过");
}

async function testYtmDirectBrowseAndFallback() {
  const calls = [];
  const makeProvider = (gNsImpl) => {
    const sandbox = {
      cge: { Accept: "application/json", "Content-Type": "application/json" },
      lge: { clientName: "26", clientVersion: "7.01.05" },
      gNs: gNsImpl,
      JSON,
      Error,
      Promise,
      document: { querySelector: () => null },
      fetch: async () => {
        throw new Error("should not call browser fetch when IPC gNs exists");
      },
    };
    vm.createContext(sandbox);
    const Cls = vm.runInContext(`(class { ${YTM_BROWSE_REPLACEMENT} })`, sandbox);
    return new Cls();
  };

  // 1. Direct music.youtube.com/youtubei/v1/browse succeeds with credentials:"omit"
  const pDirect = makeProvider(async (url, init) => {
    calls.push({ url, credentials: init.credentials });
    return [200, JSON.stringify({ contents: { ok: "direct" } })];
  });
  const res1 = await pDirect.fetchBrowse("MPLYt_test1");
  assert.deepEqual(res1, { contents: { ok: "direct" } });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://music.youtube.com/youtubei/v1/browse?prettyPrint=false");
  assert.equal(calls[0].credentials, "omit");

  // 2. Direct fails (HTTP 500) -> falls back to proxy endpoint
  calls.length = 0;
  const pFallback = makeProvider(async (url, init) => {
    calls.push({ url, credentials: init.credentials });
    if (url.includes("music.youtube.com")) return [500, "err"];
    return [200, JSON.stringify({ contents: { ok: "proxy" } })];
  });
  const res2 = await pFallback.fetchBrowse("MPLYt_test2");
  assert.deepEqual(res2, { contents: { ok: "proxy" } });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, "https://music.youtube.com/youtubei/v1/browse?prettyPrint=false");
  assert.equal(calls[1].url, "https://ytmbrowseproxy.zvz.be/browse?prettyPrint=false");

  console.log("[PASS] YTMusic 原生歌词主进程直连与代理回退单测通过");
}

async function testLrcLibNativeScriptAndAltTitleRescue() {
  // Minimal Jaro-Winkler matching Pear Desktop's Yp
  function jaroWinkler(s1, s2) {
    const a = [...s1],
      b = [...s2];
    const m = a.length,
      n = b.length;
    const dist = Math.floor(Math.max(m, n) / 2);
    const ma = new Uint8Array(m),
      mb = new Uint8Array(n);
    let matches = 0;
    for (let i = 0; i < m; i++) {
      const lo = Math.max(0, i - dist),
        hi = Math.min(i + dist + 1, n);
      for (let j = lo; j < hi; j++) {
        if (!mb[j] && a[i] === b[j]) {
          ma[i] = 1;
          mb[j] = 1;
          matches++;
          break;
        }
      }
    }
    if (matches <= 0) return 0;
    let t = 0;
    for (let i = 0, j = 0; i < m; i++) {
      if (ma[i]) {
        while (j < n && !mb[j]) j++;
        if (a[i] !== b[j]) t++;
        j++;
      }
    }
    const jaro = (matches / m + matches / n + (matches - Math.floor(t / 2)) / matches) / 3;
    let p = 0;
    while (p < 4 && a[p] === b[p]) p++;
    return jaro + p * 0.1 * (1 - jaro);
  }

  function runSearch(query, mockFetch) {
    const sandbox = {
      URLSearchParams,
      Set,
      Array,
      Math,
      String,
      Error,
      Promise,
      Yp: jaroWinkler,
      l_e: (s) => s.replaceAll("倫", "伦"),
      y7: () => ({ showLyricsEvenIfInexact: true }),
      fetch: mockFetch,
    };
    vm.createContext(sandbox);
    const fn = vm.runInContext(
      `(async function({ title: e, alternativeTitle: t, artist: n, album: r, songDuration: i, tags: a }) {
        let o = new URLSearchParams({ artist_name: n, track_name: e });
        if (r !== undefined) o.set("album_name", r);
        let s = this.baseUrl + "/api/search?" + o.toString();
        let c = await fetch(s);
        if (!c.ok) throw Error("bad HTTPStatus");
        let l = await c.json();
        ${LRCLIB_MATCH_REPLACEMENT}
        return d;
      })`,
      sandbox
    );
    return fn.call({ baseUrl: "https://lrclib.net" }, query);
  }

  const jpLyrics =
    "[00:11.63] ねぇ どっかに置いてきたような\n[00:17.50] 事が一つ二つ浮いているけど\n[00:23.97] ねぇ ちゃんと拾っておこう";
  const romajiLyrics =
    "[00:11.95] Nee\n[00:12.22] Dokka ni oitekita you na\n[00:17.66] Koto ga hitotsu futatsu uiteiru kedo";

  // 1. Vaundy - 踊り子 MV: title="odoriko", dur=245, alt has "踊り子" -> rescues Japanese synced lyrics (dur=245) over Romaji (dur=245)
  const urls1 = [];
  const res1 = await runSearch(
    {
      title: "odoriko",
      alternativeTitle: "【第75回NHK紅白歌合戦 歌唱曲】踊り子 / Vaundy：MUSIC VIDEO",
      artist: "Vaundy",
      songDuration: 245,
      tags: ["Vaundy", "ばうんでぃ"],
    },
    async (url) => {
      urls1.push(url);
      const sp = new URL(url).searchParams;
      if (sp.get("track_name") === "odoriko") {
        return {
          ok: true,
          json: async () => [
            { id: 34623031, trackName: "odoriko", artistName: "Vaundy", duration: 245, instrumental: false, syncedLyrics: romajiLyrics },
            { id: 32818069, trackName: "踊り子 - odoriko", artistName: "Vaundy", duration: 230, instrumental: false, syncedLyrics: jpLyrics },
          ],
        };
      }
      if (sp.get("track_name") === "踊り子") {
        return {
          ok: true,
          json: async () => [
            { id: 27740216, trackName: "踊り子", artistName: "Vaundy", duration: 245, instrumental: false, syncedLyrics: jpLyrics },
          ],
        };
      }
      return { ok: true, json: async () => [] };
    }
  );
  assert.equal(res1.id, 27740216, "MV Odoriko should rescue dur=245 Japanese synced lyrics");
  assert.equal(urls1.length, 2);

  // 2. Vaundy - 怪獣の花唄: same search contains Romaji (diff=0) and Japanese (diff=3.6) -> picks Japanese without extra query
  const urls2 = [];
  const res2 = await runSearch(
    {
      title: "怪獣の花唄",
      alternativeTitle: "怪獣の花唄",
      artist: "Vaundy",
      songDuration: 225,
      tags: ["Vaundy"],
    },
    async (url) => {
      urls2.push(url);
      return {
        ok: true,
        json: async () => [
          { id: 1408236, trackName: "怪獣の花唄", artistName: "Vaundy", duration: 225, instrumental: false, syncedLyrics: "[00:00.33] Omoidasu no wa kimi no uta" },
          { id: 20532666, trackName: "怪獣の花唄", artistName: "Vaundy", duration: 221.4, instrumental: false, syncedLyrics: "[00:00.33] 思い出すのは君の歌\n[00:05.00] 会話も覚えてないな" },
        ],
      };
    }
  );
  assert.equal(res2.id, 20532666, "Should prefer native Japanese synced lyrics over Romaji");
  assert.equal(urls2.length, 1, "No rescue request needed when Japanese synced match is within 5s");

  // 3. YOASOBI - Into The Night (English Ver.) -> must NOT switch to Japanese
  const urls3 = [];
  const res3 = await runSearch(
    {
      title: "Into The Night",
      alternativeTitle: "YOASOBI / Into The Night (「夜に駆ける」English Ver.)",
      artist: "YOASOBI",
      songDuration: 263,
      tags: ["YOASOBI", "ヨアソビ"],
    },
    async (url) => {
      urls3.push(url);
      return {
        ok: true,
        json: async () => [
          { id: 8070276, trackName: "Into the Night", artistName: "YOASOBI", duration: 263, instrumental: false, syncedLyrics: "[00:01.04] Seize a move, you're on me, fallin'" },
          { id: 9999999, trackName: "夜に駆ける", artistName: "YOASOBI", duration: 263, instrumental: false, syncedLyrics: "[00:01.63] 沈むように溶けてゆくように" },
        ],
      };
    }
  );
  assert.equal(res3.id, 8070276, "Official English Ver. must keep English lyrics");
  assert.equal(urls3.length, 1);

  // 4. Western English song (Coldplay - Yellow) with fan-translated Chinese LRC -> keeps English lyrics
  const res4 = await runSearch(
    {
      title: "Yellow",
      alternativeTitle: "Coldplay - Yellow (Official Video)",
      artist: "Coldplay",
      songDuration: 269,
      tags: ["Coldplay", "Yellow"],
    },
    async () => ({
      ok: true,
      json: async () => [
        { id: 101, trackName: "Yellow", artistName: "Coldplay", duration: 269, instrumental: false, syncedLyrics: "[00:35.00] Look at the stars, look how they shine for you" },
        { id: 102, trackName: "Yellow", artistName: "Coldplay", duration: 270, instrumental: false, syncedLyrics: "[00:35.00] 看着满天繁星 看它们为你闪耀" },
      ],
    })
  );
  assert.equal(res4.id, 101, "Western song must not prefer fan-translated CJK lyrics");

  // 5. Localized artist name ("米津玄师") + MV alt title ("米津玄師 MV「馬と鹿」") -> q fallback rescues Japanese lyrics via tags
  const res5 = await runSearch(
    {
      title: "Uma to Shika",
      alternativeTitle: "米津玄師 MV「馬と鹿」",
      artist: "米津玄师",
      songDuration: 266,
      tags: ["Kenshi Yonezu", "米津玄師"],
    },
    async (url) => {
      const sp = new URL(url).searchParams;
      if (sp.get("q") === "馬と鹿") {
        return {
          ok: true,
          json: async () => [
            { id: 555, trackName: "馬と鹿", artistName: "Kenshi Yonezu", duration: 266, instrumental: false, syncedLyrics: "[00:05.00] 歪んで傷だらけの春 麻酔も打たずに歩いた" },
          ],
        };
      }
      return { ok: true, json: async () => [] };
    }
  );
  assert.equal(res5.id, 555, "Localized artist MV should rescue Japanese lyrics via alt title + tags");

  console.log("[PASS] LRCLib 原生语种优先、MV 日文标题补搜与英文版防误切单测通过");
}

async function testSingleClickPreviousButton() {
  function setupPlayerEnv({
    queueIdx,
    currentTime = 45,
    useItemsFallback = false,
    useShadowTarget = false,
    disabled = false,
  }) {
    const captureListeners = [];
    const actions = [];
    const items = Array.from({ length: Math.max(queueIdx + 2, 3) }, (_, idx) => ({
      playlistPanelVideoRenderer: { selected: idx === queueIdx },
    }));
    const queueObj = {
      autoPlaying: true,
      unblockPlaybackAutostart: () => actions.push({ type: "unblock" }),
      ...(useItemsFallback
        ? { getItems: () => items }
        : { getCurrentItemIndex: () => queueIdx }),
    };
    const qEl = {
      queue: queueObj,
      dispatch: (act) => actions.push({ type: "dispatch", act: { ...act } }),
    };
    const barEl = { queue: queueObj };
    const prevBtn = {
      matches: (sel) => sel.includes(".previous-button"),
      closest: (sel) => (sel.includes(".previous-button") ? prevBtn : null),
      hasAttribute: (k) => k === "disabled" && disabled,
      getAttribute: () => null,
    };
    const shadowIcon = {
      closest: () => null,
    };

    const sandbox = {
      window: {},
      document: {
        addEventListener: (type, fn, capture) => {
          if (type === "click" && capture) captureListeners.push(fn);
        },
        querySelector: (sel) => {
          if (sel === "ytmusic-player-bar") return barEl;
          if (sel === "#queue") return qEl;
          return null;
        },
      },
      Array,
    };
    vm.createContext(sandbox);
    vm.runInContext(SINGLE_CLICK_PREVIOUS_INSTALLER, sandbox);

    const simulateClick = () => {
      let defaultPrevented = false;
      let stopped = false;
      const ev = {
        target: useShadowTarget ? shadowIcon : prevBtn,
        composedPath: () => (useShadowTarget ? [shadowIcon, prevBtn] : [prevBtn]),
        preventDefault: () => {
          defaultPrevented = true;
        },
        stopPropagation: () => {
          stopped = true;
        },
        stopImmediatePropagation: () => {
          stopped = true;
        },
      };
      for (const fn of captureListeners) fn(ev);
      if (!stopped && !disabled) {
        if (currentTime > 5) actions.push({ type: "nativeSeek0" });
        else actions.push({ type: "nativePrev" });
      }
      return { defaultPrevented, stopped };
    };

    return { sandbox, queueObj, actions, simulateClick };
  }

  // 1. Mid-song (>5s) with previous track in queue -> single click dispatches SET_INDEX(idx-1)
  const env1 = setupPlayerEnv({ queueIdx: 34, currentTime: 45 });
  assert.equal(env1.sandbox.window.__ytmPreviousTrackPatch.singleClickPrevious, true);
  const res1 = env1.simulateClick();
  assert.equal(res1.stopped, true);
  assert.equal(env1.queueObj.autoPlaying, false);
  assert.deepEqual(JSON.parse(JSON.stringify(env1.actions)), [
    { type: "unblock" },
    { type: "dispatch", act: { type: "SET_INDEX", payload: 33 } },
  ]);

  // 2. Shadow DOM click target (e.g. clicking <svg> inside yt-icon-button) + getItems() fallback
  const env2 = setupPlayerEnv({
    queueIdx: 3,
    currentTime: 60,
    useItemsFallback: true,
    useShadowTarget: true,
  });
  const res2 = env2.simulateClick();
  assert.equal(res2.stopped, true);
  assert.deepEqual(JSON.parse(JSON.stringify(env2.actions)), [
    { type: "unblock" },
    { type: "dispatch", act: { type: "SET_INDEX", payload: 2 } },
  ]);

  // 3. First song in queue (idx=0) at 45s -> keeps native restart-to-0:00 behavior
  const env3 = setupPlayerEnv({ queueIdx: 0, currentTime: 45 });
  const res3 = env3.simulateClick();
  assert.equal(res3.stopped, false);
  assert.deepEqual(env3.actions, [{ type: "nativeSeek0" }]);

  // 4. Disabled button -> ignored
  const env4 = setupPlayerEnv({ queueIdx: 5, currentTime: 45, disabled: true });
  const res4 = env4.simulateClick();
  assert.equal(res4.stopped, false);
  assert.deepEqual(env4.actions, []);

  console.log("[PASS] 上一曲按钮单击直切（含 Shadow DOM、队列回退与首曲回开头）单测通过");
}

async function testSuppressLikeSavedToast() {
  function setupToastEnv({ mountPopupLate = false } = {}) {
    const ytActionListeners = [];
    let popupEl = null;
    const ensureCalls = [];
    let observerCallback = null;
    let observerDisconnected = false;

    const makePopupEl = () => ({
      inst: {
        ensurePopup_(action, target) {
          ensureCalls.push({ action, target });
          return Promise.resolve({ popup: { opened: false }, rendererName: "ytmusic-notification-action-renderer" });
        },
      },
    });
    if (!mountPopupLate) popupEl = makePopupEl();

    const sandbox = {
      window: {},
      Array,
      String,
      Promise,
      setTimeout,
      document: {
        documentElement: {},
        addEventListener: (type, fn, capture) => {
          if (type === "yt-action" && capture) ytActionListeners.push(fn);
        },
        querySelector: (sel) => (sel === "ytmusic-popup-container" ? popupEl : null),
      },
      MutationObserver: class {
        constructor(cb) {
          observerCallback = cb;
        }
        observe() {}
        disconnect() {
          observerDisconnected = true;
        }
      },
    };
    vm.createContext(sandbox);
    vm.runInContext(SUPPRESS_LIKE_TOAST_INSTALLER, sandbox);

    const dispatchYtAction = (actionName, args) => {
      let stopped = false;
      const detail = { actionName, args, returnValue: [] };
      const ev = {
        detail,
        stopImmediatePropagation: () => {
          stopped = true;
        },
      };
      for (const fn of ytActionListeners) fn(ev);
      return { stopped, returnValue: detail.returnValue };
    };

    const mountPopupLater = () => {
      popupEl = makePopupEl();
      observerCallback?.();
      return popupEl;
    };

    return {
      sandbox,
      dispatchYtAction,
      mountPopupLater,
      getPopupEl: () => popupEl,
      ensureCalls,
      isObserverDisconnected: () => observerDisconnected,
    };
  }

  // 1. Standard YouTube Music like toast (addToToastAction -> VLLM browseId) is intercepted on yt-action
  const env = setupToastEnv();
  assert.equal(env.sandbox.window.__ytmLikeToastPatch.suppressLikeSavedToast, true);
  assert.equal(env.sandbox.window.__ytmLikeToastPatch.suppressUnlikeToast, true);
  const r1 = env.dispatchYtAction("yt-add-to-toast-action", [
    {
      addToToastAction: {
        item: {
          notificationActionRenderer: {
            responseText: { runs: [{ text: "已保存到赞过的音乐" }] },
            actionButton: {
              buttonRenderer: {
                text: { runs: [{ text: "赞过的音乐" }] },
                navigationEndpoint: { browseEndpoint: { browseId: "VLLM" } },
              },
            },
          },
        },
      },
    },
  ]);
  assert.equal(r1.stopped, true);
  assert.equal(r1.returnValue.length, 1);

  // 1b. Unlike toasts (zh-CN/zh-TW/en/ja plain text or action renderer with undo likeEndpoint) are also intercepted
  const unlikePopups = [
    {
      notificationTextRenderer: {
        successResponseText: { runs: [{ text: "已从赞过的音乐中移除" }] },
      },
    },
    {
      notificationActionRenderer: {
        responseText: { runs: [{ text: "已从“赞过的音乐”中移除" }] },
      },
    },
    {
      notificationTextRenderer: {
        successResponseText: { simpleText: "Removed from liked music" },
      },
    },
    {
      notificationActionRenderer: {
        responseText: { runs: [{ text: "Removed" }] },
        actionButton: {
          buttonRenderer: {
            serviceEndpoint: { likeEndpoint: { status: "LIKE", target: { videoId: "abc" } } },
          },
        },
      },
    },
  ];
  for (const popup of unlikePopups) {
    const resUnlikeEv = env.dispatchYtAction("yt-add-to-toast-action", [
      { addToToastAction: { item: popup } },
    ]);
    assert.equal(resUnlikeEv.stopped, true, `Unlike toast should be suppressed: ${JSON.stringify(popup)}`);
    const resUnlikeDirect = await env.getPopupEl().inst.ensurePopup_({ popupType: "TOAST", popup });
    assert.equal(resUnlikeDirect, null);
  }

  // 2. Liked music toast with URL metadata (/playlist?list=LM) or English text fallback on yt-open-popup-action
  const r2 = env.dispatchYtAction("yt-open-popup-action", [
    {
      openPopupAction: {
        popupType: "TOAST",
        popup: {
          notificationActionRenderer: {
            responseText: { simpleText: "Saved to liked music" },
            actionButton: {
              buttonRenderer: {
                navigationEndpoint: {
                  commandMetadata: { webCommandMetadata: { url: "/playlist?list=LM" } },
                },
              },
            },
          },
        },
      },
    },
  ]);
  assert.equal(r2.stopped, true);

  // 3. Direct Gu.triggerAction path bypassing DOM yt-action -> caught by ytmusic-popup-container.inst.ensurePopup_
  const directLike = await env.getPopupEl().inst.ensurePopup_({
    popupType: "TOAST",
    popup: {
      notificationActionRenderer: {
        responseText: { runs: [{ text: "Saved to liked music" }] },
        actionButton: {
          buttonViewModel: {
            onTap: { innertubeCommand: { browseEndpoint: { browseId: "FEmusic_liked_videos" } } },
          },
        },
      },
    },
  });
  assert.equal(directLike, null, "Direct popup-container ensurePopup_ should suppress liked-music toast");
  assert.equal(env.ensureCalls.length, 0);

  // 4. Unrelated toasts (custom playlist, queue, remove-from-liked, downloaded, you-there) must NOT be suppressed
  const allowedPopups = [
    {
      notificationActionRenderer: {
        responseText: { runs: [{ text: "已保存到 我的歌单" }] },
        actionButton: {
          buttonRenderer: {
            navigationEndpoint: {
              browseEndpoint: { browseId: "VLPL1234567890" },
              commandMetadata: { webCommandMetadata: { url: "/playlist?list=PL1234567890" } },
            },
          },
        },
      },
    },
    {
      notificationActionRenderer: {
        responseText: { runs: [{ text: "已下载" }] },
        actionButton: {
          buttonRenderer: {
            navigationEndpoint: { browseEndpoint: { browseId: "FEmusic_offline" } },
          },
        },
      },
    },
    {
      notificationTextRenderer: {
        successResponseText: { runs: [{ text: "已从 我的歌单 中移除" }] },
      },
    },
    {
      notificationTextRenderer: {
        successResponseText: { runs: [{ text: "已添加到队列" }] },
      },
    },
    {
      notificationActionRenderer: {
        responseText: { runs: [{ text: "你还在听吗？" }] },
      },
    },
  ];
  for (const popup of allowedPopups) {
    const resEv = env.dispatchYtAction("yt-add-to-toast-action", [{ addToToastAction: { item: popup } }]);
    assert.equal(resEv.stopped, false, `Non-like toast should pass through: ${JSON.stringify(popup)}`);
    const resDirect = await env.getPopupEl().inst.ensurePopup_({ popupType: "TOAST", popup });
    assert.ok(resDirect && resDirect.popup, "Non-like toast should reach original ensurePopup_");
  }
  assert.equal(env.ensureCalls.length, allowedPopups.length);

  // 5. Late-mounted ytmusic-popup-container gets wrapped via MutationObserver and disconnects observer cleanly
  const lateEnv = setupToastEnv({ mountPopupLate: true });
  assert.equal(lateEnv.isObserverDisconnected(), false);
  const latePopup = lateEnv.mountPopupLater();
  assert.equal(lateEnv.isObserverDisconnected(), true);
  const lateRes = await latePopup.inst.ensurePopup_({
    popupType: "TOAST",
    popup: {
      notificationActionRenderer: {
        responseText: { runs: [{ text: "已保存到赞过的音乐" }] },
      },
    },
  });
  assert.equal(lateRes, null);
  assert.equal(lateEnv.ensureCalls.length, 0);

  console.log("[PASS] 点赞与取消点赞提示条双层拦截（不误伤其他提示）单测通过");
}

function testProviderScoringForAudioAndVideo() {
  const pickWinner = (mediaType, lyricsMap) => {
    const sandbox = {
      Boolean,
      Gp: { YTMusic: "YTMusic", LRCLib: "LRCLib", LyricsGenius: "LyricsGenius" },
      Xp: { lyrics: lyricsMap },
      Cf: () => ({ mediaType }),
    };
    vm.createContext(sandbox);
    vm.runInContext(`var ${PROVIDER_SCORE_REPLACEMENT};`, sandbox);
    const providers = ["YTMusic", "LRCLib", "LyricsGenius"];
    const scores = Object.fromEntries(providers.map((p) => [p, sandbox.fm(p)]));
    providers.sort((a, b) => scores[b] - scores[a]);
    return { winner: providers[0], scores };
  };

  // 1. AUDIO: YTMusic timed lyrics (lines only, no plain lyrics) beats LRCLib (lines + plain lyrics)
  const r1 = pickWinner("AUDIO", {
    YTMusic: { state: "done", data: { lines: [{ text: "ねぇ" }] } },
    LRCLib: { state: "done", data: { lines: [{ text: "ねぇ" }], lyrics: "ねぇ" } },
    LyricsGenius: { state: "done", data: { lyrics: "ねぇ" } },
  });
  assert.equal(r1.winner, "YTMusic");
  assert.ok(r1.scores.YTMusic > r1.scores.LRCLib);

  // 2. AUDIO: YTMusic static only -> LRCLib synced lyrics wins
  const r2 = pickWinner("AUDIO", {
    YTMusic: { state: "done", data: { lyrics: "静态歌词" } },
    LRCLib: { state: "done", data: { lines: [{ text: "滚动歌词" }], lyrics: "滚动歌词" } },
    LyricsGenius: { state: "done", data: { lyrics: "静态歌词" } },
  });
  assert.equal(r2.winner, "LRCLib");

  // 3. ORIGINAL_MUSIC_VIDEO (MV): YTMusic official static lyrics beats LRCLib audio-timed synced lyrics
  const r3 = pickWinner("ORIGINAL_MUSIC_VIDEO", {
    YTMusic: { state: "done", data: { lyrics: "ねぇ どっかに置いてきたような事が" } },
    LRCLib: { state: "done", data: { lines: [{ text: "ねぇ" }], lyrics: "ねぇ" } },
    LyricsGenius: { state: "done", data: { lyrics: "Nee" } },
  });
  assert.equal(r3.winner, "YTMusic");
  assert.ok(r3.scores.YTMusic > r3.scores.LRCLib);

  // 4. ORIGINAL_MUSIC_VIDEO when YTMusic has NO lyrics -> falls back to LRCLib synced lyrics
  const r4 = pickWinner("ORIGINAL_MUSIC_VIDEO", {
    YTMusic: { state: "done", data: null },
    LRCLib: { state: "done", data: { lines: [{ text: "fallback" }], lyrics: "fallback" } },
    LyricsGenius: { state: "done", data: null },
  });
  assert.equal(r4.winner, "LRCLib");

  // 5. AUDIO when both only have plain lyrics -> YTMusic beats Genius/LRCLib
  const r5 = pickWinner("AUDIO", {
    YTMusic: { state: "done", data: { lyrics: "official" } },
    LRCLib: { state: "done", data: { lyrics: "lrc" } },
    LyricsGenius: { state: "done", data: { lyrics: "genius" } },
  });
  assert.equal(r5.winner, "YTMusic");

  console.log("[PASS] 音频/MV 歌词源打分优先级（音频精准滚动优先、MV 官方静态原词优先）单测通过");
}

testConfigMerge();
testSyncedLyricsScrollStateMachine();
testProviderScoringForAudioAndVideo();
await testYtmDirectBrowseAndFallback();
await testLrcLibNativeScriptAndAltTitleRescue();
await testSingleClickPreviousButton();
await testSuppressLikeSavedToast();
await testTranslationBatchAndResilience();
testAsarPatchOnTempCopy();
console.log("ALL TESTS PASSED");
