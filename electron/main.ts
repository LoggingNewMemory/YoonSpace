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

import { app, BaseWindow, ipcMain, Menu, protocol, session, webContents, WebContentsView } from "electron";
import * as fs from "fs";
import * as path from "path";
import type {
  AppConfig,
  CacheClearScope,
  DeepSeekAskRequest,
  DeepSeekViewRect,
  PerformancePreset,
  SitePermissionDecision,
  SitePermissionType,
  SplitBounds,
} from "../src/types";
import {
  closeSitePermissionsPopover,
  attachPermissionHandlersToSession,
  clearEphemeralPermissions,
  getAllSitePermissions,
  initPermissionHandlers,
  openSitePermissionsPopover,
  resetSitePermissions,
  updateSitePermission,
  getPermissionDecisionsForWebContents,
} from "./permissions";
import {
  applyDnsSettings,
  testDohServer,
} from "./dns";
import {
  attachDownloadHandlerToSession,
  cancelDownload,
  clearDownloads,
  clearEphemeralDownloads,
  getDownloads,
  initDownloadHandler,
  openDownloadDir,
  openDownloadFile,
  removeDownload,
  selectDownloadDir,
} from "./downloads";
import {
  closeExtensionPopup,
  initExtensions,
  installUnpackedExtension,
  installWebStoreExtension,
  listExtensions,
  openExtensionPopup,
  removeExtension,
  setExtensionPinned,
  toggleExtension,
} from "./extensions";
import {
  closeFindOverlay,
  openFindOverlay,
  repositionFindOverlay,
  toggleFindOverlay,
  type FindOverlayAnchorRect,
} from "./findOverlay";
import {
  hideOmnibarPopup,
  updateOmnibarPopup,
  type OmnibarPopupPayload,
} from "./omnibarOverlay";
import {
  attachShieldToSession,
  getCosmeticResources,
  getHiddenClassIdSelectors,
  getShieldStats,
  getTabIdForWebContents,
  getTabShieldBreakdown,
  initShieldEngine,
  isAggressiveSandboxEnabled,
  isShieldEnabled,
  recordShieldBlock,
  syncShieldDatabase,
  toggleShield,
  toggleShieldHttps,
  toggleShieldSandbox,
  toggleShieldTrackers,
} from "./shield";
import {
  clearMainWindow,
  emitToUI,
  getChromeVersionFull,
  getChromeVersionMajor,
  getMainWindow,
  getResourcePath,
  getUIView,
  isGoogleAuthUrl,
  setCleanChromeUa,
  setMainWindow,
} from "./state";
import {
  addBookmark,
  addBookmarkFolder,
  clearBrowserCache,
  clearHistory,
  deleteBookmark,
  deleteHistoryItem,
  deleteHistoryItems,
  flushHistory,
  getCacheInfo,
  getCachedFavicon,
  getSearchSuggestions,
  listBookmarks,
  listHistory,
  listWallpaperImages,
  loadConfig,
  readWallpaperBytes,
  recordHistory,
  resolveSiteLogo,
  saveConfig,
  selectWallpaperDir,
  stopWallpaperDirWatcher,
  watchWallpaperDir,
  setSavedMediaVolume,
  updateBookmark,
  reorderBookmark,
  updateHistoryTitle,
} from "./storage";
import {
  getPerformanceInfo,
  getTelemetry,
  isDefaultBrowser,
  setAsDefaultBrowser,
  setPerformancePreset,
  startPowerProfileWatcher,
  stopPowerProfileWatcher,
} from "./system";
import {
  clearPersistentCookies,
  getVaultStats,
} from "./vault";
import { getNativeAddon } from "./nativeAddon";
import {
  askDeepSeekWithTabs,
  hideDeepSeekView,
  listDeepSeekTabs,
  reloadDeepSeekView,
  setDeepSeekViewBounds,
  showDeepSeekView,
} from "./deepseek";
import {
  closeForbiddenPopoutWindows,
  handlePopoutOmnibarAction,
  isCursorOutsideMainWindow,
  openPopoutWindow,
  setPopoutMainForbiddenMode,
  setPopoutRespawnMainHandler,
  syncPopoutTheme,
  syncPopoutDockAvailability,
  type PopoutTabOptions,
} from "./popoutWindow";
import {
  closeForbiddenTabs,
  closeTab,
  FORBIDDEN_PARTITION,
  getActiveWebContents,
  handleMediaState,
  handleSplitDragScreenX,
  hideWebviews,
  killAllTabs,
  mergeTabsToSplit,
  minimizeSplitPane,
  navigateSplit,
  navigateTab,
  resetActiveSplitRatio,
  setActiveSplitPane,
  setDragMode,
  setMainWindowFullscreen,
  setSplitRatio,
  showTabView,
  spawnSingleView,
  spawnSplit,
  syncFullscreenWebviewBounds,
  updateSplitLayout,
  webviewGoBack,
  webviewGoForward,
  webviewMediaCommand,
  webviewReload,
  webviewStop,
  webviewZoomIn,
  webviewZoomOut,
  webviewZoomReset,
  webviewFindInPage,
  webviewStopFindInPage,
} from "./webviewManager";

