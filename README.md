# pear-ytm-profile

跨平台（**macOS & Windows**）复用 **Pear Desktop（YouTube Music 第三方客户端）** 个性化改造的配置与补丁仓库（不含每日歌单自动化与本地 Bridge）。

> 已验证客户端版本：**Pear Desktop `v3.12.1`**（[官方下载](https://github.com/pear-devs/pear-desktop/releases/tag/v3.12.1)）
> 依赖：**Node.js >= 20**（零 npm 外部依赖，无需 `npm install`）

## 包含的个性化内容

1. **EQ 参数均衡器重做**（`patches/equalizer.mjs`）
   - 修复原版 `equalizer` 插件并联接法问题，改为串联 Parametric EQ + 防削波前级衰减 + 限幅器 + 播放中热切换。
   - 内置 5 套预设：
     - `AirPods 4 · 清透均衡（推荐）`
     - `AirPods 4 · 弹性低频（律动）`
     - `AirPods 4 · 极致人声（贴耳）`
     - `AirPods 4 · 深夜暖柔（耐听）`
     - `原声直通（等响度对比）`
2. **滚动歌词双源与首句定位修复**（`patches/synced-lyrics.mjs`）
   - **`YTMusic` 原生源与选源优先级**：将 `fetchBrowse` 改走主进程 IPC `net.fetch` 优先直连 `music.youtube.com/youtubei/v1/browse`（`credentials: "omit"`，彻底避开第三方代理 `ytmbrowseproxy.zvz.be` / `b-ytmbrowseproxy.zvz.be` 的 `502`/`525` 故障，失败时自动回退代理），并将 `00:00.00` 首句占位行的 `duration` 由 `0` 修正为首句时间（避免前奏期间无 `current` 行）；同时修复原版选源打分导致 `LRCLib` 反而盖过 `YTMusic` 官方滚动歌词的问题，并在视频（MV）模式且官方仅提供静态原歌词时优先展示官方静态歌词与翻译，避免强行套用错位的音频滚动时间轴。
   - **`LRCLib` 源**：复用内置繁简转换支持繁体/简体歌手与歌名互配（修复 `周杰倫` vs `周杰伦` 相似度 `0.822 <= 0.9` 被误杀），支持括号与合作艺人别名拆分（如 `Jay Chou (周杰倫)`、`feat.`）；对中日韩歌曲在时长窗口内优先非纯音乐的**原生语种**带时间轴歌词（防止命中罗马音 LRC 导致翻译崩坏），并在 MV 标题被本地化/罗马音化时自动从 `alternativeTitle` 提取原语种歌名补搜（如 `odoriko` MV → `踊り子`，同时对 `English Ver.` 等英文版防误切）。
   - **打开/切歌首句定位防偏移与虚拟列表漂移修复**：修复 `VList`（`virtua`）在 `viewportSize === 0` 时提前居中产生正向偏移、平滑滚动（`y === vf`）期间 `g` 偏移量因 `scrollEnd` 误判 `v !== hf` 永久泄漏（导致连播几首歌后首句 `♪` 不断下沉至中间甚至底部）及触底/触顶平滑滚动不触发 `scrollEnd` 导致旧 `scrollToRange` 残留的问题；同时保证手动滚动结束时正确触发状态刷新并移除虚拟列表滚动期 `pointer-events: none` 拦截（修复下滑后无法点击歌词跳转与 150ms 滚动防抖点击丢失），修复切歌或 `0:00` 时旧行索引 `d` 未重置以及异步翻译撑高行高导致的初始漂移，用户手动滚动后立即让渡控制权。
   - **歌词翻译防限流、云端精译与本地覆写**：打开歌词页时对整首歌去重后一次性预翻合批（由边滚边发 10~25 次压降至每首 1 次请求，超长歌词串行节流），目标为中文时自动跳过非日韩歌曲的纯中文/纯符号行；对非 429 瞬时网络错误自动轻量重试 1 次，429 限流改为 30s 起步温和退避且防重复翻倍，批翻行数不匹配时自动过滤空行并二分拆批，同时杜绝空译文写入缓存并改为 LRU 命中保活；支持通过 `cloudTranslationBaseUrl`（默认指向本仓库独立 `lyrics-data` 分支的 `raw.githubusercontent.com`）按 `videoId` + 歌词正文哈希双索引动态拉取高质量中文精译（本地缓存 7 天，命中即 0ms 显示、未收录自动回落 Google 翻译），同时支持 `profile/custom-translations.json` 本地静态覆写（值为 `""` 时静默隐藏拟声词翻译）。
3. **播控与界面交互优化**（`patches/player-controls.mjs`）
   - 将播放栏及全屏控台的「上一曲」按钮（`|<`）改为**单击直接切上一首**（绕过 YouTube Music 原生 >5 秒先回 `0:00` 的二段式行为）；队列第一首没有上一首时仍保留回到开头。
   - 点赞或取消点赞音乐后静默拦截「已保存到赞过的音乐 / 已从赞过的音乐中移除」提示条（从 `yt-action` 事件与 `ytmusic-popup-container` 双层前置拦截，避免残留 `duration=0` 提示条遮挡界面；仍完整保留添加到自建歌单、队列与异常等其他提示）。
4. **精调滚动歌词主题 CSS**（`profile/synced-lyrics-custom.css`）
   - 优化字号、行高、边距与长行折行，并隐藏顶部 `lyrics-picker` 切换栏。
5. **插件与偏好配置模板**（`profile/config.template.json`）
   - 启用 `synced-lyrics`（自动滚动歌词优先 + 中文翻译）、`equalizer`、`album-color-theme`、`ambient-mode`、`blur-nav-bar`、`precise-volume`、`sponsorblock`、`do-not-track`、`navigation`。
   - 自动写入 `autoUpdates: false` 防止客户端自动升级冲掉补丁；保留目标机原有登录态 `Cookies`、窗口位置与音量，不跨机携带硬编码路径或隐私数据。

---

## 新电脑快速上手

先安装原版 **Pear Desktop `3.12.1`** 并打开登录自己的 Google 账号（让客户端先初始化一次配置目录）。

### macOS

```bash
git clone git@github.com:xSCx/pear-ytm-profile.git
cd pear-ytm-profile
npm run apply:restart
```

自动完成：退出 App → 首次备份原版 `app.asar` 与 `Info.plist` → 复制 CSS 并更新本机路径 → 深合并 `config.json` → 打入 EQ 与歌词补丁 → 同步 `ElectronAsarIntegrity` 哈希 → `codesign` ad-hoc 重签名 → 重启 App。

### Windows（PowerShell / Git Bash）

```powershell
git clone git@github.com:xSCx/pear-ytm-profile.git
cd pear-ytm-profile
npm run apply:restart
```

- 自动查找默认安装路径（`%LOCALAPPDATA%\Programs\youtube-music\resources\app.asar`、`%ProgramFiles%\YouTube Music\resources\app.asar` 等）及配置目录（`%APPDATA%\YouTube Music`）。
- 若使用 **Portable 便携版** 或自定义安装目录，手动传 `--asar`：
  ```powershell
  node scripts/apply.mjs --asar "D:\Apps\YouTubeMusic\resources\app.asar" --restart
  ```
- Pear Desktop `3.12.1` 未启用 Electron `EnableEmbeddedAsarIntegrityValidation` fuse，直接修补 `resources\app.asar` 即可生效。

---

## 常用选项与回滚

```bash
# 以后修改了 EQ / CSS / 补丁，在另一台电脑拉取后幂等重跑即可
git pull && npm run apply:restart

# 仅同步 CSS 和 config.json，不动 app.asar（例如先升级了新版本客户端时）
npm run apply:config

# Windows 台式音箱等不想打 EQ 补丁时，可只应用歌词修复与配置
node scripts/apply.mjs --no-eq --restart

# 一键恢复原版 app.asar（备份保存在本地 backups/，不入 Git）
npm run restore:restart

# 运行本地自检测试（不改动当前已安装的客户端）
npm test
```

## 隐私与安全边界

- 仓库中**不包含**任何 `Cookies`、OAuth Token、播放历史、`api-server` 密钥、原版 `app.asar` 或个人绝对路径。
- 本机备份全部写入被 `.gitignore` 忽略的 `backups/` 目录。
- 若目标 Mac 已安装 `youtube-music-bridge` 补丁，脚本会自动检测并安全中止，避免误覆盖本地歌单桥接。
