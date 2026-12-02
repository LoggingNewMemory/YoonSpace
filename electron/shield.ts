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

import { ElectronBlocker } from "@ghostery/adblocker-electron";
import { session } from "electron";
import * as fs from "fs";
import * as path from "path";
import type {
  BlockedItem,
  ShieldSettings,
  ShieldStats,
  TabBreakdown,
} from "../src/types";
import { emitToUI, ensureDir, getCacheDir, getResourcePath } from "./state";
import { loadConfig, saveConfig } from "./storage";

let blocker: ElectronBlocker | null = null;
let blockerAttached = false;
let totalBlocked = 0;
const totalBreakdown: TabBreakdown = { total: 0, trackers: 0, ads: 0, miners: 0 };
const tabBlocked = new Map<string, number>();
const tabBreakdown = new Map<string, TabBreakdown>();
const recentBlocked: BlockedItem[] = [];
const webContentsToTab = new Map<number, string>();

function getSettings(): ShieldSettings {
  const cfg = loadConfig();
  return (
    cfg.shield_settings ?? {
      enabled: true,
      block_trackers: true,
      upgrade_https: true,
      aggressive_sandbox: false,
    }
  );
}

function saveSettings(settings: ShieldSettings): void {
  const cfg = loadConfig();
  cfg.shield_settings = settings;
  saveConfig(cfg);
}

export function registerShieldWebContents(webContentsId: number, tabId: string): void {
  webContentsToTab.set(webContentsId, tabId);
}

export function unregisterShieldWebContents(webContentsId: number): void {
  webContentsToTab.delete(webContentsId);
}

function classifyUrl(rawUrl: string): "trackers" | "miners" | "ads" {
  const lower = rawUrl.toLowerCase();
  if (lower.includes("coinhive") || lower.includes("miner") || lower.includes("cryptonight")) {
    return "miners";
  }
  if (
    lower.includes("analytics") ||
    lower.includes("telemetry") ||
    lower.includes("tracker") ||
    lower.includes("pixel") ||
    lower.includes("beacon") ||
    lower.includes("sentry") ||
    lower.includes("hotjar")
  ) {
    return "trackers";
  }
  return "ads";
}

export function recordShieldBlock(tabId: string, blockedUrl: string, category?: string): void {
  const cat =
    category === "trackers" || category === "miners" || category === "ads"
      ? category
      : classifyUrl(blockedUrl);

  totalBlocked += 1;
  totalBreakdown.total += 1;
  totalBreakdown[cat] += 1;

  const rootTab = tabId.replace(/_(left|right)$/, "");
  tabBlocked.set(rootTab, (tabBlocked.get(rootTab) ?? 0) + 1);
  const tb = tabBreakdown.get(rootTab) ?? { total: 0, trackers: 0, ads: 0, miners: 0 };
  tb.total += 1;
  tb[cat] += 1;
  tabBreakdown.set(rootTab, tb);

  let domain = blockedUrl;
  try {
    domain = new URL(blockedUrl).hostname;
  } catch {}

  recentBlocked.unshift({
    url: blockedUrl,
    domain,
    category: cat,
    filter: "shield",
    timestamp: Date.now(),
  });
  if (recentBlocked.length > 100) recentBlocked.length = 100;

  emitToUI("shield-blocked-event", {
    tab_id: rootTab,
    url: blockedUrl,
    category: cat,
    tab_count: tb.total,
    total_count: totalBlocked,
    tab_breakdown: { ...tb },
  });
}

export async function initShieldEngine(): Promise<void> {
  const settings = getSettings();
  const shieldCacheDir = ensureDir(path.join(getCacheDir(), "shield"));
  const cacheBin = path.join(shieldCacheDir, "engine.bin");

  try {
    if (fs.existsSync(cacheBin)) {
      const buf = fs.readFileSync(cacheBin);
      blocker = ElectronBlocker.deserialize(buf);
    } else {
      const lists = [
        getResourcePath("shield", "brave-main-list.txt"),
        getResourcePath("shield", "easyprivacy.txt"),
        getResourcePath("shield", "coin-miners.txt"),
        getResourcePath("shield", "brave-unbreak.txt"),
      ];
      const combined = lists
        .filter((p) => fs.existsSync(p))
        .map((p) => fs.readFileSync(p, "utf-8"))
        .join("\n");

      blocker = ElectronBlocker.parse(combined, {
        enableCompression: true,
      });
      try {
        fs.writeFileSync(cacheBin, blocker.serialize());
      } catch {
        // non-fatal
      }
    }

    if (blocker) {
      blocker.on("request-blocked", (request) => {
        const wcId = (request as unknown as { webContentsId?: number }).webContentsId;
        const tabId = (wcId !== undefined && webContentsToTab.get(wcId)) || "active";
        recordShieldBlock(tabId, request.url);
      });
      if (settings.enabled && !blockerAttached) {
        attachBlocker();
      }
    }
  } catch (err) {
    console.warn("Shield engine init warning:", err);
  }
}

