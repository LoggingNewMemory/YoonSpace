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

import { app, dialog, session } from "electron";
import * as crypto from "crypto";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import type {
  AppConfig,
  BookmarkItem,
  CacheClearScope,
  CacheInfo,
  HistoryItem,
  HistoryQueryResult,
  ResolvedSiteLogo,
  SitePermissionDecision,
  SitePermissionsMap,
  SitePermissionType,
} from "../src/types";
import {
  formatBytes,
  getCacheDir,
  getCleanChromeUa,
  getConfigDir,
  getFaviconCacheDir,
  getUserDataDir,
} from "./state";
import { getNativeAddon } from "./nativeAddon";
import { clearPersistentCookies, getVaultStats } from "./vault";

// ---------- Config ----------
let configCache: AppConfig | null = null;

function defaultConfig(): AppConfig {
  const downloadsDir = app.getPath("downloads") || path.join(os.homedir(), "Downloads");
  return {
    active_search_engine: "google",
    search_engines: [
      {
        id: "google",
        name: "Google",
        query_url: "https://www.google.com/search?q=",
        icon: "travel_explore",
      },
      {
        id: "duckduckgo",
        name: "DuckDuckGo",
        query_url: "https://duckduckgo.com/?q=",
        icon: "search",
      },
      {
        id: "brave",
        name: "Brave Search",
        query_url: "https://search.brave.com/search?q=",
        icon: "shield",
      },
    ],
    split_presets: [],
    shield_settings: {
      enabled: true,
      block_trackers: true,
      upgrade_https: true,
      aggressive_sandbox: false,
    },
    download_settings: {
      download_dir: downloadsDir,
      ask_where_to_save: false,
      open_folder_on_complete: false,
      notification_timeout_secs: 5,
    },
    wallpaper_settings: {
      folder_path: "",
      transparency: 50,
      order: "randomized",
      change_interval_secs: 300,
    },
    history_settings: {
      enabled: true,
      retention_days: 90,
      max_entries: 5000,
    },
    dns_settings: {
      mode: "automatic",
      provider: "cloudflare",
      custom_templates: "",
    },
    media_volume: 100,
    default_zoom: 1.0,
    ui_scale: 100,
    theme: "default",
    disable_forbidden_animation: false,
    forbidden_animation: "default",
    nekopara_forbidden_animation: false,
    empty_domain: true,
  };
}

function getConfigPath(): string {
  return path.join(getConfigDir(), "config.json");
}

export function loadConfig(): AppConfig {
  if (configCache) return configCache;
  const p = getConfigPath();
  const def = defaultConfig();
  if (fs.existsSync(p)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(p, "utf-8")) as Partial<AppConfig>;
      configCache = {
        ...def,
        ...parsed,
        shield_settings: { ...def.shield_settings!, ...(parsed.shield_settings || {}) },
        download_settings: { ...def.download_settings!, ...(parsed.download_settings || {}) },
        wallpaper_settings: { ...def.wallpaper_settings!, ...(parsed.wallpaper_settings || {}) },
        history_settings: { ...def.history_settings!, ...(parsed.history_settings || {}) },
        dns_settings: { ...def.dns_settings!, ...(parsed.dns_settings || {}) },
      };
      return configCache;
    } catch {
      // fall through to default
    }
  }
  configCache = def;
  return def;
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  const tmp = `${filePath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf-8");
  fs.renameSync(tmp, filePath);
}

function readJsonArray<T>(filePath: string): T[] {
  if (!fs.existsSync(filePath)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf-8"));
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

export function saveConfig(cfg: AppConfig): void {
  configCache = cfg;
  writeJsonAtomic(getConfigPath(), cfg);
}

export function getSavedMediaVolume(): number {
  const cfg = loadConfig();
  return Math.max(0, Math.min(100, Math.round(cfg.media_volume ?? 100)));
}

export function setSavedMediaVolume(volume: number, persist: boolean): void {
  const clamped = Math.max(0, Math.min(100, Math.round(volume)));
  const cfg = loadConfig();
  cfg.media_volume = clamped;
  configCache = cfg;
  if (persist) {
    saveConfig(cfg);
  }
}

export async function getSearchSuggestions(query: string, engineId: string): Promise<string[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  try {
    let endpoint = `https://suggestqueries.google.com/complete/search?client=firefox&q=${encodeURIComponent(trimmed)}`;
    if (engineId === "duckduckgo") {
      endpoint = `https://duckduckgo.com/ac/?q=${encodeURIComponent(trimmed)}&type=list`;
    } else if (engineId === "brave") {
      endpoint = `https://search.brave.com/api/suggest?q=${encodeURIComponent(trimmed)}`;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(endpoint, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return [];
    const json = (await res.json()) as unknown;
    if (Array.isArray(json) && Array.isArray(json[1])) {
      return json[1].filter((s): s is string => typeof s === "string").slice(0, 8);
    }
    return [];
  } catch {
    return [];
  }
}

