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

import { net, session, webContents } from "electron";
import * as fs from "fs";
import * as path from "path";
import type {
  BlockedItem,
  ShieldSettings,
  ShieldSourceInfo,
  ShieldStats,
  ShieldSyncResult,
  TabBreakdown,
} from "../src/types";
import { emitToUI, ensureDir, getCacheDir, getResourcePath, isAuthFlowUrl, isGoogleAuthUrl } from "./state";
import {
  getNativeAddon,
  type NativeCosmeticResult,
  type NativeHiddenClassIdResult,
  type YoonSpaceNativeAddon,
} from "./nativeAddon";
import { loadConfig, saveConfig } from "./storage";

type NativeShieldAddon = YoonSpaceNativeAddon;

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
  if (!nativeAddon) {
    nativeAddon = getNativeAddon();
  }
  return nativeAddon;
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
const HTTPS_UPGRADE_EXCEPTIONS = new Set<string>();

interface DebounceRule {
  includePatterns: RegExp[];
  excludePatterns: RegExp[];
  action: "redirect" | "base64,redirect" | "regex-path" | "regex-path-template";
  param?: string;
  pathRegex?: RegExp;
  redirectUrlTemplate?: string;
  prependScheme?: string;
}

let activeDebounceRules: DebounceRule[] = [];

function matchPatternToRegex(pattern: string): RegExp | null {
  try {
    const escaped = pattern
      .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
      .replace(/\\\*/g, ".*");
    return new RegExp(`^${escaped}$`, "i");
  } catch {
    return null;
  }
}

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

function applyDebounceRules(rawUrl: string): string | null {
  if (activeDebounceRules.length === 0) return null;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }

  for (const rule of activeDebounceRules) {
    if (!rule.includePatterns.some((re) => re.test(rawUrl))) continue;
    if (rule.excludePatterns.some((re) => re.test(rawUrl))) continue;

    let candidate: string | null = null;
    if ((rule.action === "redirect" || rule.action === "base64,redirect") && rule.param) {
      const val = parsed.searchParams.get(rule.param);
      if (!val) continue;
      if (rule.action === "base64,redirect") {
        try {
          candidate = Buffer.from(val, "base64").toString("utf8").trim();
        } catch {
          candidate = null;
        }
      } else {
        candidate = val.trim();
      }
    } else if (rule.action === "regex-path" && rule.pathRegex) {
      const match =
        rule.pathRegex.exec(parsed.pathname + parsed.search) ?? rule.pathRegex.exec(parsed.pathname);
      if (!match || match.length < 2) continue;
      const joined = match.slice(1).join("");
      const decoded =
        joined.startsWith("http%3A") || joined.startsWith("https%3A")
          ? decodeURIComponent(joined)
          : joined;
      candidate =
        rule.prependScheme && !/^https?:\/\//i.test(decoded)
          ? `${rule.prependScheme}://${decoded.replace(/^\/+/, "")}`
          : decoded;
    } else if (rule.action === "regex-path-template" && rule.pathRegex && rule.redirectUrlTemplate) {
      const match = rule.pathRegex.exec(parsed.pathname);
      if (!match) continue;
      candidate = rule.redirectUrlTemplate.replace(/\$(\d+)/g, (_, idx) => match[Number(idx)] ?? "");
    }

    if (!candidate) continue;
    try {
      const dest = new URL(candidate);
      if ((dest.protocol === "http:" || dest.protocol === "https:") && dest.toString() !== rawUrl) {
        return dest.toString();
      }
    } catch {
      // Ignore malformed redirect targets
    }
  }
  return null;
}

