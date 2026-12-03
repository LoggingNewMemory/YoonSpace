// YoonSpace - A lightweight browser for Engineers
// Copyright (C) 2026 Kana Wesley Yamada
//
// This program is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// This program is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with this program.  If not, see <https://www.gnu.org/licenses/>.

import { execFileSync } from "child_process";
import { app, session, WebContentsView } from "electron";
import * as fs from "fs";
import * as os from "os";
import type {
  MemoryOptimizationResult,
  MemoryStats,
  PerformanceInfo,
  PerformancePreset,
} from "../src/types";
import { getMainWindow } from "./state";
import { suspendInactiveTabs } from "./webviewManager";

let currentPreset: PerformancePreset = "balanced";
let tabSaverEnabled = true;
let prevCpuSample: { total: number; idle: number } | null = null;

// Periodic Tab Saver sweep every 30s for tabs idle > 5 minutes
setInterval(() => {
  if (tabSaverEnabled) {
    suspendInactiveTabs(5 * 60 * 1000);
  }
}, 30_000);

export function isTabSaverEnabled(): boolean {
  return tabSaverEnabled;
}

function getActiveGpuName(): string {
  try {
    const cards = fs.readdirSync("/sys/class/drm").filter((c) => /^card\d+$/.test(c));
    for (const card of cards) {
      const vendorPath = `/sys/class/drm/${card}/device/vendor`;
      if (fs.existsSync(vendorPath)) {
        const vendor = fs.readFileSync(vendorPath, "utf-8").trim().toLowerCase();
        if (vendor === "0x10de") return "NVIDIA GPU (Chromium Vulkan/GL)";
        if (vendor === "0x1002") return "AMD Radeon GPU (Chromium Mesa)";
        if (vendor === "0x8086") return "Intel Integrated GPU (Chromium Mesa)";
      }
    }
  } catch {
    // ignore
  }
  return "Chromium Hardware GPU";
}

function readCpuUsagePct(): number {
  try {
    const stat = fs.readFileSync("/proc/stat", "utf-8");
    const cpuLine = stat.split("\n").find((l) => l.startsWith("cpu "));
    if (!cpuLine) return 0;
    const nums = cpuLine
      .trim()
      .split(/\s+/)
      .slice(1)
      .map((n) => Number(n) || 0);
    const idle = (nums[3] || 0) + (nums[4] || 0);
    const total = nums.reduce((a, b) => a + b, 0);
    if (prevCpuSample && total > prevCpuSample.total) {
      const dTotal = total - prevCpuSample.total;
      const dIdle = idle - prevCpuSample.idle;
      prevCpuSample = { total, idle };
      return Math.max(0, Math.min(100, Math.round(((dTotal - dIdle) / dTotal) * 1000) / 10));
    }
    prevCpuSample = { total, idle };
  } catch {
    // ignore
  }
  const load1 = os.loadavg()[0] || 0;
  return Math.min(100, Math.round((load1 / Math.max(1, os.cpus().length)) * 1000) / 10);
}

function readMemInfoMb(): { totalMb: number; usedMb: number } {
  try {
    const raw = fs.readFileSync("/proc/meminfo", "utf-8");
    let totalKb = 0;
    let availKb = 0;
    for (const line of raw.split("\n")) {
      if (line.startsWith("MemTotal:")) totalKb = parseInt(line.split(/\s+/)[1] || "0", 10);
      else if (line.startsWith("MemAvailable:")) availKb = parseInt(line.split(/\s+/)[1] || "0", 10);
    }
    if (totalKb > 0) {
      return {
        totalMb: Math.round(totalKb / 1024),
        usedMb: Math.max(0, Math.round((totalKb - availKb) / 1024)),
      };
    }
  } catch {
    // ignore
  }
  const totalMb = Math.round(os.totalmem() / (1024 * 1024));
  const freeMb = Math.round(os.freemem() / (1024 * 1024));
  return { totalMb, usedMb: Math.max(0, totalMb - freeMb) };
}

