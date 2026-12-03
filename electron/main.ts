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

import { app, BaseWindow, ipcMain, protocol, session, WebContentsView } from "electron";
import * as fs from "fs";
import * as path from "path";
import type {
  AppConfig,
  CacheClearScope,
  PerformancePreset,
  ShieldSettings,
  SplitBounds,
} from "../src/types";
import {
  cancelDownload,
  clearDownloads,
  getDownloads,
  initDownloadHandler,
  openDownloadDir,
  openDownloadFile,
  selectDownloadDir,
} from "./downloads";
import {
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
  checkShieldUrl,
  getCosmeticResources,
  getShieldStats,
  getTabIdForWebContents,
  getTabShieldBreakdown,
  getTabShieldCount,
  initShieldEngine,
  isAggressiveSandboxEnabled,
  isBlockTrackersEnabled,
  isShieldEnabled,
  recordShieldBlock,
  toggleShield,
  toggleShieldHttps,
  toggleShieldSandbox,
  toggleShieldTrackers,
  updateShieldSettings,
} from "./shield";
import {
  emitToUI,
  FIREFOX_AUTH_UA,
  getMainWindow,
  getResourcePath,
  isGoogleAuthUrl,
  setCleanChromeUa,
  setMainWindow,
} from "./state";
import {
  addBookmark,
  clearBrowserCache,
  clearFaviconCache,
  clearHistory,
  deleteBookmark,
  deleteHistoryItem,
  deleteHistoryItems,
  getCacheInfo,
  getCachedFavicon,
  getHistoryStats,
  getSearchSuggestions,
  listBookmarks,
  listHistory,
  listWallpaperImages,
  loadConfig,
  loadWallpaperImage,
  readWallpaperBytes,
  recordHistory,
  resolveSiteLogo,
  saveConfig,
  selectWallpaperDir,
  setSavedMediaVolume,
  updateBookmark,
  updateHistoryFavicon,
  updateHistoryTitle,
} from "./storage";
import {
  getPerformanceInfo,
  getTelemetry,
  hideOverlayNotification,
  isDefaultBrowser,
  setAsDefaultBrowser,
  setOverlayRightOffset,
  setPerformancePreset,
  showOverlayNotification,
} from "./system";
import {
  clearPersistentCookies,
  clearVaultData,
  deleteCredential,
  deleteEngineerToken,
  getVaultStats,
  listEngineerTokens,
  listSavedCredentials,
  saveCredential,
  saveEngineerToken,
} from "./vault";
import {
  checkSplitActive,
  closeSplit,
  closeTab,
  getActiveWebContents,
  getWebviewZoom,
  handleSplitDragScreenX,
  handleWebviewWheelZoom,
  hideWebviews,
  mergeTabsToSplit,
  minimizeSplitPane,
  navigateSplit,
  navigateTab,
  resetActiveSplitRatio,
  setDragMode,
  setSplitRatio,
  setWebviewZoom,
  showTabView,
  spawnSingleView,
  spawnSplit,
  updateSplitLayout,
  webviewGoBack,
  webviewGoForward,
  webviewMediaCommand,
  webviewReload,
  webviewZoomIn,
  webviewZoomOut,
  webviewZoomReset,
} from "./webviewManager";

// Linux Chromium flags for Wayland/X11 & hardware GPU acceleration
app.commandLine.appendSwitch("ozone-platform-hint", "auto");
app.commandLine.appendSwitch("enable-gpu-rasterization");
app.commandLine.appendSwitch("enable-zero-copy");
app.commandLine.appendSwitch("disable-blink-features", "AutomationControlled");
app.commandLine.appendSwitch("disable-features", "WaylandWpColorManager,WaylandColorManagement");

function extractExternalUrl(argv: string[]): string | null {
  return argv.find((a) => /^(https?:\/\/|file:\/\/)/i.test(a)) ?? null;
}

let pendingStartupUrl: string | null = extractExternalUrl(process.argv);

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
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