// ---------- Favicon Cache ----------
function normalizeSiteOrigin(rawUrl: string): { origin: string; host: string } | null {
  try {
    const u = new URL(rawUrl.startsWith("http") ? rawUrl : `https://${rawUrl}`);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return { origin: `${u.protocol}//${u.host.toLowerCase()}`, host: u.hostname.toLowerCase() };
  } catch {
    return null;
  }
}

function faviconCacheFile(origin: string): string {
  const hash = crypto.createHash("sha256").update(origin).digest("hex").slice(0, 24);
  return path.join(getFaviconCacheDir(), `${hash}.json`);
}

export function getCachedFavicon(rawUrl: string): ResolvedSiteLogo | null {
  const norm = normalizeSiteOrigin(rawUrl);
  if (!norm) return null;
  const f = faviconCacheFile(norm.origin);
  if (!fs.existsSync(f)) return null;
  try {
    const data = JSON.parse(fs.readFileSync(f, "utf-8")) as ResolvedSiteLogo;
    if (data && data.data_url) {
      return { ...data, from_cache: true };
    }
  } catch {
    // ignore
  }
  return null;
}

export function saveFaviconToCache(
  rawUrl: string,
  dataUrl: string,
  iconUrl?: string,
  title?: string
): ResolvedSiteLogo | null {
  const norm = normalizeSiteOrigin(rawUrl);
  if (!norm || !dataUrl) return null;
  const entry: ResolvedSiteLogo = {
    origin: norm.origin,
    data_url: dataUrl,
    icon_url: iconUrl,
    title,
    from_cache: false,
  };
  try {
    fs.writeFileSync(faviconCacheFile(norm.origin), JSON.stringify(entry), "utf-8");
  } catch {
    // ignore
  }
  return entry;
}

function sniffImageMime(buf: Buffer): string | null {
  if (buf.length < 4) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "image/png";
  if (buf[0] === 0xff && buf[1] === 0xd8) return "image/jpeg";
  if (buf.slice(0, 3).toString("latin1") === "GIF") return "image/gif";
  if (buf[0] === 0 && buf[1] === 0 && buf[2] === 1 && buf[3] === 0) return "image/x-icon";
  if (buf.slice(0, 4).toString("latin1") === "RIFF" && buf.slice(8, 12).toString("latin1") === "WEBP") return "image/webp";
  if (buf.slice(4, 12).toString("latin1").startsWith("ftypavif")) return "image/avif";
  if (buf.slice(0, 2).toString("latin1") === "BM") return "image/bmp";
  const head = buf.slice(0, 512).toString("utf-8").toLowerCase();
  if (head.includes("<svg")) return "image/svg+xml";
  return null;
}