function getSystemPowerProfile(): { active: string; available: string[] } {
  try {
    const active = execFileSync("powerprofilesctl", ["get"], { encoding: "utf-8", timeout: 1500 }).trim();
    const listOut = execFileSync("powerprofilesctl", ["list"], { encoding: "utf-8", timeout: 1500 });
    const available: string[] = [];
    for (const line of listOut.split("\n")) {
      const m = line.match(/^\s*\*?\s*(power-saver|balanced|performance):/);
      if (m && !available.includes(m[1])) available.push(m[1]);
    }
    return {
      active: active || "balanced",
      available: available.length > 0 ? available : ["power-saver", "balanced", "performance"],
    };
  } catch {
    return {
      active: currentPreset === "battery" ? "power-saver" : currentPreset,
      available: ["power-saver", "balanced", "performance"],
    };
  }
}

function profileToPreset(profile: string): PerformancePreset {
  if (profile === "power-saver") return "battery";
  if (profile === "performance") return "performance";
  return "balanced";
}

function presetToProfile(preset: PerformancePreset): string {
  if (preset === "battery") return "power-saver";
  if (preset === "performance") return "performance";
  return "balanced";
}

function collectYoonSpacePids(): number[] {
  const pids = new Set<number>([process.pid]);
  try {
    for (const m of app.getAppMetrics()) {
      if (m.pid) pids.add(m.pid);
    }
  } catch {}
  const queue = Array.from(pids);
  while (queue.length > 0) {
    const cur = queue.shift()!;
    const taskDir = `/proc/${cur}/task`;
    try {
      for (const tid of fs.readdirSync(taskDir)) {
        const chFile = `${taskDir}/${tid}/children`;
        if (fs.existsSync(chFile)) {
          for (const part of fs.readFileSync(chFile, "utf-8").trim().split(/\s+/)) {
            const childPid = parseInt(part, 10);
            if (childPid > 0 && !pids.has(childPid)) {
              pids.add(childPid);
              queue.push(childPid);
            }
          }
        }
      }
    } catch {}
  }
  return Array.from(pids);
}

let cachedTelemetry: { at: number; stats: MemoryStats } | null = null;

export function getTelemetry(): MemoryStats {
  const now = Date.now();
  if (cachedTelemetry && now - cachedTelemetry.at < 4000) {
    return cachedTelemetry.stats;
  }

  let totalPssKb = 0;
  let totalPrivateKb = 0;
  let totalRssKb = 0;
  let parsedSmaps = false;

  try {
    const pids = collectYoonSpacePids();
    for (const pid of pids) {
      const smapsPath = `/proc/${pid}/smaps_rollup`;
      if (fs.existsSync(smapsPath)) {
        try {
          const raw = fs.readFileSync(smapsPath, "utf-8");
          parsedSmaps = true;
          for (const line of raw.split("\n")) {
            if (line.startsWith("Pss:")) totalPssKb += parseInt(line.split(/\s+/)[1] || "0", 10);
            else if (line.startsWith("Rss:")) totalRssKb += parseInt(line.split(/\s+/)[1] || "0", 10);
            else if (line.startsWith("Private_Dirty:") || line.startsWith("Private_Clean:")) {
              totalPrivateKb += parseInt(line.split(/\s+/)[1] || "0", 10);
            }
          }
        } catch {
          // ignore unreadable pid
        }
      }
    }
  } catch {
    const mem = process.memoryUsage();
    totalRssKb = mem.rss / 1024;
    totalPrivateKb = mem.heapUsed / 1024;
    totalPssKb = totalRssKb;
  }

  const truePssMb = Math.round((totalPssKb / 1024) * 10) / 10;
  const privateMb = Math.round((totalPrivateKb / 1024) * 10) / 10;
  const sharedMb = parsedSmaps
    ? Math.max(0, Math.round((truePssMb - privateMb) * 10) / 10)
    : Math.max(0, Math.round(((totalRssKb - totalPrivateKb) / 1024) * 10) / 10);

  const stats: MemoryStats = {
    resident_mb: privateMb,
    total_rss_mb: truePssMb,
    shared_mb: sharedMb,
    virtual_mb: Math.round((totalRssKb / 1024) * 10) / 10,
    gpu_renderer: getActiveGpuName(),
  };
  cachedTelemetry = { at: now, stats };
  return stats;
}