function registerIpcHandlers(): void {
  // Synchronous & async shield hooks for tabPreload.ts
  ipcMain.on("yoonspace:shield:state", (event) => {
    event.returnValue = {
      enabled: isShieldEnabled(),
      blockTrackers: isBlockTrackersEnabled(),
    };
  });
  ipcMain.on("yoonspace:shield:cosmetics", (event, pageUrl: string) => {
    const enabled = isShieldEnabled();
    const aggressiveSandbox = isAggressiveSandboxEnabled();
    const cosmetics = enabled
      ? getCosmeticResources(pageUrl)
      : { hideSelectors: [], injectedScript: "", generichide: false };
    event.returnValue = {
      enabled,
      aggressiveSandbox,
      hideSelectors: cosmetics.hideSelectors,
      injectedScript: cosmetics.injectedScript,
    };
  });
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
  ipcMain.on("yoonspace:zoom:wheel", (event, deltaY: number) => {
    if (typeof deltaY === "number" && Number.isFinite(deltaY) && deltaY !== 0) {
      handleWebviewWheelZoom(event.sender.id, deltaY);
    }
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
  handleCmd("window_is_maximized", () => {
    return getMainWindow()?.isMaximized() ?? false;
  });
  handleCmd("window_start_dragging", () => {
    // Handled natively in Chromium via -webkit-app-region: drag
  });

  // Telemetry & Performance
  handleCmd("get_telemetry", () => getTelemetry());
  handleCmd("get_performance_info", () => getPerformanceInfo());
  handleCmd("set_performance_preset", ({ preset }) =>
    setPerformancePreset(preset as PerformancePreset)
  );

  // Config & Search
  handleCmd("get_app_config", () => loadConfig());
  handleCmd("update_app_config", ({ config }) => saveConfig(config as AppConfig));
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
    };
    spawnSingleView(r.url, r.bounds, r.tab_id, r.zoom);
  });
  handleCmd("spawn_split", ({ req }) => {
    const r = req as {
      tab_id?: string;
      left_url: string;
      right_url: string;
      bounds: SplitBounds;
      left_zoom?: number | null;
      right_zoom?: number | null;
    };
    spawnSplit(r.left_url, r.right_url, r.bounds, r.tab_id, r.left_zoom, r.right_zoom);
  });
  handleCmd("update_split_layout", ({ bounds }) => updateSplitLayout(bounds as SplitBounds));
  handleCmd("set_split_ratio", ({ tabId, ratio }) =>
    setSplitRatio(tabId as string | undefined, Number(ratio))
  );
  handleCmd("navigate_split", ({ pane, url }) =>
    navigateSplit(pane as "left" | "right", String(url))
  );
  handleCmd("navigate_tab", ({ tabId, url }) => navigateTab(String(tabId), String(url)));
  handleCmd("webview_go_back", ({ tabId }) => webviewGoBack(String(tabId)));
  handleCmd("webview_go_forward", ({ tabId }) => webviewGoForward(String(tabId)));
  handleCmd("webview_reload", ({ tabId }) => webviewReload(String(tabId)));
  handleCmd("check_split_active", () => checkSplitActive());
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
  handleCmd("close_split", () => closeSplit());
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
  handleCmd("set_webview_zoom", ({ tabId, pane, zoom }) =>
    setWebviewZoom(String(tabId), (pane as string | null) ?? null, Number(zoom))
  );
  handleCmd("get_webview_zoom", ({ tabId, pane }) =>
    getWebviewZoom(String(tabId), (pane as string | null) ?? null)
  );
  handleCmd("webview_zoom_in", ({ tabId, pane }) =>
    webviewZoomIn(String(tabId), (pane as string | null) ?? null)
  );
  handleCmd("webview_zoom_out", ({ tabId, pane }) =>
    webviewZoomOut(String(tabId), (pane as string | null) ?? null)
  );
  handleCmd("webview_zoom_reset", ({ tabId, pane }) =>
    webviewZoomReset(String(tabId), (pane as string | null) ?? null)
  );

  // Vault & User Data
  handleCmd("get_vault_stats", () => getVaultStats());
  handleCmd("list_saved_credentials", () => listSavedCredentials());
  handleCmd("save_credential", ({ origin, username, password, title }) =>
    saveCredential(String(origin), String(username), String(password), title as string | undefined)
  );
  handleCmd("delete_credential", ({ id }) => deleteCredential(String(id)));
  handleCmd("list_engineer_tokens", () => listEngineerTokens());
  handleCmd("save_engineer_token", ({ service, label, token, notes }) =>
    saveEngineerToken(
      String(service),
      String(label),
      String(token),
      notes as string | undefined
    )
  );
  handleCmd("delete_engineer_token", ({ id }) => deleteEngineerToken(String(id)));
  handleCmd("clear_vault_data", () => clearVaultData());
  handleCmd("clear_persistent_cookies", () => clearPersistentCookies());

  // Bookmarks & Favicons
  handleCmd("list_bookmarks", () => listBookmarks());
  handleCmd("add_bookmark", ({ title, url, candidateIconUrl }) =>
    addBookmark(
      String(url),
      title as string | null | undefined,
      candidateIconUrl as string | null | undefined
    )
  );
  handleCmd("update_bookmark", ({ id, title, url, refreshIcon }) =>
    updateBookmark(
      String(id),
      String(url),
      title as string | null | undefined,
      Boolean(refreshIcon)
    )
  );
  handleCmd("delete_bookmark", ({ id }) => deleteBookmark(String(id)));
  handleCmd("get_cached_favicon", ({ url }) => getCachedFavicon(String(url)));
  handleCmd("resolve_site_logo", ({ url, candidateIconUrl, title, forceRefresh }) =>
    resolveSiteLogo(
      String(url),
      candidateIconUrl as string | undefined,
      title as string | undefined,
      Boolean(forceRefresh)
    )
  );
  handleCmd("clear_favicon_cache", () => clearFaviconCache());

  // History
  handleCmd("record_history", ({ url, title, candidateIcon }) =>
    recordHistory(
      String(url),
      title as string | undefined,
      candidateIcon as string | undefined
    )
  );
  handleCmd("update_history_title", ({ url, title }) =>
    updateHistoryTitle(String(url), String(title))
  );
  handleCmd("update_history_favicon", ({ url, dataUrl }) =>
    updateHistoryFavicon(String(url), String(dataUrl))
  );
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
  handleCmd("get_history_stats", () => getHistoryStats());

  // Shield
  handleCmd("get_shield_stats", () => getShieldStats());
  handleCmd("update_shield_settings", ({ settings }) =>
    updateShieldSettings(settings as ShieldSettings)
  );
  handleCmd("toggle_shield", ({ enabled }) => toggleShield(Boolean(enabled)));
  handleCmd("toggle_shield_trackers", ({ enabled }) => toggleShieldTrackers(Boolean(enabled)));
  handleCmd("toggle_shield_https", ({ enabled }) => toggleShieldHttps(Boolean(enabled)));
  handleCmd("toggle_shield_sandbox", ({ enabled }) => toggleShieldSandbox(Boolean(enabled)));
  handleCmd("record_shield_block", ({ tabId, url, category }) =>
    recordShieldBlock(String(tabId), String(url), category as string | undefined)
  );
  handleCmd("get_tab_shield_count", ({ tabId }) => getTabShieldCount(String(tabId)));
  handleCmd("get_tab_shield_breakdown", ({ tabId }) => getTabShieldBreakdown(String(tabId)));
  handleCmd("check_shield_url", ({ url }) => checkShieldUrl(String(url)));
  handleCmd("get_cosmetic_resources", ({ url }) =>
    getCosmeticResources(url as string | undefined)
  );

  // Downloads
  handleCmd("get_downloads", () => getDownloads());
  handleCmd("clear_downloads", () => clearDownloads());
  handleCmd("open_download_file", ({ id }) => openDownloadFile(String(id)));
  handleCmd("open_download_dir", ({ path: p }) => openDownloadDir(p as string | null | undefined));
  handleCmd("select_download_dir", () => selectDownloadDir());
  handleCmd("cancel_download", ({ id }) => cancelDownload(String(id)));

  // Wallpapers
  handleCmd("select_wallpaper_dir", () => selectWallpaperDir());
  handleCmd("list_wallpaper_images", ({ folderPath }) =>
    listWallpaperImages(String(folderPath ?? ""))
  );
  handleCmd("load_wallpaper_image", ({ filePath }) => loadWallpaperImage(String(filePath ?? "")));

  // Overlay notifications
  handleCmd("show_overlay_notification", ({ title, message, notificationType }) =>
    showOverlayNotification(
      String(title ?? ""),
      String(message ?? ""),
      (notificationType as "info" | "success" | "error" | "download") || "info"
    )
  );
  handleCmd("hide_overlay_notification", () => hideOverlayNotification());
  handleCmd("set_overlay_right_offset", ({ offset }) =>
    setOverlayRightOffset(Number(offset ?? 16))
  );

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
  win.on("resize", syncUiBounds);
  win.on("maximize", syncUiBounds);
  win.on("unmaximize", syncUiBounds);
  win.on("enter-full-screen", syncUiBounds);
  win.on("leave-full-screen", syncUiBounds);

  setMainWindow(win, uiView);

  // F12 opens DevTools for active tab (or UI if no active tab); Ctrl+H opens View History
  uiView.webContents.on("before-input-event", (ev, input) => {
    if (input.type !== "keyDown") return;
    if (input.key === "F12") {
      const target = getActiveWebContents() || uiView.webContents;
      if (target.isDevToolsOpened()) target.closeDevTools();
      else target.openDevTools({ mode: "detach" });
    } else if ((input.control || input.meta) && !input.alt && !input.shift && input.key.toLowerCase() === "h") {
      ev.preventDefault();
      emitToUI("webview-shortcut", { key: "h" });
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
    win.show();
    if (pendingStartupUrl) {
      const urlToOpen = pendingStartupUrl;
      pendingStartupUrl = null;
      setTimeout(() => {
        emitToUI("webview-new-tab-requested", { url: urlToOpen, background: false });
      }, 250);
    }
  });
}