export async function fetchAsDataUrl(targetUrl: string, referer?: string): Promise<string | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      const res = await fetch(targetUrl, {
        signal: controller.signal,
        redirect: "follow",
        headers: {
          "User-Agent": getCleanChromeUa(),
          Accept: "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
          ...(referer ? { Referer: referer } : {}),
        },
      });
      clearTimeout(timer);
      if (!res.ok) {
        if (res.status >= 500 && attempt === 0) continue;
        return null;
      }
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length === 0 || buf.length > 1024 * 1024) return null;
      // Trust the bytes, not Content-Type (many servers send octet-stream/text for .ico and 200-HTML for missing icons).
      const mime = sniffImageMime(buf);
      if (!mime) return null;
      return `data:${mime};base64,${buf.toString("base64")}`;
    } catch {
      if (attempt === 1) return null;
    }
  }
  return null;
}

async function discoverIconsFromHtml(pageUrl: string): Promise<string[]> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const res = await fetch(pageUrl, {
      signal: controller.signal,
      headers: { "User-Agent": getCleanChromeUa(), Accept: "text/html,*/*;q=0.5" },
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const html = (await res.text()).slice(0, 262144);
    const base = res.url || pageUrl;
    const found: { url: string; score: number }[] = [];
    for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
      const tag = m[0];
      const rel = /\brel\s*=\s*["']?([^"'>]+)/i.exec(tag)?.[1]?.toLowerCase() ?? "";
      if (!/\b(icon|apple-touch-icon(-precomposed)?)\b/.test(rel)) continue;
      const href = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
      const raw = href?.[1] ?? href?.[2] ?? href?.[3];
      if (!raw) continue;
      let abs: string;
      try {
        abs = new URL(raw.replace(/&amp;/g, "&"), base).href;
      } catch {
        continue;
      }
      const size = /\bsizes\s*=\s*["']?(\d+)x\d+/i.exec(tag)?.[1];
      found.push({ url: abs, score: size ? Number(size) : rel.includes("apple") ? 180 : 16 });
    }
    return found.sort((x, y) => iconScore(y.score) - iconScore(x.score)).map((f) => f.url);
  } catch {
    return [];
  }
}

// Same idea as Chromium's favicon selection: prefer ~32px (2x of 16 DIP), penalise tiny and huge icons.
function iconScore(size: number): number {
  return -Math.abs(Math.log2(Math.max(size, 1) / 32));
}

const iconUrlCache = new Map<string, string>();

/** Resolve the best icon for a live page into a data URL (never throws). */
export async function resolvePageIcon(
  pageUrl: string,
  candidates: string[],
  persist: boolean
): Promise<string | null> {
  const norm = normalizeSiteOrigin(pageUrl);
  if (!norm) return null;
  const referer = `${norm.origin}/`;
  const list: string[] = [];
  const add = (u?: string) => {
    if (u && !list.includes(u)) list.push(u);
  };
  candidates.forEach(add);
  add(`${norm.origin}/favicon.ico`);

  const tryList = async (urls: string[]): Promise<string | null> => {
    for (const cand of urls) {
      if (cand.startsWith("data:image/")) return cand;
      const hit = iconUrlCache.get(cand);
      if (hit) return hit;
      const data = await fetchAsDataUrl(cand, referer);
      if (data) {
        if (iconUrlCache.size > 300) iconUrlCache.delete(iconUrlCache.keys().next().value as string);
        iconUrlCache.set(cand, data);
        return data;
      }
    }
    return null;
  };

  let data = await tryList(list);
  if (!data) {
    const discovered = (await discoverIconsFromHtml(pageUrl)).filter((u) => !list.includes(u));
    data = await tryList(discovered.concat(`${norm.origin}/apple-touch-icon.png`));
  }
  if (data && persist && getCachedFavicon(pageUrl)?.data_url !== data) {
    saveFaviconToCache(pageUrl, data, candidates[0], undefined);
  }
  return data;
}

export async function resolveSiteLogo(
  rawUrl: string,
  candidateIconUrl?: string,
  title?: string,
  forceRefresh = false
): Promise<ResolvedSiteLogo | null> {
  const norm = normalizeSiteOrigin(rawUrl);
  if (!norm) return null;

  if (!forceRefresh) {
    const cached = getCachedFavicon(rawUrl);
    if (cached) return cached;
  }

  const candidates = [
    candidateIconUrl,
    `${norm.origin}/favicon.ico`,
    `${norm.origin}/apple-touch-icon.png`,
  ].filter((c): c is string => Boolean(c));

  for (const cand of candidates) {
    if (cand.startsWith("data:image/")) {
      return saveFaviconToCache(rawUrl, cand, cand, title);
    }
    const dataUrl = await fetchAsDataUrl(cand, `${norm.origin}/`);
    if (dataUrl) {
      return saveFaviconToCache(rawUrl, dataUrl, cand, title);
    }
  }
  const discovered = await resolvePageIcon(rawUrl, [], true);
  if (discovered) return saveFaviconToCache(rawUrl, discovered, undefined, title);
  return null;
}

export function clearFaviconCache(): void {
  const dir = getFaviconCacheDir();
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
  }
}