function attachBlocker(): void {
  if (!blocker || blockerAttached) return;
  const ses = session.defaultSession;
  blocker.enableBlockingInSession(ses);
  blockerAttached = true;
}

function detachBlocker(): void {
  if (!blocker || !blockerAttached) return;
  try {
    blocker.disableBlockingInSession(session.defaultSession);
  } catch {
    // ignore
  }
  blockerAttached = false;
}

export function applyShieldSessionState(): void {
  const s = getSettings();
  if (s.enabled) {
    attachBlocker();
  } else {
    detachBlocker();
  }
}

export function getShieldStats(): ShieldStats {
  const s = getSettings();
  return {
    ...s,
    total_blocked: totalBlocked,
    total_breakdown: { ...totalBreakdown },
    tab_blocked: Object.fromEntries(tabBlocked.entries()),
    tab_breakdown: Object.fromEntries(
      Array.from(tabBreakdown.entries()).map(([k, v]) => [k, { ...v }])
    ),
    recent_blocked: [...recentBlocked],
  };
}

export function updateShieldSettings(settings: ShieldSettings): ShieldStats {
  saveSettings(settings);
  applyShieldSessionState();
  return getShieldStats();
}

export function toggleShield(enabled: boolean): boolean {
  const s = getSettings();
  s.enabled = enabled;
  saveSettings(s);
  applyShieldSessionState();
  return enabled;
}

export function toggleShieldTrackers(enabled: boolean): boolean {
  const s = getSettings();
  s.block_trackers = enabled;
  saveSettings(s);
  return enabled;
}

export function toggleShieldHttps(enabled: boolean): boolean {
  const s = getSettings();
  s.upgrade_https = enabled;
  saveSettings(s);
  return enabled;
}

export function toggleShieldSandbox(enabled: boolean): boolean {
  const s = getSettings();
  s.aggressive_sandbox = enabled;
  saveSettings(s);
  return enabled;
}

export function getTabShieldCount(tabId: string): number {
  return tabBlocked.get(tabId.replace(/_(left|right)$/, "")) ?? 0;
}

export function getTabShieldBreakdown(tabId: string): TabBreakdown {
  return (
    tabBreakdown.get(tabId.replace(/_(left|right)$/, "")) ?? {
      total: 0,
      trackers: 0,
      ads: 0,
      miners: 0,
    }
  );
}

export function checkShieldUrl(rawUrl: string): boolean {
  const s = getSettings();
  if (!s.enabled || !blocker) return false;
  try {
    const res = blocker.match({ url: rawUrl, type: "script", sourceUrl: rawUrl } as never);
    return Boolean(res?.match);
  } catch {
    return false;
  }
}

export function isUpgradeHttpsEnabled(): boolean {
  return getSettings().upgrade_https;
}

export function isAggressiveSandboxEnabled(): boolean {
  return getSettings().aggressive_sandbox;
}

export function getCosmeticResources(rawUrl?: string): { styles: string[]; scripts: string[] } {
  const s = getSettings();
  if (!s.enabled || !blocker || !rawUrl) {
    return { styles: [], scripts: [] };
  }
  try {
    const u = new URL(rawUrl);
    const res = blocker.getCosmeticsFilters({
      url: rawUrl,
      domain: u.hostname,
      hostname: u.hostname,
      classes: [],
      ids: [],
      hrefs: [],
    });
    return {
      styles: res.styles ? [res.styles] : [],
      scripts: res.scripts ?? [],
    };
  } catch {
    return { styles: [], scripts: [] };
  }
}