export function isHttpsUpgradeExemptUrl(rawUrl: string): boolean {
  if (HTTPS_UPGRADE_EXCEPTIONS.size === 0) return false;
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    if (!host) return false;
    if (HTTPS_UPGRADE_EXCEPTIONS.has(host)) return true;
    const parts = host.split(".");
    for (let i = 1; i < parts.length - 1; i++) {
      if (HTTPS_UPGRADE_EXCEPTIONS.has(parts.slice(i).join("."))) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

const LIST_UPDATE_INTERVAL_MS = 24 * 60 * 60 * 1000;

type ShieldSourceTarget =
  | "main"
  | "tracker"
  | "clean_urls"
  | "debounce"
  | "https_exceptions"
  | "resources";

interface FilterListSource {
  id: string;
  name: string;
  fileName: string;
  url: string;
  fallbackUrl?: string;
  target: ShieldSourceTarget;
  bundledName?: string;
  requiredCore?: boolean;
}

const UBLOCK_ANNUAL_YEARS = ["2020", "2021", "2022", "2023", "2024", "2025", "2026"] as const;

const MAIN_LIST_SOURCES: FilterListSource[] = [
  {
    id: "easylist",
    name: "EasyList",
    fileName: "easylist.txt",
    url: "https://easylist.to/easylist/easylist.txt",
    target: "main",
    requiredCore: true,
  },
  {
    id: "ublock-filters",
    name: "uBlock Origin Filters",
    fileName: "ublock-filters.txt",
    url: "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/filters.txt",
    target: "main",
    requiredCore: true,
  },
  ...UBLOCK_ANNUAL_YEARS.map((year): FilterListSource => ({
    id: `ublock-filters-${year}`,
    name: `uBlock Filters (${year})`,
    fileName: `ublock-filters-${year}.txt`,
    url: `https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/filters-${year}.txt`,
    target: "main",
  })),
  {
    id: "ublock-filters-general",
    name: "uBlock General Filters",
    fileName: "ublock-filters-general.txt",
    url: "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/filters-general.txt",
    target: "main",
  },
  {
    id: "ublock-badware",
    name: "uBlock Badware Risks",
    fileName: "ublock-badware.txt",
    url: "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/badware.txt",
    target: "main",
  },
  {
    id: "ublock-resource-abuse",
    name: "uBlock Resource Abuse",
    fileName: "ublock-resource-abuse.txt",
    url: "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/resource-abuse.txt",
    target: "main",
  },
  {
    id: "ublock-unbreak",
    name: "uBlock Unbreak",
    fileName: "ublock-unbreak.txt",
    url: "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/unbreak.txt",
    target: "main",
  },
  {
    id: "ublock-quick-fixes",
    name: "uBlock Quick Fixes",
    fileName: "ublock-quick-fixes.txt",
    url: "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/quick-fixes.txt",
    target: "main",
  },
  {
    id: "ublock-link-shorteners",
    name: "uBlock Link Shorteners",
    fileName: "ublock-link-shorteners.txt",
    url: "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/ubo-link-shorteners.txt",
    target: "main",
  },
  {
    id: "urlhaus-malware",
    name: "URLHaus Malware Filter",
    fileName: "urlhaus-malware.txt",
    url: "https://malware-filter.gitlab.io/malware-filter/urlhaus-filter-agh-online.txt",
    fallbackUrl: "https://curbengh.github.io/malware-filter/urlhaus-filter-agh-online.txt",
    target: "main",
  },
  {
    id: "brave-unbreak",
    name: "Brave Unbreak",
    fileName: "brave-unbreak.txt",
    url: "https://raw.githubusercontent.com/brave/adblock-lists/master/brave-unbreak.txt",
    target: "main",
    bundledName: "brave-unbreak.txt",
  },
  {
    id: "brave-specific",
    name: "Brave Specific Filters",
    fileName: "brave-specific.txt",
    url: "https://raw.githubusercontent.com/brave/adblock-lists/master/brave-lists/brave-specific.txt",
    target: "main",
  },
  {
    id: "brave-social",
    name: "Brave Social Filters",
    fileName: "brave-social.txt",
    url: "https://raw.githubusercontent.com/brave/adblock-lists/master/brave-lists/brave-social.txt",
    target: "main",
  },
  {
    id: "brave-sugarcoat",
    name: "Brave Sugarcoat",
    fileName: "brave-sugarcoat.txt",
    url: "https://raw.githubusercontent.com/brave/adblock-lists/master/brave-lists/brave-sugarcoat.txt",
    target: "main",
  },
  {
    id: "brave-firstparty",
    name: "Brave First-Party Filters",
    fileName: "brave-firstparty.txt",
    url: "https://raw.githubusercontent.com/brave/adblock-lists/master/brave-lists/brave-firstparty.txt",
    target: "main",
  },
  {
    id: "brave-firstparty-regional",
    name: "Brave First-Party Regional",
    fileName: "brave-firstparty-regional.txt",
    url: "https://raw.githubusercontent.com/brave/adblock-lists/master/brave-lists/brave-firstparty-regional.txt",
    target: "main",
  },
  {
    id: "fanboy-cookiemonster",
    name: "Fanboy Cookie Monster",
    fileName: "fanboy-cookiemonster.txt",
    url: "https://secure.fanboy.co.nz/fanboy-cookiemonster_ubo.txt",
    target: "main",
  },
  {
    id: "ublock-annoyances-cookies",
    name: "uBlock Cookie Notices",
    fileName: "ublock-annoyances-cookies.txt",
    url: "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/annoyances-cookies.txt",
    target: "main",
  },
  {
    id: "brave-cookie-specific",
    name: "Brave Cookie Specific",
    fileName: "brave-cookie-specific.txt",
    url: "https://raw.githubusercontent.com/brave/adblock-lists/master/brave-lists/brave-cookie-specific.txt",
    target: "main",
  },
  {
    id: "brave-cookie-exceptions",
    name: "Brave Cookie Exceptions",
    fileName: "brave-cookie-exceptions.txt",
    url: "https://raw.githubusercontent.com/brave/adblock-lists/master/brave-lists/brave-cookie-notice-blocker-exceptions.txt",
    target: "main",
  },
  {
    id: "fanboy-mobile-notifications",
    name: "Mobile App Promo Blocker",
    fileName: "fanboy-mobile-notifications.txt",
    url: "https://secure.fanboy.co.nz/fanboy-mobile-notifications.txt",
    target: "main",
  },
  {
    id: "coin-miners",
    name: "NoCoin Crypto-Miner List",
    fileName: "coin-miners.txt",
    url: "https://raw.githubusercontent.com/hoshsadiq/adblock-nocoin-list/master/nocoin.txt",
    target: "main",
    bundledName: "coin-miners.txt",
  },
];

const TRACKER_LIST_SOURCES: FilterListSource[] = [
  {
    id: "easyprivacy",
    name: "EasyPrivacy",
    fileName: "easyprivacy.txt",
    url: "https://easylist.to/easylist/easyprivacy.txt",
    target: "tracker",
    bundledName: "easyprivacy.txt",
    requiredCore: true,
  },
  {
    id: "ublock-privacy",
    name: "uBlock Privacy Filters",
    fileName: "ublock-privacy.txt",
    url: "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/privacy.txt",
    target: "tracker",
  },
];

const AUXILIARY_SOURCES: FilterListSource[] = [
  {
    id: "clean-urls",
    name: "Brave Clean URLs",
    fileName: "clean-urls.json",
    url: "https://raw.githubusercontent.com/brave/adblock-lists/master/brave-lists/clean-urls.json",
    target: "clean_urls",
  },
  {
    id: "debounce",
    name: "Brave Debounce Redirects",
    fileName: "debounce.json",
    url: "https://raw.githubusercontent.com/brave/adblock-lists/master/brave-lists/debounce.json",
    target: "debounce",
  },
  {
    id: "https-exceptions",
    name: "Brave HTTPS Exceptions",
    fileName: "https-upgrade-exceptions-list.txt",
    url: "https://raw.githubusercontent.com/brave/adblock-lists/master/brave-lists/https-upgrade-exceptions-list.txt",
    target: "https_exceptions",
  },
  {
    id: "brave-resources",
    name: "Brave Scriptlet Resources",
    fileName: "brave-resources.json",
    url: "https://raw.githubusercontent.com/brave/adblock-resources/master/dist/resources.json",
    target: "resources",
    bundledName: "brave-resources.json",
  },
];

const ALL_SHIELD_SOURCES: FilterListSource[] = [
  ...MAIN_LIST_SOURCES,
  ...TRACKER_LIST_SOURCES,
  ...AUXILIARY_SOURCES,
];

function loadCleanUrlsFromText(text: string): void {
  const data = JSON.parse(text) as Array<{ params?: string[] }>;
  if (!Array.isArray(data)) return;
  const next = new Set<string>();
  for (const rule of data) {
    if (Array.isArray(rule.params)) {
      for (const p of rule.params) {
        if (typeof p === "string" && p.trim()) {
          next.add(p.trim().toLowerCase());
        }
      }
    }
  }
  if (next.size > 0) {
    TRACKING_QUERY_PARAMS.clear();
    for (const p of next) TRACKING_QUERY_PARAMS.add(p);
  }
}

function loadDebounceFromText(text: string): void {
  const raw = JSON.parse(text) as Array<{
    include?: string[];
    exclude?: string[];
    action?: string;
    param?: string;
    redirect_url_template?: string;
    prepend_scheme?: string;
  }>;
  if (!Array.isArray(raw)) return;
  const compiled: DebounceRule[] = [];
  for (const item of raw) {
    if (!Array.isArray(item.include) || !item.action) continue;
    if (
      item.action !== "redirect" &&
      item.action !== "base64,redirect" &&
      item.action !== "regex-path" &&
      item.action !== "regex-path-template"
    ) {
      continue;
    }
    const includePatterns = item.include
      .map(matchPatternToRegex)
      .filter((r): r is RegExp => r !== null);
    if (includePatterns.length === 0) continue;
    const excludePatterns = Array.isArray(item.exclude)
      ? item.exclude.map(matchPatternToRegex).filter((r): r is RegExp => r !== null)
      : [];
    let pathRegex: RegExp | undefined;
    if ((item.action === "regex-path" || item.action === "regex-path-template") && item.param) {
      try {
        pathRegex = new RegExp(item.param);
      } catch {
        continue;
      }
    }
    compiled.push({
      includePatterns,
      excludePatterns,
      action: item.action,
      param: item.param,
      pathRegex,
      redirectUrlTemplate: item.redirect_url_template,
      prependScheme: item.prepend_scheme,
    });
  }
  activeDebounceRules = compiled;
}

function loadHttpsExceptionsFromText(text: string): void {
  const next = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    const clean = line.trim().toLowerCase();
    if (!clean || clean.startsWith("#") || clean.startsWith("!")) continue;
    next.add(clean);
  }
  if (next.size > 0) {
    HTTPS_UPGRADE_EXCEPTIONS.clear();
    for (const host of next) HTTPS_UPGRADE_EXCEPTIONS.add(host);
  }
}

function sanitizeFilterListContent(src: FilterListSource, content: string): string {
  if (src.id !== "coin-miners") return content;
  const lines = content.split(/\r?\n/);
  const filtered = lines.filter((line) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith("$")) return true;
    const options = trimmed
      .slice(1)
      .split(",")
      .map((opt) => opt.trim().toLowerCase());
    const blocksPageScripts = options.some(
      (opt) => opt === "script" || opt === "document" || opt === "doc" || opt === "all"
    );
    return !blocksPageScripts;
  });
  return filtered.join("\n");
}

