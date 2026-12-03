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

export type UnlistenFn = () => void;

type YoonspaceIPCBridge = {
  invoke: <T = unknown>(command: string, args?: Record<string, unknown>) => Promise<T>;
  listen: <T = unknown>(
    event: string,
    handler: (event: { event: string; payload: T }) => void
  ) => Promise<UnlistenFn>;
};

function getIPC(): YoonspaceIPCBridge {
  const w = window as unknown as { yoonspaceIPC?: YoonspaceIPCBridge };
  if (w.yoonspaceIPC) return w.yoonspaceIPC;
  throw new Error("Electron yoonspaceIPC bridge is not available");
}

function invoke<T = unknown>(command: string, args?: Record<string, unknown>): Promise<T> {
  return getIPC().invoke<T>(command, args);
}

function listen<T = unknown>(
  event: string,
  handler: (event: { event: string; payload: T }) => void
): Promise<UnlistenFn> {
  return getIPC().listen<T>(event, handler);
}
import type {
  AppConfig,
  BookmarkItem,
  CacheInfo,
  DownloadItem,
  EngineerToken,
  ExtensionItem,
  HistoryItem,
  HistoryQueryResult,
  HistoryStats,
  MemoryOptimizationResult,
  MemoryStats,
  PerformanceInfo,
  PerformancePreset,
  ResolvedSiteLogo,
  SavedCredential,
  ShieldBlockEvent,
  ShieldSettings,
  ShieldStats,
  SplitBounds,
  TabBreakdown,
  VaultStats,
  WebviewLoadProgressEvent,
} from "../types";

