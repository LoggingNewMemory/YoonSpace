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
  forceHideSelectors: string[];
  proceduralActions: string[];
  exceptions: string[];
  injectedScript: string;
  generichide: boolean;
}

interface NativeHiddenClassIdResult {
  hideSelectors: string[];
  forceHideSelectors: string[];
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
  hiddenClassIdSelectors(
    classes: string[],
    ids: string[],
    exceptions: string[]
  ): NativeHiddenClassIdResult;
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

const TRACKING_QUERY_PARAMS = new Set<string>();

function stripTrackingParams(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl);
    let changed = false;
    for (const key of Array.from(u.searchParams.keys())) {
      if (TRACKING_QUERY_PARAMS.has(key.toLowerCase())) {
        u.searchParams.delete(key);
        changed = true;
      }
    }
    return changed ? u.toString() : null;
  } catch {
    return null;
  }
}

const LIST_UPDATE_INTERVAL_MS = 24 * 60 * 60 * 1000;

interface FilterListSource {
  fileName: string;
  url: string;
  bundledName?: string;
}

const MAIN_LIST_SOURCES: FilterListSource[] = [
  { fileName: "easylist.txt", url: "https://easylist.to/easylist/easylist.txt" },
  { fileName: "ublock-filters.txt", url: "https://ublockorigin.github.io/uAssets/filters/filters.txt" },
  { fileName: "ublock-quick-fixes.txt", url: "https://ublockorigin.github.io/uAssets/filters/quick-fixes.txt" },
  {
    fileName: "coin-miners.txt",
    url: "https://raw.githubusercontent.com/brave/adblock-lists/master/brave-lists/coin-miners.txt",
    bundledName: "coin-miners.txt",
  },
  {
    fileName: "brave-unbreak.txt",
    url: "https://raw.githubusercontent.com/brave/adblock-lists/master/brave-lists/brave-unbreak.txt",
    bundledName: "brave-unbreak.txt",
  },
];

const TRACKER_LIST_SOURCES: FilterListSource[] = [
  {
    fileName: "easyprivacy.txt",
    url: "https://easylist.to/easylist/easyprivacy.txt",
    bundledName: "easyprivacy.txt",
  },
];

const BRAVE_CLEAN_URLS_SOURCE: FilterListSource = {
  fileName: "clean-urls.json",
  url: "https://raw.githubusercontent.com/brave/adblock-lists/master/brave-lists/clean-urls.json",
};

function loadCleanUrlsFromText(text: string): void {
  const data = JSON.parse(text) as Array<{ params?: string[] }>;
  if (!Array.isArray(data)) return;
  for (const rule of data) {
    if (Array.isArray(rule.params)) {
      for (const p of rule.params) {
        if (typeof p === "string" && p.trim()) {
          TRACKING_QUERY_PARAMS.add(p.trim().toLowerCase());
        }
      }
    }
  }
}

async function readCachedOrFetch(cachePath: string, url: string): Promise<string> {
  if (fs.existsSync(cachePath)) {
    const stat = fs.statSync(cachePath);
    const cached = fs.readFileSync(cachePath, "utf8");
    if (cached && Date.now() - stat.mtimeMs < LIST_UPDATE_INTERVAL_MS) {
      return cached;
    }
  }
  const downloaded = await fetchTextWithTimeout(url);
  if (downloaded) {
    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    fs.writeFileSync(cachePath, downloaded, "utf8");
    return downloaded;
  }
  return fs.existsSync(cachePath) ? fs.readFileSync(cachePath, "utf8") : "";
}

async function syncBraveQueryFilterList(listsCacheDir: string): Promise<void> {
  try {
    const cachePath = path.join(listsCacheDir, BRAVE_CLEAN_URLS_SOURCE.fileName);
    const text = await readCachedOrFetch(cachePath, BRAVE_CLEAN_URLS_SOURCE.url);
    if (text) loadCleanUrlsFromText(text);
  } catch {
    // Offline or invalid JSON; keep current set
  }
}

function resolveListPaths(
  sources: FilterListSource[],
  listsCacheDir: string,
  fallbackBundled: string[]
): string[] {
  const cached = sources
    .map((s) => path.join(listsCacheDir, s.fileName))
    .filter((p) => fs.existsSync(p));
  if (cached.length >= sources.length) {
    return cached;
  }
  return fallbackBundled.filter((p) => fs.existsSync(p));
}