function sanitizeCachedFilterLists(listsCacheDir: string): void {
  const coinSource = MAIN_LIST_SOURCES.find((src) => src.id === "coin-miners");
  if (!coinSource) return;
  const cachePath = path.join(listsCacheDir, coinSource.fileName);
  try {
    if (!fs.existsSync(cachePath)) return;
    const content = fs.readFileSync(cachePath, "utf8");
    const sanitized = sanitizeFilterListContent(coinSource, content);
    if (sanitized === content) return;
    fs.writeFileSync(cachePath, sanitized, "utf8");
    for (const cacheFile of ["adblock_rust_main_v2.dat", "adblock_rust_tracker_v2.dat"]) {
      const engineCachePath = path.join(path.dirname(listsCacheDir), cacheFile);
      try {
        if (fs.existsSync(engineCachePath)) fs.unlinkSync(engineCachePath);
      } catch {
        // ignore
      }
    }
  } catch {
    // Ignore sanitization failures; the engine can still load the cached list.
  }
}

function loadCachedAuxDatabases(listsCacheDir: string): void {
  const loaders: Array<{ fileName: string; apply: (text: string) => void }> = [
    { fileName: "clean-urls.json", apply: loadCleanUrlsFromText },
    { fileName: "debounce.json", apply: loadDebounceFromText },
    { fileName: "https-upgrade-exceptions-list.txt", apply: loadHttpsExceptionsFromText },
  ];
  for (const { fileName, apply } of loaders) {
    try {
      const cachePath = path.join(listsCacheDir, fileName);
      if (fs.existsSync(cachePath)) {
        const text = fs.readFileSync(cachePath, "utf8");
        if (text) apply(text);
      }
    } catch {
      // Ignore malformed cached auxiliary databases
    }
  }
}

