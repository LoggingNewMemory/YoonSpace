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
  getConfigDir,
  getFaviconCacheDir,
  getUserDataDir,
} from "./state";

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
  saveConfig(def);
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
    return { origin: u.origin, host: u.hostname };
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

export async function fetchAsDataUrl(targetUrl: string): Promise<string | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(targetUrl, {
      signal: controller.signal,
      headers: { "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/134.0.0.0 Safari/537.36" },
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const ct = res.headers.get("content-type") || "image/png";
    if (!ct.startsWith("image/") && !ct.includes("icon") && !ct.includes("svg")) {
      return null;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length === 0 || buf.length > 512 * 1024) return null;
    return `data:${ct.split(";")[0]};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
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
    `https://www.google.com/s2/favicons?domain=${encodeURIComponent(norm.host)}&sz=64`,
  ].filter((c): c is string => Boolean(c));

  for (const cand of candidates) {
    if (cand.startsWith("data:image/")) {
      return saveFaviconToCache(rawUrl, cand, cand, title);
    }
    const dataUrl = await fetchAsDataUrl(cand);
    if (dataUrl) {
      return saveFaviconToCache(rawUrl, dataUrl, cand, title);
    }
  }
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
  for (const item of items) {
    if (!item.icon_data_url) {
      const cached = getCachedFavicon(item.url);
      if (cached?.data_url) {
        item.icon_data_url = cached.data_url;
        item.icon_url = item.icon_url || cached.icon_url;
      }
    }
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
    item.parent_id = parentId;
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

function loadHistoryRaw(): HistoryItem[] {
  return readJsonArray<HistoryItem>(getHistoryPath());
}

function saveHistoryRaw(items: HistoryItem[]): void {
  writeJsonAtomic(getHistoryPath(), items);
}

export function recordHistory(
  url: string,
  title?: string | null,
  candidateIcon?: string | null
): HistoryItem | null {
  const cfg = loadConfig();
  if (cfg.history_settings && !cfg.history_settings.enabled) return null;
  if (!url || !/^https?:\/\//i.test(url)) return null;

  const items = loadHistoryRaw();
  const now = Date.now();
  const cached = getCachedFavicon(url);
  const existingIdx = items.findIndex((h) => h.url === url);

  let record: HistoryItem;
  if (existingIdx >= 0) {
    const existing = items[existingIdx];
    existing.visited_at = now;
    existing.visit_count = (existing.visit_count || 1) + 1;
    if (title && title.trim() && title !== url) existing.title = title.trim();
    if (cached?.data_url) existing.icon_data_url = cached.data_url;
    if (candidateIcon) existing.icon_url = candidateIcon;
    items.splice(existingIdx, 1);
    items.unshift(existing);
    record = existing;
  } else {
    let fallbackTitle = url;
    try {
      fallbackTitle = new URL(url).hostname;
    } catch {}
    record = {
      id: crypto.randomUUID(),
      url,
      title: (title && title.trim()) || fallbackTitle,
      visited_at: now,
      visit_count: 1,
      icon_url: candidateIcon || cached?.icon_url,
      icon_data_url: cached?.data_url,
    };
    items.unshift(record);
  }

  const maxEntries = cfg.history_settings?.max_entries ?? 5000;
  if (items.length > maxEntries) {
    items.length = maxEntries;
  }
  saveHistoryRaw(items);
  return record;
}

export function updateHistoryTitle(url: string, title: string): boolean {
  if (!url || !title) return false;
  const items = loadHistoryRaw();
  const item = items.find((h) => h.url === url);
  if (!item) return false;
  item.title = title;
  saveHistoryRaw(items);
  return true;
}

export function listHistory(search?: string, limit = 100, offset = 0): HistoryQueryResult {
  let items = loadHistoryRaw();
  if (search && search.trim()) {
    const q = search.trim().toLowerCase();
    items = items.filter(
      (h) => h.url.toLowerCase().includes(q) || h.title.toLowerCase().includes(q)
    );
  }
  const total = items.length;
  const sliced = items.slice(offset, offset + limit);
  return {
    items: sliced,
    total,
    has_more: offset + sliced.length < total,
  };
}

export function deleteHistoryItem(id: string): boolean {
  const items = loadHistoryRaw();
  const next = items.filter((h) => h.id !== id);
  if (next.length === items.length) return false;
  saveHistoryRaw(next);
  return true;
}

export function deleteHistoryItems(ids: string[]): number {
  const set = new Set(ids);
  const items = loadHistoryRaw();
  const next = items.filter((h) => !set.has(h.id));
  const removed = items.length - next.length;
  if (removed > 0) saveHistoryRaw(next);
  return removed;
}

export function clearHistory(timeRange?: string): number {
  const items = loadHistoryRaw();
  if (!timeRange || timeRange === "all") {
    saveHistoryRaw([]);
    return items.length;
  }
  const now = Date.now();
  let cutoff = 0;
  if (timeRange === "hour") cutoff = now - 3600_000;
  else if (timeRange === "day") cutoff = now - 86400_000;
  else if (timeRange === "week") cutoff = now - 7 * 86400_000;
  else if (timeRange === "month") cutoff = now - 30 * 86400_000;

  const kept = items.filter((h) => h.visited_at < cutoff);
  const removed = items.length - kept.length;
  saveHistoryRaw(kept);
  return removed;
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

// ---------- Cache Management ----------
function dirStats(dirPath: string): { bytes: number; count: number } {
  if (!fs.existsSync(dirPath)) return { bytes: 0, count: 0 };
  let bytes = 0;
  let count = 0;
  const stack = [dirPath];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    try {
      const entries = fs.readdirSync(cur, { withFileTypes: true });
      for (const e of entries) {
        const full = path.join(cur, e.name);
        if (e.isDirectory()) {
          stack.push(full);
        } else if (e.isFile()) {
          bytes += fs.statSync(full).size;
          count++;
        }
      }
    } catch {
      // ignore
    }
  }
  return { bytes, count };
}

export async function getCacheInfo(): Promise<CacheInfo> {
  const ses = session.defaultSession;
  let httpBytes = 0;
  try {
    httpBytes = await ses.getCacheSize();
  } catch {
    httpBytes = 0;
  }
  const userDataDir = app.getPath("userData");
  const siteDataStats = dirStats(path.join(userDataDir, "Local Storage"));
  const favStats = dirStats(getFaviconCacheDir());
  const shieldStats = dirStats(path.join(getCacheDir(), "shield"));

  const total = httpBytes + siteDataStats.bytes + favStats.bytes + shieldStats.bytes;

  return {
    size_bytes: total,
    formatted_size: formatBytes(total),
    http_cache_bytes: httpBytes,
    http_cache_formatted: formatBytes(httpBytes),
    site_data_bytes: siteDataStats.bytes,
    site_data_formatted: formatBytes(siteDataStats.bytes),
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
        description: "IndexedDB, LocalStorage, and CacheStorage",
        size_bytes: siteDataStats.bytes,
        formatted_size: formatBytes(siteDataStats.bytes),
        file_count: siteDataStats.count,
        path: path.join(userDataDir, "Local Storage"),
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
    ],
  };
}

export async function clearBrowserCache(scope: CacheClearScope = "all"): Promise<CacheInfo> {
  const ses = session.defaultSession;
  if (scope === "http_cache" || scope === "all") {
    await ses.clearCache();
  }
  if (scope === "site_data" || scope === "all") {
    await ses.clearStorageData({
      storages: ["indexdb", "localstorage", "serviceworkers", "cachestorage"],
    });
  }
  if (scope === "favicons" || scope === "all") {
    clearFaviconCache();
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
