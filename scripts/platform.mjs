import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export function detectPaths(cliOpts = {}) {
  const platform = process.platform;
  const home = os.homedir();

  if (platform === "darwin") {
    const candidates = [
      cliOpts.appPath,
      "/Applications/YouTube Music.app",
      path.join(home, "Applications", "YouTube Music.app"),
    ].filter(Boolean);
    let appPath = candidates.find((p) => fs.existsSync(p)) || candidates[0];
    let asarPath = path.join(appPath, "Contents", "Resources", "app.asar");
    let infoPlistPath = path.join(appPath, "Contents", "Info.plist");
    let exePath = path.join(appPath, "Contents", "MacOS", "YouTube Music");

    if (cliOpts.asarPath) {
      asarPath = path.resolve(cliOpts.asarPath);
      const bundleMatch = asarPath.match(/^(.*\.app)[/\\]Contents[/\\]Resources[/\\]app\.asar$/);
      if (bundleMatch) {
        appPath = bundleMatch[1];
        infoPlistPath = path.join(appPath, "Contents", "Info.plist");
        exePath = path.join(appPath, "Contents", "MacOS", "YouTube Music");
      } else {
        appPath = path.dirname(asarPath);
        infoPlistPath = null;
        exePath = null;
      }
    }

    const configDir =
      cliOpts.configDir || path.join(home, "Library", "Application Support", "YouTube Music");
    return {
      platform,
      appPath,
      asarPath,
      infoPlistPath,
      exePath,
      configDir,
      configPath: path.join(configDir, "config.json"),
    };
  }

  if (platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA || path.join(home, "AppData", "Local");
    const appData = process.env.APPDATA || path.join(home, "AppData", "Roaming");
    const programFiles = process.env.ProgramFiles || "C:\\Program Files";
    const programFilesX86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";

    const dirCandidates = [
      cliOpts.appPath,
      path.join(localAppData, "Programs", "youtube-music"),
      path.join(localAppData, "Programs", "YouTube Music"),
      path.join(programFiles, "YouTube Music"),
      path.join(programFiles, "youtube-music"),
      path.join(programFilesX86, "YouTube Music"),
    ].filter(Boolean);

    let asarPath = cliOpts.asarPath || null;
    let appDir = null;

    if (asarPath) {
      appDir = path.dirname(path.dirname(asarPath));
    } else {
      for (const dir of dirCandidates) {
        const candidateAsar = path.join(dir, "resources", "app.asar");
        if (fs.existsSync(candidateAsar)) {
          appDir = dir;
          asarPath = candidateAsar;
          break;
        }
      }
      if (!asarPath) {
        appDir = dirCandidates[0];
        asarPath = path.join(appDir, "resources", "app.asar");
      }
    }

    const exeCandidates = [
      path.join(appDir, "YouTube Music.exe"),
      path.join(appDir, "youtube-music.exe"),
    ];
    const exePath = exeCandidates.find((p) => fs.existsSync(p)) || exeCandidates[0];

    const configCandidates = [
      cliOpts.configDir,
      path.join(appData, "YouTube Music"),
      path.join(appData, "youtube-music"),
    ].filter(Boolean);
    const configDir = configCandidates.find((p) => fs.existsSync(p)) || configCandidates[0];

    return {
      platform,
      appPath: appDir,
      asarPath,
      infoPlistPath: null,
      exePath,
      configDir,
      configPath: path.join(configDir, "config.json"),
    };
  }

  // Linux fallback
  const xdgConfig = process.env.XDG_CONFIG_HOME || path.join(home, ".config");
  const configDir = cliOpts.configDir || path.join(xdgConfig, "YouTube Music");
  const linuxAsarCandidates = [
    cliOpts.asarPath,
    cliOpts.appPath ? path.join(cliOpts.appPath, "resources", "app.asar") : null,
    "/opt/YouTube Music/resources/app.asar",
    "/usr/lib/youtube-music/resources/app.asar",
  ].filter(Boolean);
  const asarPath = linuxAsarCandidates.find((p) => fs.existsSync(p)) || linuxAsarCandidates[0];
  return {
    platform,
    appPath: cliOpts.appPath || path.dirname(path.dirname(asarPath)),
    asarPath,
    infoPlistPath: null,
    exePath: null,
    configDir,
    configPath: path.join(configDir, "config.json"),
  };
}