function resolveResourcesJsonPath(listsCacheDir: string): string {
  const bundled = getResourcePath("shield", "brave-resources.json");
  const hasBundled = fs.existsSync(bundled);
  const cachedOverlay = path.join(listsCacheDir, "brave-resources.json");
  const hasCached = fs.existsSync(cachedOverlay);

  // `brave/adblock-resources/dist/resources.json` only contains Brave's custom overlay scriptlets
  // (e.g. cookie auto-reject & sugarcoat), NOT the ~180 uBlock Origin scriptlets (json-prune, etc.)
  // bundled in `resources/shield/brave-resources.json`. Merge the overlay on top by `name`.
  if (hasBundled && hasCached) {
    const mergedPath = path.join(path.dirname(listsCacheDir), "brave-resources-merged.json");
    try {
      const bundledMtime = fs.statSync(bundled).mtimeMs;
      const cachedMtime = fs.statSync(cachedOverlay).mtimeMs;
      if (fs.existsSync(mergedPath)) {
        const mergedMtime = fs.statSync(mergedPath).mtimeMs;
        if (mergedMtime >= bundledMtime && mergedMtime >= cachedMtime) {
          return mergedPath;
        }
      }
      const baseList = JSON.parse(fs.readFileSync(bundled, "utf8")) as Array<{ name?: string }>;
      const overlayList = JSON.parse(fs.readFileSync(cachedOverlay, "utf8")) as Array<{ name?: string }>;
      if (Array.isArray(baseList) && Array.isArray(overlayList)) {
        const byName = new Map<string, { name?: string }>();
        for (const item of baseList) {
          if (item && typeof item.name === "string") byName.set(item.name, item);
        }
        for (const item of overlayList) {
          if (item && typeof item.name === "string") byName.set(item.name, item);
        }
        fs.writeFileSync(mergedPath, JSON.stringify(Array.from(byName.values())), "utf8");
        return mergedPath;
      }
    } catch {
      // Fall back to full bundled resources if overlay/merge fails
    }
    return bundled;
  }

  if (hasBundled) return bundled;
  return hasCached ? cachedOverlay : "";
}

