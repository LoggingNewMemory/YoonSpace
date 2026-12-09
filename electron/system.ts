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

import { execFileSync, spawn, type ChildProcess } from "child_process";
import { app } from "electron";
import * as fs from "fs";
import * as os from "os";
import type {
  MemoryStats,
  PerformanceInfo,
  PerformancePreset,
} from "../src/types";
import { getNativeAddon } from "./nativeAddon";
import { emitToUI } from "./state";

let currentPreset: PerformancePreset = "balanced";
let prevCpuSample: { total: number; idle: number } | null = null;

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

let cachedPowerProfile: { at: number; active: string; available: string[] } | null = null;

function getSystemPowerProfile(force = false): { active: string; available: string[] } {
  const now = Date.now();
  if (!force && cachedPowerProfile && now - cachedPowerProfile.at < 15_000) {
    return { active: cachedPowerProfile.active, available: cachedPowerProfile.available };
  }
  try {
    const active = execFileSync("powerprofilesctl", ["get"], { encoding: "utf-8", timeout: 1500 }).trim();
    const listOut = execFileSync("powerprofilesctl", ["list"], { encoding: "utf-8", timeout: 1500 });
    const available: string[] = [];
    for (const line of listOut.split("\n")) {
      const m = line.match(/^\s*\*?\s*(power-saver|balanced|performance):/);
      if (m && !available.includes(m[1])) available.push(m[1]);
    }
    const res = {
      active: active || "balanced",
      available: available.length > 0 ? available : ["power-saver", "balanced", "performance"],
    };
    cachedPowerProfile = { at: now, ...res };
    return res;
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

// ---------- Event-Driven D-Bus Power Profile Watcher ----------
let powerProfileMonitor: ChildProcess | null = null;
let powerProfileWatcherStopped = false;

const POWER_PROFILE_DBUS_TARGETS = [
  { dest: "org.freedesktop.UPower.PowerProfiles", path: "/org/freedesktop/UPower/PowerProfiles" },
  { dest: "net.hadess.PowerProfiles", path: "/net/hadess/PowerProfiles" },
] as const;

function handleExternalProfileUpdate(profile: string): void {
  const nextPreset = profileToPreset(profile);
  const prevProfile = cachedPowerProfile?.active;
  cachedPowerProfile = {
    at: Date.now(),
    active: profile,
    available: cachedPowerProfile?.available ?? ["power-saver", "balanced", "performance"],
  };
  const changed = nextPreset !== currentPreset || prevProfile !== profile;
  currentPreset = nextPreset;
  if (changed) {
    emitToUI("performance-preset-changed", {
      preset: nextPreset,
      system_profile: profile,
    });
  }
}

function spawnGdbusPowerMonitor(targetIndex = 0): void {
  if (powerProfileWatcherStopped || process.platform !== "linux") return;
  const target = POWER_PROFILE_DBUS_TARGETS[targetIndex];
  if (!target) return;

  try {
    const child = spawn(
      "gdbus",
      ["monitor", "--system", "--dest", target.dest, "--object-path", target.path],
      { stdio: ["ignore", "pipe", "pipe"] }
    );
    powerProfileMonitor = child;

    let stdoutBuf = "";
    let receivedValidSignal = false;

    child.stdout?.on("data", (chunk: Buffer) => {
      stdoutBuf += chunk.toString("utf-8");
      const lines = stdoutBuf.split("\n");
      stdoutBuf = lines.pop() ?? "";
      for (const line of lines) {
        if (line.includes("PropertiesChanged") || line.includes("ActiveProfile")) {
          receivedValidSignal = true;
        }
        const match = line.match(/['"]ActiveProfile['"]\s*:\s*<['"]?(power-saver|balanced|performance)['"]?>/);
        if (match?.[1]) {
          handleExternalProfileUpdate(match[1]);
        }
      }
    });

    child.on("error", () => {
      if (powerProfileMonitor === child) powerProfileMonitor = null;
    });

    child.on("exit", () => {
      if (powerProfileMonitor === child) powerProfileMonitor = null;
      if (powerProfileWatcherStopped) return;
      // Fall back to legacy net.hadess.PowerProfiles if modern UPower target failed immediately
      if (!receivedValidSignal && targetIndex + 1 < POWER_PROFILE_DBUS_TARGETS.length) {
        spawnGdbusPowerMonitor(targetIndex + 1);
      }
    });
  } catch {
    powerProfileMonitor = null;
  }
}

export function startPowerProfileWatcher(): void {
  if (powerProfileMonitor || process.platform !== "linux") return;
  powerProfileWatcherStopped = false;
  spawnGdbusPowerMonitor(0);
}

export function stopPowerProfileWatcher(): void {
  powerProfileWatcherStopped = true;
  if (powerProfileMonitor) {
    try {
      powerProfileMonitor.kill();
    } catch {}
    powerProfileMonitor = null;
  }
}

function getSeedPids(): number[] {
  const pids = new Set<number>([process.pid]);
  try {
    for (const m of app.getAppMetrics()) {
      if (m.pid) pids.add(m.pid);
    }
  } catch {}
  return Array.from(pids);
}

let cachedTelemetry: { at: number; stats: MemoryStats } | null = null;
let inflightTelemetry: Promise<MemoryStats> | null = null;

export async function getTelemetry(): Promise<MemoryStats> {
  const now = Date.now();
  if (cachedTelemetry && now - cachedTelemetry.at < 4000) {
    return cachedTelemetry.stats;
  }
  if (inflightTelemetry) {
    return inflightTelemetry;
  }

  const task = (async (): Promise<MemoryStats> => {
    const addon = getNativeAddon();
    if (!addon) {
      throw new Error("Native addon (native/yoonshield.node) is not available. Run `npm run build:shield`.");
    }

    const res = await addon.collectMemoryTelemetry(getSeedPids());
    if (res.parsed_smaps) {
      const stats: MemoryStats = {
        resident_mb: res.resident_mb,
        total_rss_mb: res.total_rss_mb,
        shared_mb: res.shared_mb,
        virtual_mb: res.virtual_mb,
      };
      cachedTelemetry = { at: Date.now(), stats };
      return stats;
    }

    const mem = process.memoryUsage();
    const rssMb = Math.round((mem.rss / (1024 * 1024)) * 10) / 10;
    const privMb = Math.round((mem.heapUsed / (1024 * 1024)) * 10) / 10;
    const stats: MemoryStats = {
      resident_mb: privMb,
      total_rss_mb: rssMb,
      shared_mb: Math.max(0, Math.round((rssMb - privMb) * 10) / 10),
      virtual_mb: rssMb,
    };
    cachedTelemetry = { at: Date.now(), stats };
    return stats;
  })();

  inflightTelemetry = task;
  try {
    return await task;
  } finally {
    if (inflightTelemetry === task) {
      inflightTelemetry = null;
    }
  }
}

export async function getPerformanceInfo(): Promise<PerformanceInfo> {
  const cpus = os.cpus();
  const mem = readMemInfoMb();
  const telemetry = await getTelemetry();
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
  };
}

export async function setPerformancePreset(preset: PerformancePreset): Promise<PerformanceInfo> {
  currentPreset = preset;
  const targetProfile = presetToProfile(preset);
  try {
    execFileSync("powerprofilesctl", ["set", targetProfile], { timeout: 2000 });
    cachedPowerProfile = null;
  } catch (err) {
    console.warn(`powerprofilesctl set ${targetProfile} failed:`, err);
  }
  return getPerformanceInfo();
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