async function fetchTextWithTimeout(url: string, timeoutMs = 15000): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const text = await res.text();
    return text.trim().length > 0 ? text : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function updateFilterListsInBackground(
  addon: NativeShieldAddon,
  shieldCacheDir: string,
  listsCacheDir: string,
  resourcesJsonPath: string
): Promise<void> {
  const stampFile = path.join(listsCacheDir, ".last_updated");
  try {
    if (fs.existsSync(stampFile)) {
      const lastUpdated = Number(fs.readFileSync(stampFile, "utf8").trim()) || 0;
      if (Date.now() - lastUpdated < LIST_UPDATE_INTERVAL_MS) {
        return;
      }
    }
  } catch {
    // proceed with update
  }

  const allSources = [...MAIN_LIST_SOURCES, ...TRACKER_LIST_SOURCES];
  let updatedAny = false;

  await Promise.all(
    allSources.map(async (src) => {
      const content = await fetchTextWithTimeout(src.url);
      if (!content) return;
      const target = path.join(listsCacheDir, src.fileName);
      const prev = fs.existsSync(target) ? fs.readFileSync(target, "utf8") : null;
      if (prev !== content) {
        fs.writeFileSync(target, content, "utf8");
        updatedAny = true;
      }
    })
  );

  try {
    fs.writeFileSync(stampFile, String(Date.now()), "utf8");
  } catch {
    // ignore
  }

  if (!updatedAny) return;

  // Invalidate compiled .dat caches so adblock-rust rebuilds from the fresh lists
  for (const dat of ["adblock_rust_main_v1.dat", "adblock_rust_tracker_v1.dat"]) {
    const datPath = path.join(shieldCacheDir, dat);
    if (fs.existsSync(datPath)) {
      try {
        fs.unlinkSync(datPath);
      } catch {
        // ignore
      }
    }
  }

  const mainLists = resolveListPaths(MAIN_LIST_SOURCES, listsCacheDir, [
    getResourcePath("shield", "brave-main-list.txt"),
    getResourcePath("shield", "coin-miners.txt"),
    getResourcePath("shield", "brave-unbreak.txt"),
  ]);
  const trackerLists = resolveListPaths(TRACKER_LIST_SOURCES, listsCacheDir, [
    getResourcePath("shield", "easyprivacy.txt"),
  ]);

  try {
    nativeReady = addon.initEngines(mainLists, trackerLists, resourcesJsonPath, shieldCacheDir);
  } catch (err) {
    console.warn("adblock-rust hot-reload failed:", err);
  }
}

export async function initShieldEngine(): Promise<void> {
  const addon = loadNativeAddon();
  if (!addon) {
    console.warn("Native adblock-rust addon (native/yoonshield.node) not found.");
    return;
  }

  const shieldCacheDir = ensureDir(path.join(getCacheDir(), "shield"));
  const listsCacheDir = ensureDir(path.join(shieldCacheDir, "lists"));
  void syncBraveQueryFilterList(listsCacheDir);
  const mainLists = resolveListPaths(MAIN_LIST_SOURCES, listsCacheDir, [
    getResourcePath("shield", "brave-main-list.txt"),
    getResourcePath("shield", "coin-miners.txt"),
    getResourcePath("shield", "brave-unbreak.txt"),
  ]);
  const trackerLists = resolveListPaths(TRACKER_LIST_SOURCES, listsCacheDir, [
    getResourcePath("shield", "easyprivacy.txt"),
  ]);
  const resourcesJson = getResourcePath("shield", "brave-resources.json");
  const resourcesPath = fs.existsSync(resourcesJson) ? resourcesJson : "";

  try {
    nativeReady = addon.initEngines(
      mainLists,
      trackerLists,
      resourcesPath,
      shieldCacheDir
    );
    attachWebRequestHook();
    void updateFilterListsInBackground(addon, shieldCacheDir, listsCacheDir, resourcesPath);
  } catch (err) {
    console.warn("adblock-rust initEngines failed:", err);
  }
}

const attachedSessions = new WeakSet<Electron.Session>();

export function attachShieldToSession(ses: Electron.Session): void {
  if (attachedSessions.has(ses)) return;
  attachedSessions.add(ses);

  ses.webRequest.onBeforeRequest({ urls: ["*://*/*"] }, (details, callback) => {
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

    // Strip known tracking query parameters on mainFrame navigations
    if (details.resourceType === "mainFrame") {
      const cleaned = stripTrackingParams(reqUrl);
      if (cleaned && cleaned !== reqUrl) {
        callback({ redirectURL: cleaned });
        return;
      }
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

function attachWebRequestHook(): void {
  if (webRequestAttached) return;
  webRequestAttached = true;
  attachShieldToSession(session.defaultSession);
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

function updateShieldSetting<K extends keyof ShieldSettings>(key: K, value: ShieldSettings[K]): ShieldSettings[K] {
  const s = getSettings();
  s[key] = value;
  saveSettings(s);
  return value;
}

export function toggleShield(enabled: boolean): boolean {
  return updateShieldSetting("enabled", enabled);
}

export function toggleShieldTrackers(enabled: boolean): boolean {
  return updateShieldSetting("block_trackers", enabled);
}

export function toggleShieldHttps(enabled: boolean): boolean {
  return updateShieldSetting("upgrade_https", enabled);
}

export function toggleShieldSandbox(enabled: boolean): boolean {
  return updateShieldSetting("aggressive_sandbox", enabled);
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

export function isUpgradeHttpsEnabled(): boolean {
  return getSettings().upgrade_https;
}

export function isAggressiveSandboxEnabled(): boolean {
  return getSettings().aggressive_sandbox;
}

export function getCosmeticResources(rawUrl?: string): NativeCosmeticResult {
  const s = getSettings();
  if (!s.enabled || !nativeReady || !nativeAddon || !rawUrl) {
    return {
      hideSelectors: [],
      forceHideSelectors: [],
      proceduralActions: [],
      exceptions: [],
      injectedScript: "",
      generichide: false,
    };
  }
  try {
    return nativeAddon.getCosmeticResources(rawUrl);
  } catch {
    return {
      hideSelectors: [],
      forceHideSelectors: [],
      proceduralActions: [],
      exceptions: [],
      injectedScript: "",
      generichide: false,
    };
  }
}

export function getHiddenClassIdSelectors(
  classes: string[],
  ids: string[],
  exceptions: string[]
): NativeHiddenClassIdResult {
  const s = getSettings();
  if (!s.enabled || !nativeReady || !nativeAddon) {
    return { hideSelectors: [], forceHideSelectors: [] };
  }
  try {
    return nativeAddon.hiddenClassIdSelectors(classes, ids, exceptions);
  } catch {
    return { hideSelectors: [], forceHideSelectors: [] };
  }
}