function getShieldSourceStates(listsCacheDir: string): ShieldSourceInfo[] {
  return ALL_SHIELD_SOURCES.map((src) => {
    const cachedPath = path.join(listsCacheDir, src.fileName);
    const bundledPath = src.bundledName ? getResourcePath("shield", src.bundledName) : "";
    const cached = fs.existsSync(cachedPath);
    const bundled = Boolean(bundledPath && fs.existsSync(bundledPath));
    let sizeBytes = 0;
    try {
      if (cached) {
        sizeBytes = fs.statSync(cachedPath).size;
      } else if (bundled) {
        sizeBytes = fs.statSync(bundledPath).size;
      }
    } catch {
      sizeBytes = 0;
    }
    return {
      id: src.id,
      name: src.name,
      fileName: src.fileName,
      url: src.url,
      cached,
      bundled,
      size_bytes: sizeBytes,
    };
  });
}

function getLastUpdatedStamp(listsCacheDir: string): number | null {
  try {
    const stampFile = path.join(listsCacheDir, ".last_updated");
    if (!fs.existsSync(stampFile)) return null;
    const ts = Number(fs.readFileSync(stampFile, "utf8").trim());
    return Number.isFinite(ts) && ts > 0 ? ts : null;
  } catch {
    return null;
  }
}