// ---------- Bookmarks ----------
function getBookmarksPath(): string {
  return path.join(getUserDataDir(), "bookmarks.json");
}

function loadBookmarksRaw(): BookmarkItem[] {
  return readJsonArray<BookmarkItem>(getBookmarksPath());
}

function saveBookmarksRaw(items: BookmarkItem[]): void {
  writeJsonAtomic(getBookmarksPath(), items);
}

export function listBookmarks(): BookmarkItem[] {
  const items = loadBookmarksRaw();
  const folderIds = new Set(items.filter((b) => b.type === "folder").map((b) => b.id));
  let repaired = false;
  for (const item of items) {
    if (item.parent_id && !folderIds.has(item.parent_id)) {
      item.parent_id = null;
      repaired = true;
    }
    if (!item.icon_data_url) {
      const cached = getCachedFavicon(item.url);
      if (cached?.data_url) {
        item.icon_data_url = cached.data_url;
        item.icon_url = item.icon_url || cached.icon_url;
      }
    }
  }
  if (repaired) {
    saveBookmarksRaw(items);
  }
  return items;
}

export async function addBookmark(
  rawUrl: string,
  title?: string | null,
  candidateIconUrl?: string | null,
  parentId?: string | null
): Promise<BookmarkItem> {
  const normalized = rawUrl.startsWith("http") ? rawUrl : `https://${rawUrl}`;
  const items = loadBookmarksRaw();
  const existing = items.find((b) => (b.type ?? "bookmark") === "bookmark" && b.url === normalized);
  const now = Date.now();
  const resolved = await resolveSiteLogo(normalized, candidateIconUrl || undefined, title || undefined);

  if (existing) {
    if (title) existing.title = title;
    if (parentId !== undefined) existing.parent_id = parentId;
    if (resolved?.data_url) {
      existing.icon_data_url = resolved.data_url;
      existing.icon_url = resolved.icon_url;
    }
    existing.updated_at = now;
    saveBookmarksRaw(items);
    return existing;
  }

  let fallbackTitle = normalized;
  try {
    fallbackTitle = new URL(normalized).hostname.replace(/^www\./, "") || normalized;
  } catch {}

  const item: BookmarkItem = {
    id: crypto.randomUUID(),
    type: "bookmark",
    parent_id: parentId ?? null,
    title: (title && title.trim()) || fallbackTitle,
    url: normalized,
    icon_url: resolved?.icon_url || candidateIconUrl || undefined,
    icon_data_url: resolved?.data_url,
    created_at: now,
    updated_at: now,
  };
  items.push(item);
  saveBookmarksRaw(items);
  return item;
}

export function addBookmarkFolder(title: string, parentId?: string | null): BookmarkItem {
  const items = loadBookmarksRaw();
  const now = Date.now();
  const folder: BookmarkItem = {
    id: crypto.randomUUID(),
    type: "folder",
    parent_id: parentId ?? null,
    title: title.trim() || "New Folder",
    url: "",
    created_at: now,
    updated_at: now,
  };
  items.push(folder);
  saveBookmarksRaw(items);
  return folder;
}

