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
  CacheClearScope,
  CacheInfo,
  DeepSeekAskRequest,
  DeepSeekAskResult,
  DeepSeekTabInfo,
  DeepSeekViewRect,
  DnsTestResult,
  DownloadItem,
  ExtensionItem,
  HistoryItem,
  HistoryQueryResult,
  MemoryStats,
  PerformanceInfo,
  PerformancePreset,
  ResolvedSiteLogo,
  ShieldBlockEvent,
  ShieldStats,
  ShieldSyncResult,
  SitePermissionDecision,
  SitePermissionsMap,
  SitePermissionType,
  SplitBounds,
  TabBreakdown,
  VaultStats,
} from "../types";

export const ipc = {
  // Event listening
  listen<T>(event: string, handler: (event: { event: string; payload: T }) => void): Promise<UnlistenFn> {
    return listen<T>(event, handler);
  },
  // Window controls
  async minimizeWindow(): Promise<void> {
    await invoke("window_minimize");
  },

  async toggleMaximizeWindow(): Promise<void> {
    await invoke("window_toggle_maximize");
  },

  async closeWindow(): Promise<void> {
    await invoke("window_close");
  },

  // Telemetry
  async getTelemetry(): Promise<MemoryStats> {
    return invoke<MemoryStats>("get_telemetry");
  },

  // Config
  async getAppConfig(): Promise<AppConfig> {
    return invoke<AppConfig>("get_app_config");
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
  async spawnSingleView(
    url: string,
    bounds: SplitBounds,
    tabId?: string,
    zoom?: number,
    isForbidden?: boolean
  ): Promise<void> {
    try {
      await invoke("spawn_single_view", {
        req: {
          tab_id: tabId,
          url,
          bounds,
          zoom: zoom ?? null,
          ...(isForbidden !== undefined ? { is_forbidden: isForbidden } : {}),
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
    rightZoom?: number,
    isForbidden?: boolean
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
          ...(isForbidden !== undefined ? { is_forbidden: isForbidden } : {}),
        },
      });
    } catch (e) {
      console.error("spawn_split failed:", e);
      throw e;
    }
  },

  async setForbiddenMode(enabled: boolean): Promise<boolean> {
    try {
      return await invoke<boolean>("set_forbidden_mode", { enabled });
    } catch (e) {
      console.warn("set_forbidden_mode failed:", e);
      return false;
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

  async setActiveSplitPane(tabId: string, pane: "left" | "right"): Promise<void> {
    await invoke("set_active_split_pane", { tabId, pane }).catch(() => {});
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

  async reload(tabId: string, hard = false): Promise<void> {
    try {
      await invoke("webview_reload", { tabId, hard });
    } catch (e) {
      console.warn("webview_reload failed:", e);
    }
  },

  async stop(tabId: string): Promise<void> {
    try {
      await invoke("webview_stop", { tabId });
    } catch (e) {
      console.warn("webview_stop failed:", e);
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

  async findInPage(
    tabId: string,
    text: string,
    options?: { forward?: boolean; findNext?: boolean; matchCase?: boolean },
    pane?: "single" | "left" | "right"
  ): Promise<void> {
    try {
      await invoke("webview_find_in_page", {
        tabId,
        text,
        options,
        pane: pane && pane !== "single" ? pane : null,
      });
    } catch (e) {
      console.warn("webview_find_in_page failed:", e);
    }
  },

  async stopFindInPage(tabId: string, pane?: "single" | "left" | "right"): Promise<void> {
    try {
      await invoke("webview_stop_find_in_page", {
        tabId,
        pane: pane && pane !== "single" ? pane : null,
      });
    } catch (e) {
      console.warn("webview_stop_find_in_page failed:", e);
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

  async popoutTab(req: {
    tabId: string;
    url: string;
    title?: string;
    isForbidden?: boolean;
    screenX: number;
    screenY: number;
  }): Promise<void> {
    try {
      await invoke("popout_tab", { req });
    } catch (e) {
      console.warn("popout_tab failed:", e);
    }
  },

  async isCursorOutsideMainWindow(): Promise<boolean> {
    try {
      return await invoke<boolean>("is_cursor_outside_main_window");
    } catch {
      return false;
    }
  },

  async visualizerStart(barCount = 28): Promise<boolean> {
    try {
      return await invoke<boolean>("visualizer_start", { barCount });
    } catch {
      return false;
    }
  },

  async visualizerStop(): Promise<boolean> {
    try {
      return await invoke<boolean>("visualizer_stop");
    } catch {
      return false;
    }
  },

  async visualizerGetFrame(): Promise<{ bars: number[]; active: boolean; peak: number }> {
    try {
      return await invoke<{ bars: number[]; active: boolean; peak: number }>("visualizer_get_frame");
    } catch {
      return { bars: [], active: false, peak: 0 };
    }
  },

  // YoonShield (Powered by Brave adblock-rust)
  async getShieldStats(): Promise<ShieldStats> {
    return invoke<ShieldStats>("get_shield_stats");
  },

  async syncShieldDatabase(): Promise<ShieldSyncResult> {
    try {
      return await invoke<ShieldSyncResult>("sync_shield_database");
    } catch (e) {
      return {
        ok: false,
        updated: false,
        last_updated: null,
        fetched_count: 0,
        total_count: 0,
        error: e instanceof Error ? e.message : String(e),
      };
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

  async getTabShieldBreakdown(tabId: string): Promise<TabBreakdown> {
    try {
      return await invoke<TabBreakdown>("get_tab_shield_breakdown", { tabId });
    } catch {
      return { total: 0, trackers: 0, ads: 0, miners: 0 };
    }
  },

  async onShieldBlocked(callback: (event: ShieldBlockEvent) => void): Promise<UnlistenFn> {
    return listen<ShieldBlockEvent>("shield-blocked-event", (e) => callback(e.payload));
  },

  // Cache management
  async getCacheInfo(): Promise<CacheInfo> {
    return invoke<CacheInfo>("get_cache_info");
  },

  async clearBrowserCache(scope: CacheClearScope = "all"): Promise<CacheInfo> {
    return invoke<CacheInfo>("clear_browser_cache", { scope });
  },

  // User Data & Cookies
  async getVaultStats(): Promise<VaultStats> {
    return invoke<VaultStats>("get_vault_stats");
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

  async removeDownload(id: string): Promise<void> {
    try {
      await invoke("remove_download", { id });
    } catch (e) {
      console.warn("remove_download failed:", e);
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
    candidateIconUrl?: string,
    parentId?: string | null
  ): Promise<BookmarkItem> {
    return await invoke<BookmarkItem>("add_bookmark", {
      title: title || null,
      url,
      candidateIconUrl: candidateIconUrl || null,
      parentId: parentId ?? null,
    });
  },

  async addBookmarkFolder(title: string, parentId?: string | null): Promise<BookmarkItem> {
    return await invoke<BookmarkItem>("add_bookmark_folder", {
      title,
      parentId: parentId ?? null,
    });
  },

  async updateBookmark(
    id: string,
    url: string,
    title?: string,
    refreshIcon?: boolean,
    parentId?: string | null
  ): Promise<BookmarkItem> {
    return await invoke<BookmarkItem>("update_bookmark", {
      id,
      title: title || null,
      url,
      refreshIcon: refreshIcon ?? false,
      parentId,
    });
  },

  async deleteBookmark(id: string): Promise<void> {
    await invoke("delete_bookmark", { id });
  },

  async reorderBookmark(
    draggedId: string,
    targetId: string,
    position: "before" | "after"
  ): Promise<BookmarkItem[]> {
    return await invoke<BookmarkItem[]>("reorder_bookmark", {
      draggedId,
      targetId,
      position,
    });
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

  // Performance
  async getPerformanceInfo(): Promise<PerformanceInfo> {
    return invoke<PerformanceInfo>("get_performance_info");
  },

  async setPerformancePreset(preset: PerformancePreset): Promise<PerformanceInfo> {
    try {
      return await invoke<PerformanceInfo>("set_performance_preset", { preset });
    } catch (e) {
      console.warn("set_performance_preset failed:", e);
      throw e;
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

  async updateOmnibarPopup(payload: {
    open: boolean;
    items?: unknown[];
    activeIndex?: number;
    query?: string;
    rect?: { x: number; y: number; width: number };
  }): Promise<void> {
    await invoke("update_omnibar_popup", { payload });
  },

  // Site Permissions
  async getSitePermissions(): Promise<SitePermissionsMap> {
    return await invoke<SitePermissionsMap>("get_site_permissions");
  },

  async setSitePermission(
    origin: string,
    permission: SitePermissionType,
    decision: SitePermissionDecision
  ): Promise<SitePermissionsMap> {
    return await invoke<SitePermissionsMap>("set_site_permission", {
      origin,
      permission,
      decision,
    });
  },

  async clearSitePermissions(origin?: string): Promise<SitePermissionsMap> {
    return await invoke<SitePermissionsMap>("clear_site_permissions", {
      origin: origin ?? null,
    });
  },

  async openSitePermissionsPopover(
    origin: string,
    rect?: { x: number; y: number; width: number }
  ): Promise<boolean> {
    return await invoke<boolean>("open_site_permissions_popover", { origin, rect });
  },

  async closeSitePermissionsPopover(): Promise<void> {
    await invoke("close_site_permissions_popover");
  },

  // Find in Page Overlay
  async openFindOverlay(
    rect?: { x: number; y: number; width: number },
    accent?: string
  ): Promise<boolean> {
    return await invoke<boolean>("open_find_overlay", { rect, accent });
  },

  async toggleFindOverlay(
    rect?: { x: number; y: number; width: number },
    accent?: string
  ): Promise<boolean> {
    return await invoke<boolean>("toggle_find_overlay", { rect, accent });
  },

  async closeFindOverlay(): Promise<void> {
    await invoke("close_find_overlay");
  },

  // Secure DNS (DoH)
  async testDnsServer(template: string): Promise<DnsTestResult> {
    try {
      return await invoke<DnsTestResult>("test_dns_server", { template });
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  },

  // DeepSeek web-account integration (embedded chat.deepseek.com panel)
  async listDeepSeekTabs(): Promise<DeepSeekTabInfo[]> {
    try {
      return await invoke<DeepSeekTabInfo[]>("deepseek_list_tabs");
    } catch {
      return [];
    }
  },

  async showDeepSeekView(rect: DeepSeekViewRect): Promise<boolean> {
    try {
      return await invoke<boolean>("deepseek_show_view", { rect });
    } catch {
      return false;
    }
  },

  async setDeepSeekViewBounds(rect: DeepSeekViewRect): Promise<void> {
    try {
      await invoke("deepseek_set_view_bounds", { rect });
    } catch {}
  },

  async hideDeepSeekView(): Promise<void> {
    try {
      await invoke("deepseek_hide_view");
    } catch {}
  },

  async reloadDeepSeekView(): Promise<boolean> {
    try {
      return await invoke<boolean>("deepseek_reload_view");
    } catch {
      return false;
    }
  },

  async deepseekAsk(request: DeepSeekAskRequest): Promise<DeepSeekAskResult> {
    try {
      return await invoke<DeepSeekAskResult>("deepseek_ask", { request });
    } catch (e) {
      return {
        ok: false,
        error: e instanceof Error ? e.message : String(e),
      };
    }
  },
};