function resolveListPaths(
  sources: FilterListSource[],
  listsCacheDir: string,
  fallbackBundled: string[]
): string[] {
  const cachedPaths: string[] = [];
  const perSourceFallback: string[] = [];

  for (const s of sources) {
    const cached = path.join(listsCacheDir, s.fileName);
    if (fs.existsSync(cached)) {
      cachedPaths.push(cached);
    } else if (s.bundledName) {
      const bundled = getResourcePath("shield", s.bundledName);
      if (fs.existsSync(bundled)) perSourceFallback.push(bundled);
    }
  }

  const hasCoreLists = sources
    .filter((s) => s.requiredCore)
    .every((s) => fs.existsSync(path.join(listsCacheDir, s.fileName)));

  if (hasCoreLists && cachedPaths.length > 0) {
    return [...cachedPaths, ...perSourceFallback];
  }

  return fallbackBundled.filter((p) => fs.existsSync(p));
}

const activeInternalSyncUrls = new Map<string, number>();

async function fetchOnce(targetUrl: string, timeoutMs: number): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const fetchFn = typeof net?.fetch === "function" ? net.fetch.bind(net) : fetch;
  activeInternalSyncUrls.set(targetUrl, (activeInternalSyncUrls.get(targetUrl) ?? 0) + 1);
  try {
    const res = await fetchFn(targetUrl, { signal: controller.signal });
    if (!res.ok) return null;
    const text = await res.text();
    return text.trim().length > 0 ? text : null;
  } catch {
    return null;
  } finally {
    const remaining = (activeInternalSyncUrls.get(targetUrl) ?? 1) - 1;
    if (remaining <= 0) {
      activeInternalSyncUrls.delete(targetUrl);
    } else {
      activeInternalSyncUrls.set(targetUrl, remaining);
    }
    clearTimeout(timer);
  }
}

async function fetchTextWithTimeout(
  url: string,
  fallbackUrl?: string,
  timeoutMs = 20000
): Promise<string | null> {
  const urls = fallbackUrl ? [url, url, fallbackUrl] : [url, url];
  for (let i = 0; i < urls.length; i++) {
    const text = await fetchOnce(urls[i], timeoutMs);
    if (text) return text;
    if (i < urls.length - 1) {
      await new Promise((r) => setTimeout(r, 350));
    }
  }
  return null;
}

function resolveAllEngineLists(listsCacheDir: string): {
  mainLists: string[];
  trackerLists: string[];
  resourcesPath: string;
} {
  sanitizeCachedFilterLists(listsCacheDir);
  return {
    mainLists: resolveListPaths(MAIN_LIST_SOURCES, listsCacheDir, [
      getResourcePath("shield", "brave-main-list.txt"),
      getResourcePath("shield", "coin-miners.txt"),
      getResourcePath("shield", "brave-unbreak.txt"),
    ]),
    trackerLists: resolveListPaths(TRACKER_LIST_SOURCES, listsCacheDir, [
      getResourcePath("shield", "easyprivacy.txt"),
    ]),
    resourcesPath: resolveResourcesJsonPath(listsCacheDir),
  };
}

let activeSyncPromise: Promise<ShieldSyncResult> | null = null;