export function getPerformanceInfo(): PerformanceInfo {
  const cpus = os.cpus();
  const mem = readMemInfoMb();
  const telemetry = getTelemetry();
  const power = getSystemPowerProfile();
  currentPreset = profileToPreset(power.active);

  let governor = "schedutil";
  let epp: string | undefined;
  let freqMhz = cpus[0]?.speed || 2400;
  let cpuDriver: string | undefined;

  try {
    const govP = "/sys/devices/system/cpu/cpu0/cpufreq/scaling_governor";
    if (fs.existsSync(govP)) governor = fs.readFileSync(govP, "utf-8").trim();
    const eppP = "/sys/devices/system/cpu/cpu0/cpufreq/energy_performance_preference";
    if (fs.existsSync(eppP)) epp = fs.readFileSync(eppP, "utf-8").trim();
    const freqP = "/sys/devices/system/cpu/cpu0/cpufreq/scaling_cur_freq";
    if (fs.existsSync(freqP)) {
      const khz = parseInt(fs.readFileSync(freqP, "utf-8").trim(), 10);
      if (khz > 0) freqMhz = Math.round(khz / 1000);
    }
    const drvP = "/sys/devices/system/cpu/cpu0/cpufreq/scaling_driver";
    if (fs.existsSync(drvP)) cpuDriver = fs.readFileSync(drvP, "utf-8").trim();
  } catch {}

  let batterySupported = false;
  let batteryPercent: number | undefined;
  let batteryStatus: string | undefined;
  let isAcConnected = true;

  try {
    const psDir = "/sys/class/power_supply";
    if (fs.existsSync(psDir)) {
      const entries = fs.readdirSync(psDir);
      const bat = entries.find((e) => e.startsWith("BAT"));
      if (bat) {
        batterySupported = true;
        const capP = `${psDir}/${bat}/capacity`;
        const statP = `${psDir}/${bat}/status`;
        if (fs.existsSync(capP)) batteryPercent = Number(fs.readFileSync(capP, "utf-8").trim());
        if (fs.existsSync(statP)) {
          batteryStatus = fs.readFileSync(statP, "utf-8").trim();
          isAcConnected = batteryStatus !== "Discharging";
        }
      }
    }
  } catch {}

  return {
    current_preset: currentPreset,
    system_profile: power.active,
    available_profiles: power.available,
    cpu_governor: governor,
    cpu_epp: epp,
    cpu_model: cpus[0]?.model || "Linux CPU",
    cpu_cores: cpus.length || 4,
    cpu_usage_pct: readCpuUsagePct(),
    cpu_freq_mhz: freqMhz,
    ram_used_mb: mem.usedMb,
    ram_total_mb: mem.totalMb,
    yoonspace_ram_mb: telemetry.total_rss_mb,
    battery_supported: batterySupported,
    battery_percent: batteryPercent,
    battery_status: batteryStatus,
    is_ac_connected: isAcConnected,
    driver_info: cpuDriver ? `${cpuDriver} • Chromium Blink` : "Chromium Blink + V8",
    tab_saver_enabled: tabSaverEnabled,
  };
}

export function setPerformancePreset(preset: PerformancePreset): PerformanceInfo {
  currentPreset = preset;
  const targetProfile = presetToProfile(preset);
  try {
    execFileSync("powerprofilesctl", ["set", targetProfile], { timeout: 2000 });
  } catch (err) {
    console.warn(`powerprofilesctl set ${targetProfile} failed:`, err);
  }
  return getPerformanceInfo();
}

export async function optimizeSystemMemory(): Promise<MemoryOptimizationResult> {
  const before = getTelemetry().total_rss_mb;
  const suspended = suspendInactiveTabs(10_000);
  try {
    await session.defaultSession.clearCache();
    if (typeof global.gc === "function") {
      global.gc();
    }
  } catch {}
  const after = getTelemetry().total_rss_mb;
  const freed = Math.max(0, Math.round((before - after) * 10) / 10);
  return {
    freed_mb: freed,
    before_mb: before,
    after_mb: after,
    status:
      suspended > 0
        ? `Suspended ${suspended} idle tab(s) & trimmed Chromium cache`
        : "Chromium cache & V8 heap trimmed",
  };
}