export function isAppRunning(paths) {
  try {
    if (paths.platform === "darwin") {
      if (!paths.exePath) return false;
      const out = execFileSync("pgrep", ["-f", paths.exePath], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }).trim();
      return Boolean(out);
    }
    if (paths.platform === "win32") {
      const exeName = path.basename(paths.exePath || "YouTube Music.exe");
      const out = execFileSync(
        "tasklist",
        ["/FI", `IMAGENAME eq ${exeName}`, "/FO", "CSV", "/NH"],
        { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }
      );
      return out.toLowerCase().includes(exeName.toLowerCase());
    }
    const out = execFileSync("pgrep", ["-f", "youtube-music"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    return Boolean(out);
  } catch {
    return false;
  }
}

export async function quitAppGracefully(paths) {
  if (!isAppRunning(paths)) return false;
  console.log("正在关闭 YouTube Music ...");

  if (paths.platform === "darwin") {
    try {
      execFileSync("osascript", ["-e", 'tell application "YouTube Music" to quit'], {
        stdio: "ignore",
      });
    } catch {
      try {
        execFileSync("pkill", ["-f", paths.exePath], { stdio: "ignore" });
      } catch {
        // ignore
      }
    }
  } else if (paths.platform === "win32") {
    const exeName = path.basename(paths.exePath || "YouTube Music.exe");
    try {
      execFileSync("taskkill", ["/IM", exeName], { stdio: "ignore" });
    } catch {
      // ignore
    }
    for (let i = 0; i < 20; i++) {
      if (!isAppRunning(paths)) return true;
      await new Promise((r) => setTimeout(r, 250));
    }
    try {
      execFileSync("taskkill", ["/F", "/IM", exeName], { stdio: "ignore" });
    } catch {
      // ignore
    }
  }

  for (let i = 0; i < 40; i++) {
    if (!isAppRunning(paths)) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("等待 YouTube Music 退出超时，请手动完全退出（含托盘图标）后重试。");
}

export function launchApp(paths) {
  if (paths.platform === "darwin") {
    execFileSync("open", ["-a", paths.appPath], { stdio: "inherit" });
    return true;
  }
  if (paths.platform === "win32") {
    if (!paths.exePath || !fs.existsSync(paths.exePath)) {
      console.warn(`未找到可执行文件 (${paths.exePath})，请手动启动 YouTube Music。`);
      return false;
    }
    const child = spawn(paths.exePath, [], {
      detached: true,
      stdio: "ignore",
    });
    child.unref();
    return true;
  }
  console.log("请手动重新启动 YouTube Music。");
  return false;
}

export function updateMacAsarIntegrityAndSign(paths, newHeaderHash) {
  if (paths.platform !== "darwin") return { plistStatus: "skipped(non-macOS)", signed: false };
  if (!paths.infoPlistPath || !fs.existsSync(paths.infoPlistPath)) {
    return { plistStatus: "skipped(no Info.plist)", signed: false };
  }

  let plistStatus = "skipped";
  try {
    // Check whether ElectronAsarIntegrity exists in Info.plist before setting
    execFileSync(
      "/usr/libexec/PlistBuddy",
      ["-c", "Print :ElectronAsarIntegrity:Resources/app.asar:hash", paths.infoPlistPath],
      { stdio: "ignore" }
    );
    execFileSync(
      "/usr/libexec/PlistBuddy",
      [
        "-c",
        `Set :ElectronAsarIntegrity:Resources/app.asar:hash ${newHeaderHash}`,
        paths.infoPlistPath,
      ],
      { stdio: "ignore" }
    );
    plistStatus = "updated(PlistBuddy)";
  } catch {
    // Fallback to python3 plistlib if PlistBuddy wasn't available or key absent
    try {
      const py = `
import plistlib, sys
p, h = sys.argv[1], sys.argv[2]
with open(p, "rb") as f:
    data = plistlib.load(f)
integrity = data.get("ElectronAsarIntegrity")
if isinstance(integrity, dict) and "Resources/app.asar" in integrity:
    integrity["Resources/app.asar"]["hash"] = h
    with open(p, "wb") as f:
        plistlib.dump(data, f, fmt=plistlib.FMT_XML)
    print("updated(python3)")
else:
    print("skipped(no key)")
`;
      plistStatus = execFileSync("python3", ["-c", py, paths.infoPlistPath, newHeaderHash], {
        encoding: "utf8",
      }).trim();
    } catch {
      plistStatus = "skipped";
    }
  }

  execFileSync("codesign", ["--force", "--sign", "-", paths.appPath], { stdio: "inherit" });
  execFileSync("codesign", ["--verify", "--verbose=2", paths.appPath], { stdio: "inherit" });
  return { plistStatus, signed: true };
}