// Linux Chromium flags for Wayland/X11 & hardware GPU acceleration
app.commandLine.appendSwitch("ozone-platform-hint", "auto");
app.commandLine.appendSwitch("enable-gpu-rasterization");
app.commandLine.appendSwitch("enable-zero-copy");
app.commandLine.appendSwitch("disable-blink-features", "AutomationControlled");
app.commandLine.appendSwitch("disable-features", "WaylandWpColorManager,WaylandColorManagement");

// Strip Electron/yoonspace tokens as early as possible before any session or worker starts
if (app.userAgentFallback) {
  app.userAgentFallback = app.userAgentFallback
    .replace(/\s*yoonspace\/[^\s]+/gi, "")
    .replace(/\s*Electron\/[^\s]+/gi, "");
}

function extractExternalUrl(argv: string[]): string | null {
  return argv.find((a) => /^(https?:\/\/|file:\/\/)/i.test(a)) ?? null;
}

let pendingStartupUrl: string | null = extractExternalUrl(process.argv);

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.exit(0);
} else {
  app.on("second-instance", (_event, argv) => {
    const win = getMainWindow();
    if (win) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    }
    const targetUrl = extractExternalUrl(argv);
    if (targetUrl) {
      emitToUI("webview-new-tab-requested", { url: targetUrl, background: false });
    }
  });
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: "wallpaper",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
]);

function handleCmd(
  name: string,
  fn: (args: Record<string, unknown>) => unknown | Promise<unknown>
): void {
  ipcMain.handle(`yoonspace:cmd:${name}`, async (_event, args: Record<string, unknown>) => {
    return fn(args ?? {});
  });
}

function applyUiScale(scalePct?: number): void {
  const uiView = getUIView();
  if (!uiView || uiView.webContents.isDestroyed()) return;
  const clamped = Math.max(50, Math.min(200, Number(scalePct) || 100));
  uiView.webContents.setZoomFactor(clamped / 100);
}

let forbiddenModeActive = false;
let forbiddenSessionInitialized = false;
let cachedCleanUa = "";
let cachedChromeMajor = getChromeVersionMajor();
let cachedChromeFull = getChromeVersionFull();

function sanitizeSecChUaHeader(raw: string, targetVersion: string): string {
  // Preserve Chromium's real GREASE brand/version so HTTP headers match JS navigator.userAgentData 1:1
  return raw.replace(
    /"[^"]*(?:electron|yoonspace)[^"]*"\s*;\s*v="[^"]*"/gi,
    `"Google Chrome";v="${targetVersion}"`
  );
}

function configureSessionHeaders(
  ses: Electron.Session,
  cleanUa: string,
  chromeMajor: string,
  chromeFull: string,
  isForbidden = false
): void {
  ses.setUserAgent(cleanUa);
  ses.webRequest.onBeforeSendHeaders({ urls: ["*://*/*"] }, (details, callback) => {
    const headers = { ...details.requestHeaders };

    let tabUrl = "";
    if (typeof details.webContentsId === "number") {
      try {
        const wc = webContents.fromId(details.webContentsId);
        if (wc && !wc.isDestroyed()) {
          tabUrl = wc.getURL();
        }
      } catch {}
    }

    const isGoogleAuth =
      isGoogleAuthUrl(details.url) ||
      Boolean(details.referrer && isGoogleAuthUrl(details.referrer)) ||
      Boolean(tabUrl && isGoogleAuthUrl(tabUrl));

    if (isForbidden) {
      delete headers["X-Client-Data"];
      // Keep Referer intact on Google Auth flows so cross-domain OAuth redirects don't fail CSRF checks
      if (!isGoogleAuth) {
        const refHeaderKey = Object.keys(headers).find((k) => k.toLowerCase() === "referer");
        if (refHeaderKey && headers[refHeaderKey]) {
          try {
            const refUrl = new URL(headers[refHeaderKey]);
            const reqUrl = new URL(details.url);
            if (refUrl.origin !== reqUrl.origin) {
              headers[refHeaderKey] = `${refUrl.origin}/`;
            }
          } catch {
            delete headers[refHeaderKey];
          }
        }
      }
    }

    const uaKey = Object.keys(headers).find((k) => k.toLowerCase() === "user-agent") ?? "User-Agent";


    if (headers[uaKey]) {
      headers[uaKey] = headers[uaKey]
        .replace(/\s*yoonspace\/[^\s]+/gi, "")
        .replace(/\s*Electron\/[^\s]+/gi, "");
    }
    const chUaKey = Object.keys(headers).find((k) => k.toLowerCase() === "sec-ch-ua");
    if (chUaKey && headers[chUaKey]) {
      headers[chUaKey] = sanitizeSecChUaHeader(headers[chUaKey], chromeMajor);
    }
    const chFullKey = Object.keys(headers).find(
      (k) => k.toLowerCase() === "sec-ch-ua-full-version-list"
    );
    if (chFullKey && headers[chFullKey]) {
      headers[chFullKey] = sanitizeSecChUaHeader(headers[chFullKey], chromeFull);
    }
    callback({ requestHeaders: headers });
  });
}