export async function updateBookmark(
  id: string,
  rawUrl: string,
  title?: string | null,
  refreshIcon = false,
  parentId?: string | null
): Promise<BookmarkItem> {
  const items = loadBookmarksRaw();
  const item = items.find((b) => b.id === id);
  if (!item) throw new Error("Bookmark not found");
  if (title !== undefined && title !== null && title.trim()) {
    item.title = title.trim();
  }
  if (parentId !== undefined) {
    if (parentId === null) {
      item.parent_id = null;
    } else if (parentId !== id && items.some((b) => b.id === parentId && b.type === "folder")) {
      item.parent_id = parentId;
    }
  }
  if ((item.type ?? "bookmark") === "bookmark") {
    const normalized = rawUrl.startsWith("http") ? rawUrl : `https://${rawUrl}`;
    item.url = normalized;
    if (refreshIcon || !item.icon_data_url) {
      const resolved = await resolveSiteLogo(normalized, item.icon_url, item.title, refreshIcon);
      if (resolved) {
        item.icon_data_url = resolved.data_url;
        item.icon_url = resolved.icon_url;
      }
    }
  }
  item.updated_at = Date.now();
  saveBookmarksRaw(items);
  return item;
}

export function reorderBookmark(
  draggedId: string,
  targetId: string,
  position: "before" | "after"
): BookmarkItem[] {
  if (draggedId === targetId) return loadBookmarksRaw();
  const items = loadBookmarksRaw();
  const fromIdx = items.findIndex((b) => b.id === draggedId);
  if (fromIdx === -1) return items;
  const [moved] = items.splice(fromIdx, 1);
  const targetIdx = items.findIndex((b) => b.id === targetId);
  if (targetIdx === -1) {
    items.splice(fromIdx, 0, moved);
    return items;
  }
  const insertIdx = position === "after" ? targetIdx + 1 : targetIdx;
  items.splice(insertIdx, 0, moved);
  saveBookmarksRaw(items);
  return items;
}

export function deleteBookmark(id: string): void {
  const items = loadBookmarksRaw();
  const toDelete = new Set<string>([id]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const item of items) {
      if (item.parent_id && toDelete.has(item.parent_id) && !toDelete.has(item.id)) {
        toDelete.add(item.id);
        changed = true;
      }
    }
  }
  saveBookmarksRaw(items.filter((b) => !toDelete.has(b.id)));
}

// ---------- History ----------
function getHistoryPath(): string {
  return path.join(getUserDataDir(), "history.json");
}

let nativeHistoryInitialized = false;

function ensureNativeHistory() {
  const addon = getNativeAddon();
  if (!addon) {
    throw new Error("Native addon (native/yoonshield.node) is not available. Run `npm run build:shield`.");
  }
  if (!nativeHistoryInitialized) {
    const cfg = loadConfig();
    const retentionDays = cfg.history_settings?.retention_days ?? 90;
    const maxEntries = cfg.history_settings?.max_entries ?? 5000;
    addon.historyInit(getHistoryPath(), retentionDays, maxEntries);
    nativeHistoryInitialized = true;
  }
  return addon;
}

export function flushHistory(): void {
  if (!nativeHistoryInitialized) return;
  try {
    getNativeAddon()?.historyFlush();
  } catch {
    // ignore
  }
}