export const tauriIpc = {
  // Event listening
  listen<T>(event: string, handler: (event: { event: string; payload: T }) => void): Promise<UnlistenFn> {
    return listen<T>(event, handler);
  },
  // Window controls
  async startDragging(): Promise<void> {
    try {
      await invoke("window_start_dragging");
    } catch (e) {
      console.warn("window_start_dragging failed:", e);
    }
  },

  async minimizeWindow(): Promise<void> {
    try {
      await invoke("window_minimize");
    } catch (e) {
      console.warn("window_minimize failed:", e);
    }
  },

  async toggleMaximizeWindow(): Promise<void> {
    try {
      await invoke("window_toggle_maximize");
    } catch (e) {
      console.warn("window_toggle_maximize failed:", e);
    }
  },

  async closeWindow(): Promise<void> {
    try {
      await invoke("window_close");
    } catch (e) {
      console.warn("window_close failed:", e);
    }
  },

  async isWindowMaximized(): Promise<boolean> {
    try {
      return await invoke<boolean>("window_is_maximized");
    } catch {
      return false;
    }
  },

  // Telemetry
  async getTelemetry(): Promise<MemoryStats> {
    try {
      return await invoke<MemoryStats>("get_telemetry");
    } catch (e) {
      console.warn("get_telemetry failed:", e);
      return { resident_mb: 42.0, total_rss_mb: 180.0, shared_mb: 138.0, virtual_mb: 500.0 };
    }
  },

  // Config
  async getAppConfig(): Promise<AppConfig> {
    try {
      return await invoke<AppConfig>("get_app_config");
    } catch (e) {
      console.warn("get_app_config failed, returning fallback:", e);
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
        media_volume: 100,
        wallpaper_settings: {
          folder_path: "",
          transparency: 50,
          order: "randomized",
          change_interval_secs: 300,
        },
      };
    }
  },

  async updateAppConfig(config: AppConfig): Promise<void> {
    try {
      await invoke("update_app_config", { config });
    } catch (e) {
      console.warn("update_app_config failed:", e);
    }
  },

  async setMediaVolume(volume: number, persist = true): Promise<void> {
    try {
      const clamped = Math.max(0, Math.min(100, Math.round(volume)));
      await invoke("set_media_volume", { volume: clamped, persist });
    } catch (e) {
      console.warn("set_media_volume failed:", e);
    }
  },

  async getSearchSuggestions(query: string, engineId: string): Promise<string[]> {
    try {
      return await invoke<string[]>("get_search_suggestions", { query, engineId });
    } catch {
      return [];
    }
  },

  // WebViews
  async spawnSingleView(url: string, bounds: SplitBounds, tabId?: string, zoom?: number): Promise<void> {
    try {
      await invoke("spawn_single_view", {
        req: {
          tab_id: tabId,
          url,
          bounds,
          zoom: zoom ?? null,
        },
      });
    } catch (e) {
      console.error("spawn_single_view failed:", e);
      throw e;
    }
  },

  async spawnSplit(
    leftUrl: string,
    rightUrl: string,
    bounds: SplitBounds,
    tabId?: string,
    leftZoom?: number,
    rightZoom?: number
  ): Promise<void> {
    try {
      await invoke("spawn_split", {
        req: {
          tab_id: tabId,
          left_url: leftUrl,
          right_url: rightUrl,
          bounds,
          left_zoom: leftZoom ?? null,
          right_zoom: rightZoom ?? null,
        },
      });
    } catch (e) {
      console.error("spawn_split failed:", e);
      throw e;
    }
  },

  async updateSplitLayout(bounds: SplitBounds): Promise<void> {
    try {
      await invoke("update_split_layout", { bounds });
    } catch (e) {
      console.warn("update_split_layout failed:", e);
    }
  },

  async setSplitRatio(ratio: number, tabId?: string): Promise<void> {
    try {
      await invoke("set_split_ratio", { tabId, ratio });
    } catch (e) {
      console.warn("set_split_ratio failed:", e);
    }
  },

  async navigateSplit(pane: "left" | "right", url: string): Promise<void> {
    try {
      await invoke("navigate_split", { pane, url });
    } catch (e) {
      console.warn("navigate_split failed:", e);
    }
  },

  async navigateTab(tabId: string, url: string): Promise<void> {
    try {
      await invoke("navigate_tab", { tabId, url });
    } catch (e) {
      console.error("navigate_tab failed:", e);
      throw e;
    }
  },

  async goBack(tabId: string): Promise<void> {
    try {
      await invoke("webview_go_back", { tabId });
    } catch (e) {
      console.warn("webview_go_back failed:", e);
    }
  },

  async goForward(tabId: string): Promise<void> {
    try {
      await invoke("webview_go_forward", { tabId });
    } catch (e) {
      console.warn("webview_go_forward failed:", e);
    }
  },

  async reload(tabId: string): Promise<void> {
    try {
      await invoke("webview_reload", { tabId });
    } catch (e) {
      console.warn("webview_reload failed:", e);
    }
  },

  async setWebviewZoom(tabId: string, zoom: number, pane?: "single" | "left" | "right"): Promise<number> {
    try {
      return await invoke<number>("set_webview_zoom", {
        tabId,
        pane: pane && pane !== "single" ? pane : null,
        zoom,
      });
    } catch (e) {
      console.warn("set_webview_zoom failed:", e);
      return zoom;
    }
  },

  async getWebviewZoom(tabId: string, pane?: "single" | "left" | "right"): Promise<number> {
    try {
      return await invoke<number>("get_webview_zoom", {
        tabId,
        pane: pane && pane !== "single" ? pane : null,
      });
    } catch (e) {
      console.warn("get_webview_zoom failed:", e);
      return 1.0;
    }
  },

  async zoomIn(tabId: string, pane?: "single" | "left" | "right"): Promise<number> {
    try {
      return await invoke<number>("webview_zoom_in", {
        tabId,
        pane: pane && pane !== "single" ? pane : null,
      });
    } catch (e) {
      console.warn("webview_zoom_in failed:", e);
      return 1.0;
    }
  },

  async zoomOut(tabId: string, pane?: "single" | "left" | "right"): Promise<number> {
    try {
      return await invoke<number>("webview_zoom_out", {
        tabId,
        pane: pane && pane !== "single" ? pane : null,
      });
    } catch (e) {
      console.warn("webview_zoom_out failed:", e);
      return 1.0;
    }
  },

  async resetZoom(tabId: string, pane?: "single" | "left" | "right"): Promise<number> {
    try {
      return await invoke<number>("webview_zoom_reset", {
        tabId,
        pane: pane && pane !== "single" ? pane : null,
      });
    } catch (e) {
      console.warn("webview_zoom_reset failed:", e);
      return 1.0;
    }
  },

  async mediaCommand(
    command: "play_pause" | "play" | "pause" | "next" | "prev" | "seek" | "volume" | "mute" | "pip",
    tabId?: string,
    value?: number
  ): Promise<void> {
    try {
      await invoke("webview_media_command", { tabId: tabId || null, command, value: value ?? null });
    } catch (e) {
      console.warn("webview_media_command failed:", e);
    }
  },

  async checkSplitActive(): Promise<boolean> {
    try {
      return await invoke<boolean>("check_split_active");
    } catch {
      return false;
    }
  },

  async hideWebviews(): Promise<void> {
    try {
      await invoke("hide_webviews");
    } catch (e) {
      console.warn("hide_webviews failed:", e);
    }
  },

  async setDragMode(active: boolean): Promise<void> {
    try {
      await invoke("set_drag_mode", { active });
    } catch (e) {
      console.warn("set_drag_mode failed:", e);
    }
  },

  async showTabView(tabId: string, bounds: SplitBounds): Promise<boolean> {
    try {
      return (await invoke<boolean>("show_tab_view", { tabId, bounds })) ?? false;
    } catch (e) {
      console.warn("show_tab_view failed:", e);
      return false;
    }
  },

  async minimizeSplitPane(
    tabId: string,
    paneToMinimize: "left" | "right",
    minimizedTabId: string,
    bounds: SplitBounds
  ): Promise<boolean> {
    try {
      return (
        (await invoke<boolean>("minimize_split_pane", {
          tabId,
          paneToMinimize,
          minimizedTabId,
          bounds,
        })) ?? false
      );
    } catch (e) {
      console.warn("minimize_split_pane failed:", e);
      return false;
    }
  },

  async mergeTabsToSplit(
    activeTabId: string,
    otherTabId: string,
    otherPane: "left" | "right",
    bounds: SplitBounds
  ): Promise<boolean> {
    try {
      return (
        (await invoke<boolean>("merge_tabs_to_split", {
          activeTabId,
          otherTabId,
          otherPane,
          bounds,
        })) ?? false
      );
    } catch (e) {
      console.warn("merge_tabs_to_split failed:", e);
      return false;
    }
  },

  async closeTab(tabId: string): Promise<void> {
    try {
      await invoke("close_tab", { tabId });
    } catch (e) {
      console.warn("close_tab failed:", e);
    }
  },

  async closeSplit(): Promise<void> {
    try {
      await invoke("close_split");
    } catch (e) {
      console.warn("close_split failed:", e);
    }
  },

  // YoonSpace Shields (Powered by Brave adblock-rust)
  async getShieldStats(): Promise<ShieldStats> {
    try {
      return await invoke<ShieldStats>("get_shield_stats");
    } catch (e) {
      console.warn("get_shield_stats failed:", e);
      return {
        enabled: true,
        block_trackers: true,
        upgrade_https: true,
        aggressive_sandbox: false,
        total_blocked: 0,
        total_breakdown: { total: 0, trackers: 0, ads: 0, miners: 0 },
        tab_blocked: {},
        tab_breakdown: {},
        recent_blocked: [],
      };
    }
  },

  async updateShieldSettings(settings: ShieldSettings): Promise<ShieldStats> {
    try {
      return await invoke<ShieldStats>("update_shield_settings", { settings });
    } catch (e) {
      console.warn("update_shield_settings failed:", e);
      return this.getShieldStats();
    }
  },

  async toggleShield(enabled: boolean): Promise<boolean> {
    try {
      return await invoke<boolean>("toggle_shield", { enabled });
    } catch (e) {
      console.warn("toggle_shield failed:", e);
      return enabled;
    }
  },

  async toggleShieldTrackers(enabled: boolean): Promise<boolean> {
    try {
      return await invoke<boolean>("toggle_shield_trackers", { enabled });
    } catch (e) {
      console.warn("toggle_shield_trackers failed:", e);
      return enabled;
    }
  },

  async toggleShieldHttps(enabled: boolean): Promise<boolean> {
    try {
      return await invoke<boolean>("toggle_shield_https", { enabled });
    } catch (e) {
      console.warn("toggle_shield_https failed:", e);
      return enabled;
    }
  },

  async toggleShieldSandbox(enabled: boolean): Promise<boolean> {
    try {
      return await invoke<boolean>("toggle_shield_sandbox", { enabled });
    } catch (e) {
      console.warn("toggle_shield_sandbox failed:", e);
      return enabled;
    }
  },

  async getTabShieldCount(tabId: string): Promise<number> {
    try {
      return await invoke<number>("get_tab_shield_count", { tabId });
    } catch {
      return 0;
    }
  },

  async getTabShieldBreakdown(tabId: string): Promise<TabBreakdown> {
    try {
      return await invoke<TabBreakdown>("get_tab_shield_breakdown", { tabId });
    } catch {
      return { total: 0, trackers: 0, ads: 0, miners: 0 };
    }
  },

  async checkShieldUrl(url: string, sourceUrl?: string, reqType?: string): Promise<boolean> {
    try {
      return await invoke<boolean>("check_shield_url", { url, sourceUrl, reqType });
    } catch {
      return false;
    }
  },

  async recordShieldBlock(tabId: string, url: string, category?: string): Promise<void> {
    try {
      await invoke("record_shield_block", { tabId, url, category });
    } catch (e) {
      console.warn("record_shield_block failed:", e);
    }
  },

  async onShieldBlocked(callback: (event: ShieldBlockEvent) => void): Promise<UnlistenFn> {
    return listen<ShieldBlockEvent>("shield-blocked-event", (e) => callback(e.payload));
  },

  async onLoadProgress(callback: (event: WebviewLoadProgressEvent) => void): Promise<UnlistenFn> {
    return listen<WebviewLoadProgressEvent>("webview-load-progress", (e) => callback(e.payload));
  },

  // Cache management
  async getCacheInfo(): Promise<CacheInfo> {
    try {
      return await invoke<CacheInfo>("get_cache_info");
    } catch (e) {
      console.warn("get_cache_info failed:", e);
      return {
        size_bytes: 0,
        formatted_size: "0 B",
        http_cache_bytes: 0,
        http_cache_formatted: "0 B",
        site_data_bytes: 0,
        site_data_formatted: "0 B",
        favicon_cache_bytes: 0,
        favicon_cache_formatted: "0 B",
        shield_cache_bytes: 0,
        shield_cache_formatted: "0 B",
        cache_dir: "",
        cache_limit_mb: 512,
        categories: [],
      };
    }
  },

  async clearBrowserCache(scope: "http_cache" | "site_data" | "favicons" | "all" = "all"): Promise<CacheInfo> {
    try {
      return await invoke<CacheInfo>("clear_browser_cache", { scope });
    } catch (e) {
      console.warn("clear_browser_cache failed:", e);
      return {
        size_bytes: 0,
        formatted_size: "0 B",
        http_cache_bytes: 0,
        http_cache_formatted: "0 B",
        site_data_bytes: 0,
        site_data_formatted: "0 B",
        favicon_cache_bytes: 0,
        favicon_cache_formatted: "0 B",
        shield_cache_bytes: 0,
        shield_cache_formatted: "0 B",
        cache_dir: "",
        cache_limit_mb: 512,
        categories: [],
      };
    }
  },

  // User Data & Encrypted Vault (AES-256-GCM)
  async getVaultStats(): Promise<VaultStats> {
    try {
      return await invoke<VaultStats>("get_vault_stats");
    } catch (e) {
      console.warn("get_vault_stats failed:", e);
      return {
        is_encrypted: true,
        encryption_algorithm: "AES-256-GCM",
        credentials_count: 0,
        tokens_count: 0,
        storage_dir: "",
        vault_file_bytes: 0,
        cookies_size_bytes: 0,
        cookies_formatted_size: "0 B",
      };
    }
  },

  async listSavedCredentials(): Promise<SavedCredential[]> {
    try {
      return await invoke<SavedCredential[]>("list_saved_credentials");
    } catch (e) {
      console.warn("list_saved_credentials failed:", e);
      return [];
    }
  },

  async saveCredential(
    origin: string,
    username: string,
    password: string,
    title?: string
  ): Promise<SavedCredential> {
    return await invoke<SavedCredential>("save_credential", {
      origin,
      username,
      password,
      title,
    });
  },

  async deleteCredential(id: string): Promise<void> {
    await invoke("delete_credential", { id });
  },

  async listEngineerTokens(): Promise<EngineerToken[]> {
    try {
      return await invoke<EngineerToken[]>("list_engineer_tokens");
    } catch (e) {
      console.warn("list_engineer_tokens failed:", e);
      return [];
    }
  },

  async saveEngineerToken(
    service: string,
    label: string,
    token: string,
    notes?: string
  ): Promise<EngineerToken> {
    return await invoke<EngineerToken>("save_engineer_token", {
      service,
      label,
      token,
      notes,
    });
  },

  async deleteEngineerToken(id: string): Promise<void> {
    await invoke("delete_engineer_token", { id });
  },

  async clearVaultData(): Promise<void> {
    await invoke("clear_vault_data");
  },

  async clearPersistentCookies(): Promise<void> {
    await invoke("clear_persistent_cookies");
  },

  // Downloads
  async getDownloads(): Promise<DownloadItem[]> {
    try {
      return await invoke<DownloadItem[]>("get_downloads");
    } catch (e) {
      console.warn("get_downloads failed:", e);
      return [];
    }
  },

  async clearDownloads(): Promise<void> {
    try {
      await invoke("clear_downloads");
    } catch (e) {
      console.warn("clear_downloads failed:", e);
    }
  },

  async openDownloadFile(id: string): Promise<void> {
    try {
      await invoke("open_download_file", { id });
    } catch (e) {
      console.warn("open_download_file failed:", e);
    }
  },

  async openDownloadDir(path?: string): Promise<void> {
    try {
      await invoke("open_download_dir", { path: path || null });
    } catch (e) {
      console.warn("open_download_dir failed:", e);
    }
  },

  async selectDownloadDir(): Promise<string | null> {
    try {
      return await invoke<string | null>("select_download_dir");
    } catch (e) {
      console.warn("select_download_dir failed:", e);
      return null;
    }
  },

  async cancelDownload(id: string): Promise<void> {
    try {
      await invoke("cancel_download", { id });
    } catch (e) {
      console.warn("cancel_download failed:", e);
    }
  },

  // Overlay Notifications
  async showOverlayNotification(
    title: string,
    message: string,
    notificationType: "info" | "success" | "error" | "download" = "info",
    downloadId?: string
  ): Promise<void> {
    try {
      await invoke("show_overlay_notification", {
        title,
        message,
        notificationType,
        downloadId,
      });
    } catch (e) {
      console.warn("show_overlay_notification failed:", e);
    }
  },

  async hideOverlayNotification(): Promise<void> {
    try {
      await invoke("hide_overlay_notification");
    } catch (e) {
      console.warn("hide_overlay_notification failed:", e);
    }
  },

  async setOverlayRightOffset(offset: number): Promise<void> {
    try {
      await invoke("set_overlay_right_offset", { offset });
    } catch (e) {
      console.warn("set_overlay_right_offset failed:", e);
    }
  },

  // Bookmarks & Site Logo Cache
  async listBookmarks(): Promise<BookmarkItem[]> {
    try {
      return await invoke<BookmarkItem[]>("list_bookmarks");
    } catch (e) {
      console.warn("list_bookmarks failed:", e);
      return [];
    }
  },

  async addBookmark(
    url: string,
    title?: string,
    candidateIconUrl?: string
  ): Promise<BookmarkItem> {
    return await invoke<BookmarkItem>("add_bookmark", {
      title: title || null,
      url,
      candidateIconUrl: candidateIconUrl || null,
    });
  },

  async updateBookmark(
    id: string,
    url: string,
    title?: string,
    refreshIcon?: boolean
  ): Promise<BookmarkItem> {
    return await invoke<BookmarkItem>("update_bookmark", {
      id,
      title: title || null,
      url,
      refreshIcon: refreshIcon ?? false,
    });
  },

  async deleteBookmark(id: string): Promise<void> {
    await invoke("delete_bookmark", { id });
  },

  async getCachedFavicon(url: string): Promise<ResolvedSiteLogo | null> {
    try {
      return await invoke<ResolvedSiteLogo | null>("get_cached_favicon", { url });
    } catch {
      return null;
    }
  },

  async resolveSiteLogo(
    url: string,
    candidateIconUrl?: string,
    title?: string,
    forceRefresh?: boolean
  ): Promise<ResolvedSiteLogo | null> {
    try {
      return await invoke<ResolvedSiteLogo>("resolve_site_logo", {
        url,
        candidateIconUrl: candidateIconUrl || null,
        title: title || null,
        forceRefresh: forceRefresh ?? false,
      });
    } catch (e) {
      console.warn("resolve_site_logo failed:", e);
      return null;
    }
  },

  async clearFaviconCache(): Promise<void> {
    try {
      await invoke("clear_favicon_cache");
    } catch (e) {
      console.warn("clear_favicon_cache failed:", e);
    }
  },

  // Wallpaper
  async selectWallpaperDir(): Promise<string | null> {
    try {
      return await invoke<string | null>("select_wallpaper_dir");
    } catch (e) {
      console.warn("select_wallpaper_dir failed:", e);
      return null;
    }
  },

  async listWallpaperImages(folderPath: string): Promise<string[]> {
    try {
      return await invoke<string[]>("list_wallpaper_images", { folderPath });
    } catch (e) {
      console.warn("list_wallpaper_images failed:", e);
      return [];
    }
  },

  async loadWallpaperImage(filePath: string): Promise<string> {
    return await invoke<string>("load_wallpaper_image", { filePath });
  },

  // Performance
  async getPerformanceInfo(): Promise<PerformanceInfo> {
    try {
      return await invoke<PerformanceInfo>("get_performance_info");
    } catch (e) {
      console.warn("get_performance_info failed, using fallback:", e);
      return {
        current_preset: "balanced",
        system_profile: "balanced",
        available_profiles: ["power-saver", "balanced", "performance"],
        cpu_governor: "powersave",
        cpu_model: "Linux CPU",
        cpu_cores: 4,
        cpu_usage_pct: 12.0,
        cpu_freq_mhz: 2400,
        ram_used_mb: 4096.0,
        ram_total_mb: 16384.0,
        yoonspace_ram_mb: 128.0,
        battery_supported: false,
        is_ac_connected: true,
        tab_saver_enabled: true,
      };
    }
  },

  async setPerformancePreset(preset: PerformancePreset): Promise<PerformanceInfo> {
    try {
      return await invoke<PerformanceInfo>("set_performance_preset", { preset });
    } catch (e) {
      console.warn("set_performance_preset failed:", e);
      throw e;
    }
  },

  async optimizeSystemMemory(): Promise<MemoryOptimizationResult> {
    try {
      return await invoke<MemoryOptimizationResult>("optimize_system_memory");
    } catch (e) {
      console.warn("optimize_system_memory failed:", e);
      throw e;
    }
  },

  async setTabSaverMode(enabled: boolean): Promise<boolean> {
    try {
      return await invoke<boolean>("set_tab_saver_mode", { enabled });
    } catch (e) {
      console.warn("set_tab_saver_mode failed:", e);
      return enabled;
    }
  },

  // Browsing History
  async recordHistory(
    url: string,
    title?: string,
    candidateIcon?: string
  ): Promise<HistoryItem | null> {
    try {
      return await invoke<HistoryItem | null>("record_history", {
        url,
        title,
        candidateIcon,
      });
    } catch (e) {
      console.warn("record_history failed:", e);
      return null;
    }
  },

  async updateHistoryTitle(url: string, title: string): Promise<boolean> {
    try {
      return await invoke<boolean>("update_history_title", { url, title });
    } catch (e) {
      console.warn("update_history_title failed:", e);
      return false;
    }
  },

  async updateHistoryFavicon(url: string, dataUrl: string): Promise<boolean> {
    try {
      return await invoke<boolean>("update_history_favicon", { url, dataUrl });
    } catch (e) {
      console.warn("update_history_favicon failed:", e);
      return false;
    }
  },

  async listHistory(
    search?: string,
    limit?: number,
    offset?: number
  ): Promise<HistoryQueryResult> {
    try {
      return await invoke<HistoryQueryResult>("list_history", {
        search,
        limit,
        offset,
      });
    } catch (e) {
      console.warn("list_history failed:", e);
      return { items: [], total: 0, has_more: false };
    }
  },

  async deleteHistoryItem(id: string): Promise<boolean> {
    try {
      return await invoke<boolean>("delete_history_item", { id });
    } catch (e) {
      console.warn("delete_history_item failed:", e);
      return false;
    }
  },

  async deleteHistoryItems(ids: string[]): Promise<number> {
    try {
      return await invoke<number>("delete_history_items", { ids });
    } catch (e) {
      console.warn("delete_history_items failed:", e);
      return 0;
    }
  },

  async clearHistory(timeRange?: string): Promise<number> {
    try {
      return await invoke<number>("clear_history", { timeRange });
    } catch (e) {
      console.warn("clear_history failed:", e);
      return 0;
    }
  },

  async getHistoryStats(): Promise<HistoryStats> {
    try {
      return await invoke<HistoryStats>("get_history_stats");
    } catch (e) {
      console.warn("get_history_stats failed:", e);
      return {
        total_entries: 0,
        unique_domains: 0,
        file_size_bytes: 0,
        formatted_size: "0 B",
        is_enabled: true,
      };
    }
  },

  // Chrome Extensions
  async listExtensions(): Promise<ExtensionItem[]> {
    try {
      return await invoke<ExtensionItem[]>("list_extensions");
    } catch {
      return [];
    }
  },

  async installWebStoreExtension(urlOrId: string): Promise<ExtensionItem> {
    return await invoke<ExtensionItem>("install_webstore_extension", { urlOrId });
  },

  async installUnpackedExtension(): Promise<ExtensionItem | null> {
    return await invoke<ExtensionItem | null>("install_unpacked_extension");
  },

  async toggleExtension(id: string, enabled: boolean): Promise<boolean> {
    return await invoke<boolean>("toggle_extension", { id, enabled });
  },

  async setExtensionPinned(id: string, pinned: boolean): Promise<boolean> {
    return await invoke<boolean>("set_extension_pinned", { id, pinned });
  },

  async removeExtension(id: string): Promise<void> {
    await invoke("remove_extension", { id });
  },

  async openExtensionPopup(id: string, mode: "popup" | "options" = "popup"): Promise<void> {
    await invoke("open_extension_popup", { id, mode });
  },

  async isDefaultBrowser(): Promise<boolean> {
    try {
      return await invoke<boolean>("is_default_browser");
    } catch {
      return false;
    }
  },

  async setDefaultBrowser(): Promise<boolean> {
    try {
      return await invoke<boolean>("set_default_browser");
    } catch {
      return false;
    }
  },
};