function getForbiddenSession(): Electron.Session {
  const ses = session.fromPartition(FORBIDDEN_PARTITION);
  if (!forbiddenSessionInitialized) {
    forbiddenSessionInitialized = true;
    ses.setSpellCheckerEnabled(false);
    if (cachedCleanUa) {
      configureSessionHeaders(ses, cachedCleanUa, cachedChromeMajor, cachedChromeFull, true);
    }
    attachShieldToSession(ses);
    attachDownloadHandlerToSession(ses, true);
    attachPermissionHandlersToSession(ses, true);
  }
  return ses;
}

async function wipeForbiddenSession(): Promise<void> {
  if (!forbiddenSessionInitialized) return;
  const ses = session.fromPartition(FORBIDDEN_PARTITION);
  try {
    await Promise.all([
      ses.clearStorageData(),
      ses.clearCache(),
      ses.clearAuthCache(),
      ses.clearCodeCaches({}),
    ]);
  } catch {
    // ignore cleanup errors
  }
}

function registerIpcHandlers(): void {
  // Site permission state for the page-world Permissions API shim in tabPreload.ts.
  ipcMain.on("yoonspace:permission:site-decisions", (event, rawUrl?: unknown) => {
    try {
      const url = typeof rawUrl === "string" && rawUrl ? rawUrl : event.sender.getURL();
      event.returnValue = getPermissionDecisionsForWebContents(event.sender, url);
    } catch {
      event.returnValue = {};
    }
  });

  // Synchronous & async shield hooks for tabPreload.ts
  ipcMain.on("yoonspace:shield:cosmetics", (event, pageUrl: string) => {
    const enabled = isShieldEnabled();
    const aggressiveSandbox = isAggressiveSandboxEnabled();
    const cosmetics = enabled
      ? getCosmeticResources(pageUrl)
      : {
          hideSelectors: [],
          forceHideSelectors: [],
          proceduralActions: [],
          exceptions: [],
          injectedScript: "",
          generichide: false,
        };
    event.returnValue = {
      enabled,
      aggressiveSandbox,
      hideSelectors: cosmetics.hideSelectors,
      forceHideSelectors: cosmetics.forceHideSelectors,
      proceduralActions: cosmetics.proceduralActions,
      exceptions: cosmetics.exceptions,
      injectedScript: cosmetics.injectedScript,
      generichide: cosmetics.generichide,
    };
  });
  ipcMain.handle(
    "yoonspace:shield:hidden-class-id-selectors",
    (_event, classes: string[], ids: string[], exceptions: string[]) => {
      return getHiddenClassIdSelectors(
        Array.isArray(classes) ? classes : [],
        Array.isArray(ids) ? ids : [],
        Array.isArray(exceptions) ? exceptions : []
      );
    }
  );
  ipcMain.on("yoonspace:shield:report-block", (event, data: { url?: string; category?: string }) => {
    const tabId = getTabIdForWebContents(event.sender.id) || "active";
    if (data?.url) {
      recordShieldBlock(tabId, data.url, data.category);
    }
  });

  ipcMain.on("yoonspace:split:drag-screen-x", (_event, screenX: number) => {
    if (typeof screenX === "number" && Number.isFinite(screenX)) {
      handleSplitDragScreenX(screenX);
    }
  });
  ipcMain.on("yoonspace:split:reset-ratio", () => {
    resetActiveSplitRatio();
  });
  ipcMain.on("yoonspace:media:state", (event, state: unknown) => {
    handleMediaState(event.sender.id, state);
  });
  ipcMain.on("yoonspace:omnibar-action", (event, payload) => {
    if (
      handlePopoutOmnibarAction(
        event.sender.id,
        payload as { type: "select" | "remove" | "hover"; index: number }
      )
    ) {
      return;
    }
    if (payload && (payload as { type?: string }).type === "remove") {
      getUIView()?.webContents.focus();
    }
    emitToUI("omnibar-popup-action", payload);
  });
  handleCmd("update_omnibar_popup", ({ payload }) =>
    updateOmnibarPopup(payload as OmnibarPopupPayload)
  );

  // Find in Page Overlay
  ipcMain.on(
    "yoonspace:find-overlay-action",
    (
      _event,
      payload: { type?: "find" | "close"; text?: string; forward?: boolean; findNext?: boolean }
    ) => {
      if (!payload) return;
      const wc = getActiveWebContents();
      if (payload.type === "close") {
        closeFindOverlay();
        if (wc && !wc.isDestroyed()) {
          wc.stopFindInPage("clearSelection");
          wc.focus();
        }
        return;
      }
      if (payload.type === "find") {
        if (!wc || wc.isDestroyed()) return;
        const text = typeof payload.text === "string" ? payload.text : "";
        if (!text) {
          wc.stopFindInPage("clearSelection");
          return;
        }
        wc.findInPage(text, {
          forward: payload.forward ?? true,
          findNext: payload.findNext ?? false,
          matchCase: false,
        });
      }
    }
  );
  handleCmd("open_find_overlay", ({ rect, accent }) => {
    openFindOverlay(
      rect as FindOverlayAnchorRect | undefined,
      typeof accent === "string" ? accent : undefined
    );
    return true;
  });
  handleCmd("toggle_find_overlay", ({ rect, accent }) => {
    const opened = toggleFindOverlay(
      rect as FindOverlayAnchorRect | undefined,
      typeof accent === "string" ? accent : undefined
    );
    if (!opened) {
      const wc = getActiveWebContents();
      if (wc && !wc.isDestroyed()) {
        wc.stopFindInPage("clearSelection");
      }
    }
    return opened;
  });
  handleCmd("close_find_overlay", () => {
    closeFindOverlay();
    const wc = getActiveWebContents();
    if (wc && !wc.isDestroyed()) {
      wc.stopFindInPage("clearSelection");
    }
    return true;
  });

  // Window controls
  handleCmd("window_minimize", () => {
    getMainWindow()?.minimize();
  });
  handleCmd("window_toggle_maximize", () => {
    const win = getMainWindow();
    if (!win) return;
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
  });
  handleCmd("window_close", () => {
    getMainWindow()?.close();
  });

  // Telemetry & Performance
  handleCmd("get_telemetry", () => getTelemetry());
  handleCmd("get_performance_info", () => getPerformanceInfo());
  handleCmd("set_performance_preset", ({ preset }) =>
    setPerformancePreset(preset as PerformancePreset)
  );

  // Config & Search
  handleCmd("get_app_config", () => loadConfig());
  handleCmd("update_app_config", ({ config }) => {
    const prevDns = JSON.stringify(loadConfig().dns_settings ?? null);
    const cfg = config as AppConfig;
    saveConfig(cfg);
    syncPopoutTheme();
    watchWallpaperDir(cfg.wallpaper_settings?.folder_path ?? "");
    applyUiScale(cfg.ui_scale);
    if (JSON.stringify(cfg.dns_settings ?? null) !== prevDns) {
      applyDnsSettings(cfg.dns_settings);
    }
  });
  handleCmd("test_dns_server", ({ template }) => testDohServer(String(template ?? "")));
  handleCmd("set_media_volume", ({ volume, persist }) => {
    const vol = Number(volume ?? 100);
    setSavedMediaVolume(vol, persist !== false);
    webviewMediaCommand(null, "volume", vol);
  });
  handleCmd("get_search_suggestions", ({ query, engineId }) =>
    getSearchSuggestions(String(query ?? ""), String(engineId ?? "google"))
  );

  // Webviews
  handleCmd("spawn_single_view", ({ req }) => {
    const r = req as {
      tab_id?: string;
      url: string;
      bounds: SplitBounds;
      zoom?: number | null;
      is_forbidden?: boolean;
    };
    const useForbiddenPartition =
      Boolean(r.is_forbidden ?? forbiddenModeActive) && (loadConfig().empty_domain ?? true);
    spawnSingleView(r.url, r.bounds, r.tab_id, r.zoom, useForbiddenPartition);
  });
  handleCmd("spawn_split", ({ req }) => {
    const r = req as {
      tab_id?: string;
      left_url: string;
      right_url: string;
      bounds: SplitBounds;
      left_zoom?: number | null;
      right_zoom?: number | null;
      is_forbidden?: boolean;
    };
    const useForbiddenPartition =
      Boolean(r.is_forbidden ?? forbiddenModeActive) && (loadConfig().empty_domain ?? true);
    spawnSplit(
      r.left_url,
      r.right_url,
      r.bounds,
      r.tab_id,
      r.left_zoom,
      r.right_zoom,
      useForbiddenPartition
    );
  });
  handleCmd("set_forbidden_mode", async ({ enabled }) => {
    const next = Boolean(enabled);
    forbiddenModeActive = next;
    setPopoutMainForbiddenMode(next);
    // Preserve normal tabs/views; only Forbidden tabs are ephemeral and get closed.
    closeForbiddenTabs();
    closeForbiddenPopoutWindows();
    if (next) {
      if (loadConfig().empty_domain ?? true) {
        getForbiddenSession();
        await wipeForbiddenSession();
      }
    } else {
      clearEphemeralDownloads();
      clearEphemeralPermissions();
      await wipeForbiddenSession();
    }
    return forbiddenModeActive;
  });
  handleCmd("update_split_layout", ({ bounds }) => updateSplitLayout(bounds as SplitBounds));
  handleCmd("set_split_ratio", ({ tabId, ratio }) =>
    setSplitRatio(tabId as string | undefined, Number(ratio))
  );
  handleCmd("navigate_split", ({ pane, url }) =>
    navigateSplit(pane as "left" | "right", String(url))
  );
  handleCmd("set_active_split_pane", ({ tabId, pane }) =>
    setActiveSplitPane(String(tabId), pane === "right" ? "right" : "left")
  );
  handleCmd("navigate_tab", ({ tabId, url }) => navigateTab(String(tabId), String(url)));
  handleCmd("webview_go_back", ({ tabId }) => webviewGoBack(String(tabId)));
  handleCmd("webview_go_forward", ({ tabId }) => webviewGoForward(String(tabId)));
  handleCmd("webview_reload", ({ tabId, hard }) =>
    webviewReload(String(tabId), Boolean(hard))
  );
  handleCmd("webview_stop", ({ tabId }) => webviewStop(String(tabId)));
  handleCmd("hide_webviews", () => hideWebviews());
  handleCmd("set_drag_mode", ({ active }) => setDragMode(Boolean(active)));
  handleCmd("show_tab_view", ({ tabId, bounds }) =>
    showTabView(String(tabId), bounds as SplitBounds)
  );
  handleCmd("minimize_split_pane", ({ tabId, paneToMinimize, minimizedTabId, bounds }) =>
    minimizeSplitPane(
      String(tabId),
      paneToMinimize as "left" | "right",
      String(minimizedTabId),
      bounds as SplitBounds
    )
  );
  handleCmd("merge_tabs_to_split", ({ activeTabId, otherTabId, otherPane, bounds }) =>
    mergeTabsToSplit(
      String(activeTabId),
      String(otherTabId),
      otherPane as "left" | "right",
      bounds as SplitBounds
    )
  );
  handleCmd("close_tab", ({ tabId }) => closeTab(String(tabId)));
  handleCmd("popout_tab", ({ req }) => {
    openPopoutWindow(req as PopoutTabOptions);
  });
  handleCmd("is_cursor_outside_main_window", () => isCursorOutsideMainWindow());
  handleCmd("get_cache_info", () => getCacheInfo());
  handleCmd("clear_browser_cache", ({ scope }) =>
    clearBrowserCache((scope as CacheClearScope) || "all")
  );
  handleCmd("webview_media_command", ({ tabId, command, value }) =>
    webviewMediaCommand(
      (tabId as string | null) ?? null,
      String(command),
      typeof value === "number" ? value : null
    )
  );
  handleCmd("visualizer_start", ({ barCount }) => {
    const addon = getNativeAddon();
    if (!addon?.visualizerStart) return false;
    const bars = typeof barCount === "number" ? Math.round(barCount) : 28;
    return addon.visualizerStart(bars);
  });
  handleCmd("visualizer_stop", () => {
    const addon = getNativeAddon();
    if (!addon?.visualizerStop) return false;
    return addon.visualizerStop();
  });
  handleCmd("visualizer_get_frame", () => {
    const addon = getNativeAddon();
    if (!addon?.visualizerGetFrame) {
      return { bars: [], active: false, peak: 0 };
    }
    return addon.visualizerGetFrame();
  });
  handleCmd("webview_zoom_in", ({ tabId, pane }) =>
    webviewZoomIn(String(tabId), (pane as string | null) ?? null)
  );
  handleCmd("webview_zoom_out", ({ tabId, pane }) =>
    webviewZoomOut(String(tabId), (pane as string | null) ?? null)
  );
  handleCmd("webview_zoom_reset", ({ tabId, pane }) =>
    webviewZoomReset(String(tabId), (pane as string | null) ?? null)
  );
  handleCmd("webview_find_in_page", ({ tabId, text, options, pane }) =>
    webviewFindInPage(
      String(tabId),
      String(text ?? ""),
      (options as { forward?: boolean; findNext?: boolean; matchCase?: boolean } | undefined) ?? undefined,
      (pane as string | null) ?? null
    )
  );
  handleCmd("webview_stop_find_in_page", ({ tabId, pane }) =>
    webviewStopFindInPage(String(tabId), (pane as string | null) ?? null)
  );

  // Vault & User Data
  handleCmd("get_vault_stats", () => getVaultStats());
  handleCmd("clear_persistent_cookies", () => clearPersistentCookies());

  // Bookmarks & Favicons
  handleCmd("list_bookmarks", () => listBookmarks());
  handleCmd("add_bookmark", ({ title, url, candidateIconUrl, parentId }) =>
    addBookmark(
      String(url),
      title as string | null | undefined,
      candidateIconUrl as string | null | undefined,
      parentId as string | null | undefined
    )
  );
  handleCmd("add_bookmark_folder", ({ title, parentId }) =>
    addBookmarkFolder(String(title ?? "New Folder"), parentId as string | null | undefined)
  );
  handleCmd("update_bookmark", ({ id, title, url, refreshIcon, parentId }) =>
    updateBookmark(
      String(id),
      String(url),
      title as string | null | undefined,
      Boolean(refreshIcon),
      parentId as string | null | undefined
    )
  );
  handleCmd("delete_bookmark", ({ id }) => deleteBookmark(String(id)));
  handleCmd("reorder_bookmark", ({ draggedId, targetId, position }) =>
    reorderBookmark(String(draggedId), String(targetId), position === "after" ? "after" : "before")
  );
  handleCmd("get_cached_favicon", ({ url }) => getCachedFavicon(String(url)));
  handleCmd("resolve_site_logo", ({ url, candidateIconUrl, title, forceRefresh }) =>
    resolveSiteLogo(
      String(url),
      candidateIconUrl as string | undefined,
      title as string | undefined,
      Boolean(forceRefresh)
    )
  );

  // History (blocked in Forbidden Mode — nothing is ever saved)
  handleCmd("record_history", ({ url, title, candidateIcon }) => {
    if (forbiddenModeActive) return null;
    return recordHistory(
      String(url),
      title as string | undefined,
      candidateIcon as string | undefined
    );
  });
  handleCmd("update_history_title", ({ url, title }) => {
    if (forbiddenModeActive) return false;
    return updateHistoryTitle(String(url), String(title));
  });
  handleCmd("list_history", ({ search, limit, offset }) =>
    listHistory(
      search as string | undefined,
      typeof limit === "number" ? limit : 100,
      typeof offset === "number" ? offset : 0
    )
  );
  handleCmd("delete_history_item", ({ id }) => deleteHistoryItem(String(id)));
  handleCmd("delete_history_items", ({ ids }) => deleteHistoryItems((ids as string[]) || []));
  handleCmd("clear_history", ({ timeRange }) => clearHistory(timeRange as string | undefined));

  // Shield
  handleCmd("get_shield_stats", () => getShieldStats());
  handleCmd("toggle_shield", ({ enabled }) => toggleShield(Boolean(enabled)));
  handleCmd("toggle_shield_trackers", ({ enabled }) => toggleShieldTrackers(Boolean(enabled)));
  handleCmd("toggle_shield_https", ({ enabled }) => toggleShieldHttps(Boolean(enabled)));
  handleCmd("toggle_shield_sandbox", ({ enabled }) => toggleShieldSandbox(Boolean(enabled)));
  handleCmd("get_tab_shield_breakdown", ({ tabId }) => getTabShieldBreakdown(String(tabId)));
  handleCmd("sync_shield_database", () => syncShieldDatabase());

  // DeepSeek web-account integration (embedded chat.deepseek.com panel)
  handleCmd("deepseek_list_tabs", () => listDeepSeekTabs());
  handleCmd("deepseek_show_view", ({ rect }) =>
    showDeepSeekView(rect as DeepSeekViewRect)
  );
  handleCmd("deepseek_set_view_bounds", ({ rect }) =>
    setDeepSeekViewBounds(rect as DeepSeekViewRect)
  );
  handleCmd("deepseek_hide_view", () => hideDeepSeekView());
  handleCmd("deepseek_reload_view", () => reloadDeepSeekView());
  handleCmd("deepseek_ask", ({ request }) =>
    askDeepSeekWithTabs(request as DeepSeekAskRequest)
  );

  // Downloads
  handleCmd("get_downloads", () => getDownloads());
  handleCmd("clear_downloads", () => clearDownloads());
  handleCmd("remove_download", ({ id }) => removeDownload(String(id)));
  handleCmd("open_download_file", ({ id }) => openDownloadFile(String(id)));
  handleCmd("open_download_dir", ({ path: p }) => openDownloadDir(p as string | null | undefined));
  handleCmd("select_download_dir", () => selectDownloadDir());
  handleCmd("cancel_download", ({ id }) => cancelDownload(String(id)));

  // Wallpapers
  handleCmd("select_wallpaper_dir", () => selectWallpaperDir());
  handleCmd("list_wallpaper_images", ({ folderPath }) => {
    const folder = String(folderPath ?? "");
    watchWallpaperDir(folder);
    return listWallpaperImages(folder);
  });

  // Chrome Extensions
  handleCmd("list_extensions", () => listExtensions());
  handleCmd("install_webstore_extension", ({ urlOrId }) =>
    installWebStoreExtension(String(urlOrId ?? ""))
  );
  handleCmd("install_unpacked_extension", () => installUnpackedExtension());
  handleCmd("toggle_extension", ({ id, enabled }) =>
    toggleExtension(String(id), Boolean(enabled))
  );
  handleCmd("set_extension_pinned", ({ id, pinned }) =>
    setExtensionPinned(String(id), Boolean(pinned))
  );
  handleCmd("remove_extension", ({ id }) => removeExtension(String(id)));
  handleCmd("open_extension_popup", ({ id, mode }) =>
    openExtensionPopup(String(id), (mode as "popup" | "options") || "popup")
  );

  // Default Browser
  handleCmd("is_default_browser", () => isDefaultBrowser());
  handleCmd("set_default_browser", () => setAsDefaultBrowser());

  // Site Permissions
  handleCmd("get_site_permissions", () => getAllSitePermissions());
  handleCmd("set_site_permission", ({ origin, permission, decision }) =>
    updateSitePermission(
      String(origin ?? ""),
      permission as SitePermissionType,
      decision as SitePermissionDecision
    )
  );
  handleCmd("clear_site_permissions", ({ origin }) =>
    resetSitePermissions(origin ? String(origin) : undefined)
  );
  handleCmd("open_site_permissions_popover", ({ origin, rect }) =>
    openSitePermissionsPopover(
      String(origin ?? ""),
      rect as { x: number; y: number; width: number } | undefined
    )
  );
  handleCmd("close_site_permissions_popover", () => {
    closeSitePermissionsPopover();
    return true;
  });
}