export function recordHistory(
  url: string,
  title?: string | null,
  candidateIcon?: string | null
): HistoryItem | null {
  const cfg = loadConfig();
  if (cfg.history_settings && !cfg.history_settings.enabled) return null;
  if (!url || !/^https?:\/\//i.test(url)) return null;

  const now = Date.now();
  const cached = getCachedFavicon(url);
  const maxEntries = cfg.history_settings?.max_entries ?? 5000;

  let fallbackTitle = url;
  try {
    fallbackTitle = new URL(url).hostname;
  } catch {}
  const resolvedTitle = (title && title.trim()) || fallbackTitle;

  return ensureNativeHistory().historyRecord(
    crypto.randomUUID(),
    url,
    resolvedTitle,
    now,
    candidateIcon || cached?.icon_url || null,
    cached?.data_url || null,
    maxEntries
  );
}

export function updateHistoryTitle(url: string, title: string): boolean {
  if (!url || !title) return false;
  return ensureNativeHistory().historyUpdateTitle(url, title);
}

export function listHistory(search?: string, limit = 100, offset = 0): HistoryQueryResult {
  return ensureNativeHistory().historyList(search ?? null, limit, offset);
}

export function deleteHistoryItem(id: string): boolean {
  return ensureNativeHistory().historyDeleteItem(id);
}

export function deleteHistoryItems(ids: string[]): number {
  return ensureNativeHistory().historyDeleteItems(ids);
}

export function clearHistory(timeRange?: string): number {
  const now = Date.now();
  let cutoff: number | null = null;
  if (timeRange === "hour") cutoff = now - 3600_000;
  else if (timeRange === "day") cutoff = now - 86400_000;
  else if (timeRange === "week") cutoff = now - 7 * 86400_000;
  else if (timeRange === "month") cutoff = now - 30 * 86400_000;

  return ensureNativeHistory().historyClear(cutoff);
}

// ---------- Wallpapers ----------
const IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".avif"]);

export async function selectWallpaperDir(): Promise<string | null> {
  const res = await dialog.showOpenDialog({
    title: "Select Wallpaper Folder",
    defaultPath: app.getPath("pictures") || os.homedir(),
    properties: ["openDirectory"],
  });
  if (res.canceled || res.filePaths.length === 0) return null;
  return res.filePaths[0];
}

export function listWallpaperImages(folderPath: string): string[] {
  if (!folderPath || !fs.existsSync(folderPath)) return [];
  try {
    return fs
      .readdirSync(folderPath, { withFileTypes: true })
      .filter((d) => d.isFile() && IMAGE_EXTS.has(path.extname(d.name).toLowerCase()))
      .map((d) => path.join(folderPath, d.name))
      .sort();
  } catch {
    return [];
  }
}

export function readWallpaperBytes(filePath: string): { mime: string; data: Buffer } {
  const data = fs.readFileSync(filePath);
  const ext = path.extname(filePath).toLowerCase().replace(".", "");
  const mime = ext === "jpg" ? "image/jpeg" : `image/${ext || "png"}`;
  return { mime, data };
}

function fileSizeSafe(filePath: string): number {
  try {
    return fs.existsSync(filePath) ? fs.statSync(filePath).size : 0;
  } catch {
    return 0;
  }
}

function unlinkSafe(filePath: string): void {
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {}
}

function rmDirSafe(dirPath: string): void {
  try {
    if (fs.existsSync(dirPath)) fs.rmSync(dirPath, { recursive: true, force: true });
  } catch {}
}

function resetYoonSpaceAppData(): void {
  // Reset in-memory caches and remove persisted user settings/data files
  configCache = null;
  sitePermissionsCache = {};
  unlinkSafe(getConfigPath());
  unlinkSafe(getSitePermissionsPath());

  // Clear browsing history (in-memory index + disk)
  try {
    clearHistory("all");
  } catch {}
  unlinkSafe(path.join(getUserDataDir(), "history.json"));

  // Remove bookmarks & downloads records
  unlinkSafe(path.join(getUserDataDir(), "bookmarks.json"));
  unlinkSafe(path.join(getUserDataDir(), "downloads.json"));

  // Clear YoonShield downloaded filter cache
  rmDirSafe(path.join(getCacheDir(), "shield"));
}

