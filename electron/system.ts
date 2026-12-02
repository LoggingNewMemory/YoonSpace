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

let currentPreset: PerformancePreset = "balanced";
let tabSaverEnabled = true;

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

export function getTelemetry(): MemoryStats {
  let totalRssKb = 0;
  let totalAnonKb = 0;
  let totalSharedKb = 0;
  let totalVmKb = 0;

  try {
    const metrics = app.getAppMetrics();
    for (const m of metrics) {
      totalRssKb += m.memory.workingSetSize || 0;
      totalAnonKb += m.memory.privateBytes || m.memory.workingSetSize || 0;
      totalSharedKb += Math.max(0, (m.memory.workingSetSize || 0) - (m.memory.privateBytes || 0));
      totalVmKb += m.memory.workingSetSize || 0;
    }
  } catch {
    const mem = process.memoryUsage();
    totalRssKb = mem.rss / 1024;
    totalAnonKb = mem.heapUsed / 1024;
  }

  return {
    resident_mb: Math.round((totalAnonKb / 1024) * 10) / 10,
    total_rss_mb: Math.round((totalRssKb / 1024) * 10) / 10,
    shared_mb: Math.round((totalSharedKb / 1024) * 10) / 10,
    virtual_mb: Math.round((totalVmKb / 1024) * 10) / 10,
    gpu_renderer: getActiveGpuName(),
  };
}

export function getPerformanceInfo(): PerformanceInfo {
  const cpus = os.cpus();
  const totalMemMb = Math.round(os.totalmem() / (1024 * 1024));
  const freeMemMb = Math.round(os.freemem() / (1024 * 1024));
  const usedMemMb = Math.max(0, totalMemMb - freeMemMb);
  const telemetry = getTelemetry();

  let governor = "schedutil";
  try {
    const p = "/sys/devices/system/cpu/cpu0/cpufreq/scaling_governor";
    if (fs.existsSync(p)) governor = fs.readFileSync(p, "utf-8").trim();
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

  const load1 = os.loadavg()[0] || 0;
  const cpuUsagePct = Math.min(100, Math.round((load1 / Math.max(1, cpus.length)) * 1000) / 10);

  return {
    current_preset: currentPreset,
    system_profile: currentPreset === "battery" ? "power-saver" : currentPreset,
    available_profiles: ["power-saver", "balanced", "performance"],
    cpu_governor: governor,
    cpu_model: cpus[0]?.model || "Linux CPU",
    cpu_cores: cpus.length || 4,
    cpu_usage_pct: cpuUsagePct,
    cpu_freq_mhz: cpus[0]?.speed || 2400,
    ram_used_mb: usedMemMb,
    ram_total_mb: totalMemMb,
    yoonspace_ram_mb: telemetry.total_rss_mb,
    battery_supported: batterySupported,
    battery_percent: batteryPercent,
    battery_status: batteryStatus,
    is_ac_connected: isAcConnected,
    driver_info: "Chromium Blink + V8",
    tab_saver_enabled: tabSaverEnabled,
  };
}

export function setPerformancePreset(preset: PerformancePreset): PerformanceInfo {
  currentPreset = preset;
  return getPerformanceInfo();
}

export async function optimizeSystemMemory(): Promise<MemoryOptimizationResult> {
  const before = getTelemetry().total_rss_mb;
  try {
    await session.defaultSession.clearCache();
    if (typeof global.gc === "function") {
      global.gc();
    }
  } catch {}
  const after = getTelemetry().total_rss_mb;
  return {
    freed_mb: Math.max(0, Math.round((before - after) * 10) / 10),
    before_mb: before,
    after_mb: after,
    status: "Chromium cache & V8 heap trimmed",
  };
}

export function setTabSaverMode(enabled: boolean): boolean {
  tabSaverEnabled = enabled;
  return enabled;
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