function runDeduplicatedSync(
  addon: NativeShieldAddon,
  shieldCacheDir: string,
  listsCacheDir: string,
  force: boolean
): Promise<ShieldSyncResult> {
  if (activeSyncPromise) return activeSyncPromise;
  const task = syncFilterLists(addon, shieldCacheDir, listsCacheDir, force);
  activeSyncPromise = task;
  return task.finally(() => {
    if (activeSyncPromise === task) {
      activeSyncPromise = null;
    }
  });
}

async function syncFilterLists(
  addon: NativeShieldAddon,
  shieldCacheDir: string,
  listsCacheDir: string,
  force = false
): Promise<ShieldSyncResult> {
  const totalCount = ALL_SHIELD_SOURCES.length;
  const prevLastUpdated = getLastUpdatedStamp(listsCacheDir);

  if (!force && prevLastUpdated && Date.now() - prevLastUpdated < LIST_UPDATE_INTERVAL_MS) {
    return {
      ok: true,
      updated: false,
      last_updated: prevLastUpdated,
      fetched_count: 0,
      total_count: totalCount,
      sources: getShieldSourceStates(listsCacheDir),
    };
  }

  let updatedAdblockLists = false;
  let updatedAny = false;
  let fetchedCount = 0;

  const CONCURRENCY = 6;
  for (let i = 0; i < ALL_SHIELD_SOURCES.length; i += CONCURRENCY) {
    const batch = ALL_SHIELD_SOURCES.slice(i, i + CONCURRENCY);
    await Promise.all(
      batch.map(async (src) => {
        let content = await fetchTextWithTimeout(src.url, src.fallbackUrl);
        if (!content) return;
        content = sanitizeFilterListContent(src, content);
        if (!content.trim()) return;

        if (src.target === "clean_urls" || src.target === "debounce" || src.target === "resources") {
          try {
            const parsed = JSON.parse(content);
            if (!Array.isArray(parsed)) return;
          } catch {
            return;
          }
        }

        fetchedCount += 1;
        const targetPath = path.join(listsCacheDir, src.fileName);
        const prev = fs.existsSync(targetPath) ? fs.readFileSync(targetPath, "utf8") : null;
        if (prev !== content) {
          fs.writeFileSync(targetPath, content, "utf8");
          updatedAny = true;
          if (src.target === "main" || src.target === "tracker" || src.target === "resources") {
            updatedAdblockLists = true;
          }
        }

        if (src.target === "clean_urls") {
          loadCleanUrlsFromText(content);
        } else if (src.target === "debounce") {
          loadDebounceFromText(content);
        } else if (src.target === "https_exceptions") {
          loadHttpsExceptionsFromText(content);
        }
      })
    );
  }

  if (fetchedCount === 0) {
    return {
      ok: false,
      updated: false,
      last_updated: prevLastUpdated,
      fetched_count: 0,
      total_count: totalCount,
      sources: getShieldSourceStates(listsCacheDir),
      error: "Unable to reach filter list sources.",
    };
  }

  const now = Date.now();
  try {
    fs.writeFileSync(path.join(listsCacheDir, ".last_updated"), String(now), "utf8");
  } catch {
    // ignore
  }

  if (updatedAdblockLists) {
    for (const cacheFile of [
      "adblock_rust_main_v1.dat",
      "adblock_rust_tracker_v1.dat",
      "adblock_rust_main_v2.dat",
      "adblock_rust_tracker_v2.dat",
      "brave-resources-merged.json",
    ]) {
      const cachePath = path.join(shieldCacheDir, cacheFile);
      if (fs.existsSync(cachePath)) {
        try {
          fs.unlinkSync(cachePath);
        } catch {
          // ignore
        }
      }
    }

    const { mainLists, trackerLists, resourcesPath } = resolveAllEngineLists(listsCacheDir);

    try {
      nativeReady = addon.initEngines(mainLists, trackerLists, resourcesPath, shieldCacheDir);
    } catch (err) {
      console.warn("adblock-rust hot-reload failed:", err);
      return {
        ok: false,
        updated: false,
        last_updated: prevLastUpdated,
        fetched_count: fetchedCount,
        total_count: totalCount,
        sources: getShieldSourceStates(listsCacheDir),
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  return {
    ok: true,
    updated: updatedAny,
    last_updated: now,
    fetched_count: fetchedCount,
    total_count: totalCount,
    sources: getShieldSourceStates(listsCacheDir),
  };
}

export async function initShieldEngine(): Promise<void> {
  const addon = loadNativeAddon();
  if (!addon) {
    console.warn("Native adblock-rust addon (native/yoonshield.node) not found.");
    return;
  }

  const shieldCacheDir = ensureDir(path.join(getCacheDir(), "shield"));
  const listsCacheDir = ensureDir(path.join(shieldCacheDir, "lists"));
  loadCachedAuxDatabases(listsCacheDir);
  const { mainLists, trackerLists, resourcesPath } = resolveAllEngineLists(listsCacheDir);

  try {
    nativeReady = addon.initEngines(
      mainLists,
      trackerLists,
      resourcesPath,
      shieldCacheDir
    );
    attachWebRequestHook();
    void runDeduplicatedSync(addon, shieldCacheDir, listsCacheDir, false);
  } catch (err) {
    console.warn("adblock-rust initEngines failed:", err);
  }
}

export async function syncShieldDatabase(): Promise<ShieldSyncResult> {
  if (activeSyncPromise) return activeSyncPromise;

  const shieldCacheDir = ensureDir(path.join(getCacheDir(), "shield"));
  const listsCacheDir = ensureDir(path.join(shieldCacheDir, "lists"));
  const addon = loadNativeAddon();
  if (!addon) {
    return {
      ok: false,
      updated: false,
      last_updated: getLastUpdatedStamp(listsCacheDir),
      fetched_count: 0,
      total_count: ALL_SHIELD_SOURCES.length,
      sources: getShieldSourceStates(listsCacheDir),
      error: "Native YoonShield addon not available.",
    };
  }

  return runDeduplicatedSync(addon, shieldCacheDir, listsCacheDir, true);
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

    // Never block YoonShield's own background filter-list sync requests
    if (details.webContentsId === undefined && activeInternalSyncUrls.has(reqUrl)) {
      callback({ cancel: false });
      return;
    }

    let tabUrl = "";
    if (typeof details.webContentsId === "number") {
      try {
        const wc = webContents.fromId(details.webContentsId);
        if (wc && !wc.isDestroyed()) {
          tabUrl = wc.getURL();
        }
      } catch {}
    }

    // Never block local dev / localhost, Google auth, or subrequests (including no-referrer) on active OAuth/SSO login pages
    if (
      reqUrl.startsWith("http://127.0.0.1") ||
      reqUrl.startsWith("http://localhost") ||
      isGoogleAuthUrl(reqUrl) ||
      Boolean(details.referrer && isAuthFlowUrl(details.referrer)) ||
      Boolean(tabUrl && isAuthFlowUrl(tabUrl))
    ) {
      callback({ cancel: false });
      return;
    }

    // Debounce redirect trackers & strip known tracking query parameters on mainFrame navigations
    if (details.resourceType === "mainFrame") {
      const debounced = applyDebounceRules(reqUrl);
      const targetUrl = debounced ?? reqUrl;
      const cleaned = stripTrackingParams(targetUrl);
      const nextUrl = cleaned ?? debounced;
      if (nextUrl && nextUrl !== reqUrl) {
        callback({ redirectURL: nextUrl });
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
  const listsCacheDir = path.join(getCacheDir(), "shield", "lists");
  return {
    ...s,
    total_blocked: totalBlocked,
    total_breakdown: { ...totalBreakdown },
    tab_blocked: Object.fromEntries(tabBlocked.entries()),
    tab_breakdown: Object.fromEntries(
      Array.from(tabBreakdown.entries()).map(([k, v]) => [k, { ...v }])
    ),
    recent_blocked: [...recentBlocked],
    last_updated: getLastUpdatedStamp(listsCacheDir),
    sources: getShieldSourceStates(listsCacheDir),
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