// ---------- Cache Management ----------
export async function getCacheInfo(): Promise<CacheInfo> {
  const ses = session.defaultSession;
  const userDataDir = app.getPath("userData");
  const localStorageDir = path.join(userDataDir, "Local Storage");
  const indexedDbDir = path.join(userDataDir, "IndexedDB");
  const swDir = path.join(userDataDir, "Service Worker");
  const cacheStorageDir = path.join(userDataDir, "CacheStorage");
  const favDir = getFaviconCacheDir();
  const shieldDir = path.join(getCacheDir(), "shield");

  const addon = getNativeAddon();
  if (!addon) {
    throw new Error("Native addon (native/yoonshield.node) is not available. Run `npm run build:shield`.");
  }

  const [httpBytes, vaultStats, scannedDirs] = await Promise.all([
    ses.getCacheSize().catch(() => 0),
    getVaultStats().catch(() => ({ cookies_size_bytes: 0 })),
    addon.scanDirsStats([localStorageDir, indexedDbDir, swDir, cacheStorageDir, favDir, shieldDir]),
  ]);

  const empty = { bytes: 0, count: 0 };
  const siteDataBytes =
    (scannedDirs[0]?.bytes ?? 0) +
    (scannedDirs[1]?.bytes ?? 0) +
    (scannedDirs[2]?.bytes ?? 0) +
    (scannedDirs[3]?.bytes ?? 0);
  const siteDataCount =
    (scannedDirs[0]?.count ?? 0) +
    (scannedDirs[1]?.count ?? 0) +
    (scannedDirs[2]?.count ?? 0) +
    (scannedDirs[3]?.count ?? 0);
  const favStats = scannedDirs[4] ?? empty;
  const shieldStats = scannedDirs[5] ?? empty;
  const cookiesBytes = vaultStats.cookies_size_bytes ?? 0;

  const yoonspaceFiles = [
    getConfigPath(),
    getSitePermissionsPath(),
    path.join(getUserDataDir(), "bookmarks.json"),
    path.join(getUserDataDir(), "history.json"),
    path.join(getUserDataDir(), "downloads.json"),
  ];
  const yoonspaceDataBytes = yoonspaceFiles.reduce((acc, fp) => acc + fileSizeSafe(fp), 0);

  const total = httpBytes + siteDataBytes + cookiesBytes + favStats.bytes + yoonspaceDataBytes;

  return {
    size_bytes: total,
    formatted_size: formatBytes(total),
    http_cache_bytes: httpBytes,
    http_cache_formatted: formatBytes(httpBytes),
    site_data_bytes: siteDataBytes,
    site_data_formatted: formatBytes(siteDataBytes),
    favicon_cache_bytes: favStats.bytes,
    favicon_cache_formatted: formatBytes(favStats.bytes),
    shield_cache_bytes: shieldStats.bytes,
    shield_cache_formatted: formatBytes(shieldStats.bytes),
    cache_dir: getCacheDir(),
    cache_limit_mb: 512,
    categories: [
      {
        id: "http_cache",
        label: "Chromium HTTP Cache",
        description: "Cached scripts, images, and stylesheets",
        size_bytes: httpBytes,
        formatted_size: formatBytes(httpBytes),
        file_count: 0,
        path: path.join(userDataDir, "Cache"),
        clearable: true,
      },
      {
        id: "site_data",
        label: "Site Storage & Service Workers",
        description: "IndexedDB, LocalStorage, Service Workers, and CacheStorage",
        size_bytes: siteDataBytes,
        formatted_size: formatBytes(siteDataBytes),
        file_count: siteDataCount,
        path: localStorageDir,
        clearable: true,
      },
      {
        id: "cookies",
        label: "Cookies & Active Sessions",
        description: "Website cookies, auth tokens, and active logins",
        size_bytes: cookiesBytes,
        formatted_size: formatBytes(cookiesBytes),
        file_count: 0,
        path: path.join(userDataDir, "Cookies"),
        clearable: true,
      },
      {
        id: "favicons",
        label: "Favicon & Logo Cache",
        description: "Cached site icons for dock & bookmarks",
        size_bytes: favStats.bytes,
        formatted_size: formatBytes(favStats.bytes),
        file_count: favStats.count,
        path: getFaviconCacheDir(),
        clearable: true,
      },
      {
        id: "yoonspace_data",
        label: "YoonSpace Settings & Data",
        description: "Settings, bookmarks, history, downloads, and site permissions",
        size_bytes: yoonspaceDataBytes,
        formatted_size: formatBytes(yoonspaceDataBytes),
        file_count: yoonspaceFiles.filter((fp) => fs.existsSync(fp)).length,
        path: getConfigDir(),
        clearable: true,
      },
    ],
  };
}

