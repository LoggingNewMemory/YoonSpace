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

import { session } from "electron";
import * as fs from "fs";
import * as path from "path";
import type {
  BlockedItem,
  ShieldSettings,
  ShieldStats,
  TabBreakdown,
} from "../src/types";
import { emitToUI, ensureDir, getCacheDir, getResourcePath, isAuthFlowUrl, isGoogleAuthUrl } from "./state";
import { loadConfig, saveConfig } from "./storage";

interface NativeCheckResult {
  matched: boolean;
  redirect?: string;
  exception?: string;
  isTracker: boolean;
}

interface NativeCosmeticResult {
  hideSelectors: string[];
  injectedScript: string;
  generichide: boolean;
}

interface NativeShieldAddon {
  initEngines(
    mainLists: string[],
    trackerLists: string[],
    resourcesJsonPath: string,
    cacheDir: string
  ): boolean;
  checkUrl(
    url: string,
    sourceUrl: string,
    reqType: string,
    method: string,
    checkTrackers: boolean
  ): NativeCheckResult;
  getCosmeticResources(url: string): NativeCosmeticResult;
}

let nativeAddon: NativeShieldAddon | null = null;
let nativeReady = false;
let webRequestAttached = false;
let totalBlocked = 0;
const totalBreakdown: TabBreakdown = { total: 0, trackers: 0, ads: 0, miners: 0 };
const tabBlocked = new Map<string, number>();
const tabBreakdown = new Map<string, TabBreakdown>();
const recentBlocked: BlockedItem[] = [];
const webContentsToTab = new Map<number, string>();

function loadNativeAddon(): NativeShieldAddon | null {
  if (nativeAddon) return nativeAddon;
  const candidates = [
    path.join(process.cwd(), "native", "yoonshield.node"),
    path.join(__dirname, "..", "..", "native", "yoonshield.node"),
    path.join(process.resourcesPath || process.cwd(), "native", "yoonshield.node"),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        nativeAddon = require(p) as NativeShieldAddon;
        return nativeAddon;
      } catch (err) {
        console.warn(`Failed to load native shield addon at ${p}:`, err);
      }
    }
  }
  return null;
}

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

export function getTabIdForWebContents(wcId: number): string | undefined {
  return webContentsToTab.get(wcId);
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
    filter: "adblock-rust",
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

function mapResourceType(electronType: string): string {
  switch (electronType) {
    case "mainFrame":
      return "document";
    case "subFrame":
      return "sub_frame";
    case "stylesheet":
      return "stylesheet";
    case "script":
      return "script";
    case "image":
      return "image";
    case "font":
      return "font";
    case "object":
      return "object";
    case "xhr":
      return "xmlhttprequest";
    case "ping":
      return "ping";
    case "media":
      return "media";
    case "webSocket":
      return "websocket";
    default:
      return "other";
  }
}

export async function initShieldEngine(): Promise<void> {
  const addon = loadNativeAddon();
  if (!addon) {
    console.warn("Native adblock-rust addon (native/yoonshield.node) not found.");
    return;
  }

  const shieldCacheDir = ensureDir(path.join(getCacheDir(), "shield"));
  const mainLists = [
    getResourcePath("shield", "brave-main-list.txt"),
    getResourcePath("shield", "coin-miners.txt"),
    getResourcePath("shield", "brave-unbreak.txt"),
  ].filter((p) => fs.existsSync(p));
  const trackerLists = [getResourcePath("shield", "easyprivacy.txt")].filter((p) =>
    fs.existsSync(p)
  );
  const resourcesJson = getResourcePath("shield", "brave-resources.json");

  try {
    nativeReady = addon.initEngines(
      mainLists,
      trackerLists,
      fs.existsSync(resourcesJson) ? resourcesJson : "",
      shieldCacheDir
    );
    attachWebRequestHook();
  } catch (err) {
    console.warn("adblock-rust initEngines failed:", err);
  }
}

function attachWebRequestHook(): void {
  if (webRequestAttached) return;
  webRequestAttached = true;

  session.defaultSession.webRequest.onBeforeRequest({ urls: ["*://*/*"] }, (details, callback) => {
    const s = getSettings();
    if (!s.enabled || !nativeReady || !nativeAddon) {
      callback({ cancel: false });
      return;
    }

    const reqUrl = details.url;
    if (
      !reqUrl.startsWith("http://") &&
      !reqUrl.startsWith("https://") &&
      !reqUrl.startsWith("ws://") &&
      !reqUrl.startsWith("wss://")
    ) {
      callback({ cancel: false });
      return;
    }

    // Never block local dev / localhost, Google auth, or subrequests on active OAuth/SSO login pages
    if (
      reqUrl.startsWith("http://127.0.0.1") ||
      reqUrl.startsWith("http://localhost") ||
      isGoogleAuthUrl(reqUrl) ||
      (details.referrer && isAuthFlowUrl(details.referrer))
    ) {
      callback({ cancel: false });
      return;
    }

    const sourceUrl = details.referrer || reqUrl;
    const reqType = mapResourceType(details.resourceType || "other");

    try {
      const res = nativeAddon.checkUrl(
        reqUrl,
        sourceUrl,
        reqType,
        details.method || "GET",
        s.block_trackers
      );
      if (res.matched) {
        const tabId =
          (details.webContentsId !== undefined && webContentsToTab.get(details.webContentsId)) ||
          "active";
        recordShieldBlock(tabId, reqUrl, res.isTracker ? "trackers" : undefined);
        if (res.redirect) {
          callback({ redirectURL: res.redirect });
          return;
        }
        callback({ cancel: true });
        return;
      }
    } catch {
      // fall through
    }

    callback({ cancel: false });
  });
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
  return getShieldStats();
}

export function toggleShield(enabled: boolean): boolean {
  const s = getSettings();
  s.enabled = enabled;
  saveSettings(s);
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

export function checkShieldUrl(rawUrl: string, sourceUrl?: string, reqType?: string): boolean {
  const s = getSettings();
  if (!s.enabled || !nativeReady || !nativeAddon) return false;
  try {
    const res = nativeAddon.checkUrl(
      rawUrl,
      sourceUrl || rawUrl,
      reqType || "script",
      "GET",
      s.block_trackers
    );
    return res.matched;
  } catch {
    return false;
  }
}

export function isShieldEnabled(): boolean {
  return getSettings().enabled;
}

export function isBlockTrackersEnabled(): boolean {
  return getSettings().block_trackers;
}

export function isUpgradeHttpsEnabled(): boolean {
  return getSettings().upgrade_https;
}

export function isAggressiveSandboxEnabled(): boolean {
  return getSettings().aggressive_sandbox;
}

export function getCosmeticResources(rawUrl?: string): {
  hideSelectors: string[];
  injectedScript: string;
  generichide: boolean;
} {
  const s = getSettings();
  if (!s.enabled || !nativeReady || !nativeAddon || !rawUrl) {
    return { hideSelectors: [], injectedScript: "", generichide: false };
  }
  try {
    return nativeAddon.getCosmeticResources(rawUrl);
  } catch {
    return { hideSelectors: [], injectedScript: "", generichide: false };
  }
}