export function setTabSaverMode(enabled: boolean): boolean {
  tabSaverEnabled = enabled;
  if (enabled) {
    suspendInactiveTabs(5 * 60 * 1000);
  }
  return enabled;
}

export function isDefaultBrowser(): boolean {
  try {
    const cur = execFileSync("xdg-settings", ["get", "default-web-browser"], {
      encoding: "utf-8",
      timeout: 2000,
    }).trim();
    return cur === "yoonspace.desktop";
  } catch {
    return app.isDefaultProtocolClient("http") && app.isDefaultProtocolClient("https");
  }
}

export function setAsDefaultBrowser(): boolean {
  try {
    app.setAsDefaultProtocolClient("http");
    app.setAsDefaultProtocolClient("https");
  } catch {}
  try {
    execFileSync("xdg-settings", ["set", "default-web-browser", "yoonspace.desktop"], {
      timeout: 3000,
    });
    execFileSync(
      "xdg-mime",
      [
        "default",
        "yoonspace.desktop",
        "x-scheme-handler/http",
        "x-scheme-handler/https",
        "text/html",
        "application/xhtml+xml",
      ],
      { timeout: 3000 }
    );
    return true;
  } catch {
    return isDefaultBrowser();
  }
}

// ---------- Overlay Toast Notification (Chromium WebContentsView) ----------
let toastView: WebContentsView | null = null;
let toastRightOffset = 16;
let toastHideTimer: NodeJS.Timeout | null = null;

function positionToastView(): void {
  const win = getMainWindow();
  if (!win || !toastView) return;
  const bounds = win.getContentBounds();
  const width = 340;
  const height = 84;
  const x = Math.max(0, bounds.width - toastRightOffset - width);
  const y = 116;
  toastView.setBounds({ x, y, width, height });
}

export function showOverlayNotification(
  title: string,
  message: string,
  notificationType: "info" | "success" | "error" | "download" = "info"
): void {
  const win = getMainWindow();
  if (!win) return;

  if (!toastView || toastView.webContents.isDestroyed()) {
    toastView = new WebContentsView({
      webPreferences: {
        contextIsolation: true,
        sandbox: true,
      },
    });
    toastView.setBackgroundColor("#00000000");
  }

  const accent =
    notificationType === "error"
      ? "#f87171"
      : notificationType === "success"
        ? "#4ade80"
        : notificationType === "download"
          ? "#60a5fa"
          : "#a78bfa";

  const esc = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  const html = `<!doctype html>
  <html><head><meta charset="utf-8"><style>
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: system-ui, -apple-system, sans-serif; }
    html, body { background: transparent; overflow: hidden; }
    .toast {
      margin: 4px;
      padding: 12px 14px;
      border-radius: 12px;
      background: rgba(18, 18, 24, 0.92);
      border: 1px solid rgba(255,255,255,0.12);
      border-left: 3px solid ${accent};
      color: #f4f4f5;
      box-shadow: 0 10px 25px rgba(0,0,0,0.45);
    }
    .title { font-size: 13px; font-weight: 600; margin-bottom: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .msg { font-size: 11.5px; color: #a1a1aa; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  </style></head>
  <body><div class="toast"><div class="title">${esc(title)}</div><div class="msg">${esc(message)}</div></div></body></html>`;

  void toastView.webContents.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);

  try {
    win.contentView.removeChildView(toastView);
  } catch {}
  win.contentView.addChildView(toastView);
  positionToastView();

  if (toastHideTimer) clearTimeout(toastHideTimer);
  toastHideTimer = setTimeout(() => {
    hideOverlayNotification();
  }, 4000);
}

export function hideOverlayNotification(): void {
  const win = getMainWindow();
  if (toastHideTimer) {
    clearTimeout(toastHideTimer);
    toastHideTimer = null;
  }
  if (win && toastView) {
    try {
      win.contentView.removeChildView(toastView);
    } catch {}
  }
}

export function setOverlayRightOffset(offset: number): void {
  toastRightOffset = Math.max(8, Math.round(offset));
  positionToastView();
}