export async function clearBrowserCache(scope: CacheClearScope = "all"): Promise<CacheInfo> {
  const ses = session.defaultSession;
  const userDataDir = app.getPath("userData");
  if (scope === "http_cache" || scope === "all") {
    await ses.clearCache();
    await ses.clearCodeCaches({}).catch(() => {});
  }
  if (scope === "site_data" || scope === "all") {
    await ses.clearStorageData({
      storages: ["indexdb", "localstorage", "serviceworkers", "cachestorage"],
    });
    // Remove leftover empty LevelDB/storage scaffolding directories so disk usage drops to 0 B
    rmDirSafe(path.join(userDataDir, "Local Storage"));
    rmDirSafe(path.join(userDataDir, "IndexedDB"));
    rmDirSafe(path.join(userDataDir, "Service Worker"));
    rmDirSafe(path.join(userDataDir, "CacheStorage"));
  }
  if (scope === "cookies" || scope === "all") {
    await clearPersistentCookies();
  }
  if (scope === "favicons" || scope === "all") {
    clearFaviconCache();
  }
  if (scope === "yoonspace_data" || scope === "all") {
    resetYoonSpaceAppData();
  }
  return getCacheInfo();
}

// ---------- Site Permissions ----------
let sitePermissionsCache: SitePermissionsMap | null = null;

function getSitePermissionsPath(): string {
  return path.join(getConfigDir(), "permissions.json");
}

function saveSitePermissions(map: SitePermissionsMap): void {
  sitePermissionsCache = map;
  try {
    fs.writeFileSync(getSitePermissionsPath(), JSON.stringify(map, null, 2), "utf-8");
  } catch (err) {
    console.error("Failed to save site permissions:", err);
  }
}

export function loadSitePermissions(): SitePermissionsMap {
  if (sitePermissionsCache) return sitePermissionsCache;
  const p = getSitePermissionsPath();
  if (fs.existsSync(p)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(p, "utf-8")) as SitePermissionsMap;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        sitePermissionsCache = parsed;
        return sitePermissionsCache;
      }
    } catch {
      // fall through
    }
  }
  sitePermissionsCache = {};
  return sitePermissionsCache;
}

export function getSitePermissionsForOrigin(
  origin: string
): Partial<Record<SitePermissionType, "allow" | "block">> {
  const map = loadSitePermissions();
  return { ...(map[origin] || {}) };
}

export function setSitePermission(
  origin: string,
  permission: SitePermissionType,
  decision: SitePermissionDecision
): SitePermissionsMap {
  const map = { ...loadSitePermissions() };
  const current = { ...(map[origin] || {}) };
  if (decision === "ask") {
    delete current[permission];
    if (Object.keys(current).length === 0) {
      delete map[origin];
    } else {
      map[origin] = current;
    }
  } else {
    current[permission] = decision;
    map[origin] = current;
  }
  saveSitePermissions(map);
  return map;
}

export function clearSitePermissions(origin?: string): SitePermissionsMap {
  if (origin) {
    const map = { ...loadSitePermissions() };
    delete map[origin];
    saveSitePermissions(map);
    return map;
  }
  saveSitePermissions({});
  return {};
}