app.whenReady().then(async () => {
  if (!gotSingleInstanceLock) return;
  // Strip Electron/yoonspace tokens so sites like WhatsApp Web & Google Sign-In recognize Chromium as standard Chrome
  const rawUa = session.defaultSession.getUserAgent();
  const chromeMatch = rawUa.match(/Chrome\/(\d+)\.[\d.]+/);
  const chromeMajor = chromeMatch ? chromeMatch[1] : "134";
  const chromeFull = chromeMatch ? chromeMatch[0].replace("Chrome/", "") : "134.0.0.0";
  const cleanUa = rawUa
    .replace(/\s*yoonspace\/[^\s]+/gi, "")
    .replace(/\s*Electron\/[^\s]+/gi, "");
  setCleanChromeUa(cleanUa);
  session.defaultSession.setUserAgent(cleanUa);
  app.userAgentFallback = cleanUa;

  session.defaultSession.webRequest.onBeforeSendHeaders({ urls: ["*://*/*"] }, (details, callback) => {
    const headers = { ...details.requestHeaders };
    const isGoogleAuth =
      isGoogleAuthUrl(details.url) ||
      Boolean(details.referrer && isGoogleAuthUrl(details.referrer));

    if (isGoogleAuth) {
      headers["User-Agent"] = FIREFOX_AUTH_UA;
      delete headers["Sec-CH-UA"];
      delete headers["Sec-CH-UA-Mobile"];
      delete headers["Sec-CH-UA-Platform"];
      delete headers["Sec-CH-UA-Full-Version-List"];
      callback({ requestHeaders: headers });
      return;
    }

    if (headers["User-Agent"]) {
      headers["User-Agent"] = headers["User-Agent"]
        .replace(/\s*yoonspace\/[^\s]+/gi, "")
        .replace(/\s*Electron\/[^\s]+/gi, "");
    }
    if (headers["Sec-CH-UA"]) {
      headers["Sec-CH-UA"] = `"Chromium";v="${chromeMajor}", "Google Chrome";v="${chromeMajor}", "Not:A-Brand";v="24"`;
    }
    if (headers["Sec-CH-UA-Full-Version-List"]) {
      headers["Sec-CH-UA-Full-Version-List"] = `"Chromium";v="${chromeFull}", "Google Chrome";v="${chromeFull}", "Not:A-Brand";v="24.0.0.0"`;
    }
    callback({ requestHeaders: headers });
  });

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

  registerIpcHandlers();
  initDownloadHandler();
  createMainWindow();
  void initShieldEngine();
  void initExtensions();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