function createMainWindow(): void {
  const iconPath = getResourcePath("icons", "icon.png");
  const win = new BaseWindow({
    title: "YoonSpace",
    width: 1280,
    height: 840,
    minWidth: 900,
    minHeight: 600,
    frame: false,
    backgroundColor: "#0b0d12",
    show: false,
    ...(fs.existsSync(iconPath) ? { icon: iconPath } : {}),
  });

  const uiView = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  uiView.setBackgroundColor("#0b0d12");
  win.contentView.addChildView(uiView);

  const syncUiBounds = () => {
    const b = win.getContentBounds();
    uiView.setBounds({ x: 0, y: 0, width: b.width, height: b.height });
  };
  syncUiBounds();
  win.on("resize", () => {
    syncUiBounds();
    syncFullscreenWebviewBounds();
    hideOmnibarPopup();
    closeSitePermissionsPopover();
    repositionFindOverlay();
  });
  win.on("blur", hideOmnibarPopup);
  win.on("maximize", syncUiBounds);
  win.on("unmaximize", syncUiBounds);
  win.on("enter-full-screen", () => {
    syncUiBounds();
    hideOmnibarPopup();
    closeSitePermissionsPopover();
    closeFindOverlay();
    setMainWindowFullscreen(true);
  });
  win.on("leave-full-screen", () => {
    syncUiBounds();
    setMainWindowFullscreen(false);
  });

  setMainWindow(win, uiView);
  syncPopoutDockAvailability();

  win.on("closed", () => {
    clearMainWindow(win);
    hideOmnibarPopup();
    closeSitePermissionsPopover();
    closeFindOverlay();
    hideDeepSeekView();
    closeExtensionPopup();
    killAllTabs();
    setMainWindowFullscreen(false);
    try {
      if (!uiView.webContents.isDestroyed()) {
        uiView.webContents.close({ waitForBeforeUnload: false });
      }
    } catch {}
    syncPopoutDockAvailability();
  });

  // F11 toggles window fullscreen; F12 / Ctrl+Shift+I toggles DevTools
  uiView.webContents.on("before-input-event", (ev, input) => {
    if (input.type !== "keyDown" || input.meta) return;
    if (!input.control && !input.alt && !input.shift && input.key === "F11") {
      ev.preventDefault();
      if (!win.isDestroyed()) win.setFullScreen(!win.isFullScreen());
    } else if (
      (!input.control && !input.alt && !input.shift && input.key === "F12") ||
      (input.control && input.shift && !input.alt && input.key.toLowerCase() === "i")
    ) {
      ev.preventDefault();
      const target = getActiveWebContents() || uiView.webContents;
      if (target.isDevToolsOpened()) target.closeDevTools();
      else target.openDevTools({ mode: "detach" });
    }
  });

  uiView.webContents.on("did-fail-load", (_ev, code, desc, url) => {
    console.error(`UI failed to load (${code}): ${desc} @ ${url}`);
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void uiView.webContents.loadURL(devUrl);
  } else {
    void uiView.webContents.loadFile(path.join(__dirname, "..", "..", "dist", "index.html"));
  }

  uiView.webContents.once("did-finish-load", () => {
    applyUiScale(loadConfig().ui_scale);
    win.show();
    if (win.isFocused()) {
      uiView.webContents.focus();
    }
    setImmediate(() => {
      void initShieldEngine().then(() => {
        if (pendingStartupUrl) {
          const urlToOpen = pendingStartupUrl;
          pendingStartupUrl = null;
          emitToUI("webview-new-tab-requested", { url: urlToOpen, background: false });
        }
      });
      void initExtensions();
    });
  });
}

app.whenReady().then(async () => {
  if (!gotSingleInstanceLock) return;
  if (process.platform !== "darwin") {
    Menu.setApplicationMenu(null);
  }
  initPermissionHandlers();
  // Strip Electron/yoonspace tokens so sites like WhatsApp Web & Google Sign-In recognize Chromium as standard Chrome
  const rawUa = session.defaultSession.getUserAgent();
  const chromeMatch = rawUa.match(/Chrome\/(\d+)\.[\d.]+/);
  const chromeMajor = chromeMatch ? chromeMatch[1] : getChromeVersionMajor();
  const chromeFull = chromeMatch ? chromeMatch[0].replace("Chrome/", "") : getChromeVersionFull();
  const cleanUa = rawUa
    .replace(/\s*yoonspace\/[^\s]+/gi, "")
    .replace(/\s*Electron\/[^\s]+/gi, "");
  cachedCleanUa = cleanUa;
  cachedChromeMajor = chromeMajor;
  cachedChromeFull = chromeFull;
  setCleanChromeUa(cleanUa);
  app.userAgentFallback = cleanUa;
  configureSessionHeaders(session.defaultSession, cleanUa, chromeMajor, chromeFull);

  protocol.handle("wallpaper", (request) => {
    try {
      const u = new URL(request.url);
      const filePath = u.searchParams.get("path");
      if (!filePath) {
        return new Response("missing path", { status: 400 });
      }
      const { mime, data } = readWallpaperBytes(filePath);
      return new Response(new Uint8Array(data), {
        status: 200,
        headers: {
          "Content-Type": mime,
          "Cache-Control": "private, max-age=3600",
        },
      });
    } catch (err) {
      return new Response(String(err), { status: 404 });
    }
  });

  const startupConfig = loadConfig();
  applyDnsSettings(startupConfig.dns_settings);
  registerIpcHandlers();
  initDownloadHandler();
  startPowerProfileWatcher();
  setPopoutRespawnMainHandler(() => {
    const existing = getMainWindow();
    if (existing && !existing.isDestroyed()) {
      if (existing.isMinimized()) existing.restore();
      existing.show();
      existing.focus();
      return;
    }
    createMainWindow();
  });
  createMainWindow();
});

app.on("before-quit", () => {
  try {
    getNativeAddon()?.visualizerStop?.();
  } catch {}
  stopPowerProfileWatcher();
  stopWallpaperDirWatcher();
  flushHistory();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
