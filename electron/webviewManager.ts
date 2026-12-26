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

import { clipboard, Menu, MenuItem, WebContentsView, type WebContents } from "electron";
import * as path from "path";
import type { DeepSeekTabInfo, SplitBounds } from "../src/types";
import {
  closeExtensionPopup,
  getExtensionContextMenuItems,
  selectExtensionTab,
  trackExtensionTab,
  untrackExtensionTab,
} from "./extensions";
import { closeFindOverlay, updateFindOverlayResult } from "./findOverlay";
import { hideOmnibarPopup } from "./omnibarOverlay";
import { syncOverlaysToFront } from "./overlayView";
import { focusPopoutUrlBar, getPopoutWindowForWebContents } from "./popoutWindow";
import {
  checkShieldUrl,
  isAggressiveSandboxEnabled,
  isHttpsUpgradeExemptUrl,
  isUpgradeHttpsEnabled,
  recordShieldBlock,
  registerShieldWebContents,
  unregisterShieldWebContents,
} from "./shield";
import {
  emitToUI,
  getMainWindow,
  getUIView,
  isAuthFlowUrl,
  isGoogleAuthUrl,
  getCleanChromeUa,
} from "./state";
import {
  fetchAsDataUrl,
  getCachedFavicon,
  getSavedMediaVolume,
  loadConfig,
  resolveSiteLogo,
} from "./storage";

const MIN_SPLIT_RATIO = 0.3;
const MAX_SPLIT_RATIO = 0.7;
export const FORBIDDEN_PARTITION = "forbidden-mode";

interface TabEntry {
  tabId: string;
  isSplit: boolean;
  isForbidden?: boolean;
  single?: WebContentsView;
  left?: WebContentsView;
  right?: WebContentsView;
  splitRatio: number;
  activePane?: "left" | "right";
  zoomSingle: number;
  zoomLeft: number;
  zoomRight: number;
}

interface ViewMeta {
  tabId: string;
  pane: "single" | "left" | "right";
}

interface MediaState {
  hasMedia: boolean;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  title: string;
  artist: string;
  artwork?: string;
}

const tabs = new Map<string, TabEntry>();
const splitRatios = new Map<string, number>();
const viewMeta = new Map<number, ViewMeta>();
const shortcutTrackedViews = new Set<number>();
const mediaStateByView = new Map<string, { rootTabId: string; state: MediaState }>();
// origin -> last icon URL seen on that site, so a new navigation can show it before the page loads.
const knownIconByOrigin = new Map<string, string>();

function originOf(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    return u.protocol === "http:" || u.protocol === "https:" ? u.origin : "";
  } catch {
    return "";
  }
}

const faviconStateByWc = new Map<number, { iconUrl: string; navGen: number }>();

type LoadStage = "idle" | "starting" | "committed" | "dom-ready" | "loaded";
interface LoadProgressState {
  loading: boolean;
  progress: number;
  stage: LoadStage;
  trickleTimer: ReturnType<typeof setInterval> | null;
}
const loadStateByWc = new Map<number, LoadProgressState>();

function clearLoadTrickle(state: LoadProgressState): void {
  if (state.trickleTimer) {
    clearInterval(state.trickleTimer);
    state.trickleTimer = null;
  }
}

function syncLoadStateForView(view?: WebContentsView): void {
  if (!view || !isLiveView(view)) return;
  const wc = view.webContents;
  const meta = viewMeta.get(wc.id);
  if (!meta) return;
  const state = loadStateByWc.get(wc.id);
  if (state && state.loading && wc.isLoading()) {
    emitToUI("webview-load-progress", {
      tab_id: getFullId(meta),
      progress: state.progress,
      status: "loading",
    });
  } else {
    if (state && state.loading) {
      clearLoadTrickle(state);
      state.loading = false;
      state.stage = "idle";
      state.progress = 0;
    }
    emitToUI("webview-load-progress", {
      tab_id: getFullId(meta),
      progress: 0,
      status: "idle",
    });
  }
}

let lastEmittedMediaTabId: string | null = null;
let activeTabId: string | null = null;

function reemitCachedFaviconForView(view?: WebContentsView): void {
  if (!view || !isLiveView(view)) return;
  const wcId = view.webContents.id;
  const meta = viewMeta.get(wcId);
  const state = faviconStateByWc.get(wcId);
  if (!meta || !state) return;
  emitToUI("webview-favicon-updated", {
    tab_id: getFullId(meta),
    icon_url: state.iconUrl,
    nav_gen: state.navGen,
  });
}
let lastMediaTabId: string | null = null;
let splitDividerView: WebContentsView | null = null;
let htmlFullscreenView: WebContentsView | null = null;
let isMainWindowFullscreen = false;
let currentBounds: SplitBounds = { x: 0, y: 100, width: 1280, height: 740, split_ratio: 0.5 };
let webviewsHidden = false;
let dragMode = false;

function getFullId(meta: ViewMeta): string {
  return meta.pane === "single" ? meta.tabId : `${meta.tabId}_${meta.pane}`;
}

function isLiveView(v?: WebContentsView | null): v is WebContentsView {
  return Boolean(v && v.webContents && !v.webContents.isDestroyed());
}

function loadTabUrl(wc: WebContents, rawUrl: string): void {
  const norm = normalizeUrl(rawUrl);
  void wc.loadURL(norm);
}

function setViewMeta(v: WebContentsView, tabId: string, pane: "single" | "left" | "right"): void {
  const meta: ViewMeta = { tabId, pane };
  viewMeta.set(v.webContents.id, meta);
  registerShieldWebContents(v.webContents.id, getFullId(meta));
}

export function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "about:blank";
  if (trimmed.startsWith("http://")) {
    if (
      isUpgradeHttpsEnabled() &&
      !trimmed.startsWith("http://localhost") &&
      !trimmed.startsWith("http://127.0.0.1") &&
      !isHttpsUpgradeExemptUrl(trimmed)
    ) {
      return `https://${trimmed.slice(7)}`;
    }
    return trimmed;
  }
  if (trimmed.startsWith("https://") || trimmed.startsWith("about:") || trimmed.startsWith("data:")) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

function getDefaultZoom(): number {
  const z = loadConfig().default_zoom ?? 1.0;
  return Math.max(0.25, Math.min(3.0, z));
}

function getMediaObserverScript(): string {
  const targetVol = (getSavedMediaVolume() / 100).toFixed(4);
  return `(function() {
    if (window.__YOONSPACE_MEDIA_OBSERVER__) return;
    window.__YOONSPACE_MEDIA_OBSERVER__ = true;
    window.__YOONSPACE_TARGET_VOLUME__ = ${targetVol};

    function getMediaState() {
      const list = Array.from(document.querySelectorAll("video, audio"));
      if (list.length === 0) return null;
      const m = list.find((el) => !el.paused) || list[0];
      const artList = navigator.mediaSession && navigator.mediaSession.metadata && Array.isArray(navigator.mediaSession.metadata.artwork)
        ? navigator.mediaSession.metadata.artwork
        : [];
      const bestArt = artList.length > 0 ? (artList[artList.length - 1].src || artList[0].src || "") : "";
      const ogMeta = document.querySelector('meta[property="og:image"], meta[name="twitter:image"]');
      const artwork = bestArt || m.poster || (ogMeta ? ogMeta.getAttribute("content") || "" : "");
      return {
        hasMedia: true,
        isPlaying: !m.paused && !m.ended,
        currentTime: Number.isFinite(m.currentTime) ? m.currentTime : 0,
        duration: Number.isFinite(m.duration) ? m.duration : 0,
        volume: typeof m.volume === "number" ? m.volume : 1,
        muted: Boolean(m.muted),
        title: (navigator.mediaSession && navigator.mediaSession.metadata && navigator.mediaSession.metadata.title) || document.title || "",
        artist: (navigator.mediaSession && navigator.mediaSession.metadata && navigator.mediaSession.metadata.artist) || location.hostname || "",
        artwork
      };
    }

    window.__YOONSPACE_SET_VOLUME__ = function(vol) {
      const clamped = Math.max(0, Math.min(1, Number.isFinite(vol) ? vol : 1));
      window.__YOONSPACE_TARGET_VOLUME__ = clamped;
      document.querySelectorAll("video, audio").forEach((m) => {
        try { m.volume = clamped; m.muted = (clamped === 0); } catch (_) {}
      });
    };

    function initMediaVolume(m) {
      if (!m || m.dataset.__yoonVolInit) return;
      m.dataset.__yoonVolInit = "1";
      try { m.volume = window.__YOONSPACE_TARGET_VOLUME__; } catch (_) {}
    }

    function initNewMedia() {
      document.querySelectorAll("video, audio").forEach(initMediaVolume);
    }

    let reportTimer = 0;
    let scanTimer = 0;
    let lastReportAt = 0;
    let hadMedia = false;

    function postState(force) {
      const state = getMediaState();
      if (!state) {
        if (hadMedia) {
          hadMedia = false;
          window.postMessage({ __yoonspaceMediaState: true, state: { hasMedia: false } }, "*");
        }
        return;
      }
      hadMedia = true;
      const now = Date.now();
      if (!force && now - lastReportAt < 400) return;
      lastReportAt = now;
      window.postMessage({ __yoonspaceMediaState: true, state }, "*");
    }

    function scheduleReport() {
      if (reportTimer) return;
      reportTimer = setTimeout(() => {
        reportTimer = 0;
        postState(false);
      }, 400);
    }

    function scheduleMediaScan() {
      if (scanTimer) return;
      scanTimer = setTimeout(() => {
        scanTimer = 0;
        initNewMedia();
        postState(false);
      }, 250);
    }

    function onMediaEvent(event) {
      const target = event.target;
      if (!(target instanceof HTMLMediaElement)) return;
      if (event.type === "play" || event.type === "loadedmetadata") {
        initMediaVolume(target);
      }
      if (event.type === "timeupdate") {
        scheduleReport();
      } else {
        postState(true);
      }
    }

    const mediaEvents = [
      "play", "playing", "pause", "ended", "timeupdate", "durationchange",
      "volumechange", "loadedmetadata", "seeked", "ratechange", "emptied", "waiting"
    ];
    for (const name of mediaEvents) {
      document.addEventListener(name, onMediaEvent, true);
    }

    const start = () => {
      initNewMedia();
      postState(true);
      if (document.documentElement) {
        new MutationObserver(scheduleMediaScan).observe(document.documentElement, {
          childList: true,
          subtree: true,
        });
      }
    };

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", start, { once: true });
    } else {
      start();
    }
  })();`;
}

function createBrowserView(
  initialTabId: string,
  initialPane: "single" | "left" | "right",
  initialZoom: number,
  isForbidden = false
): WebContentsView {
  const view = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, "tabPreload.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: !isForbidden,
      ...(isForbidden ? { partition: FORBIDDEN_PARTITION } : {}),
    },
  });

  const wc = view.webContents;
  const wcId = wc.id;
  wc.setMaxListeners(30);
  shortcutTrackedViews.add(wcId);
  setViewMeta(view, initialTabId, initialPane);
  setupMediaEvents(wc, initialTabId);
  if (!isForbidden) {
    trackExtensionTab(wc, getMainWindow());
  }

  wc.setZoomFactor(initialZoom);

  // Handle popups (OAuth windows) vs target="_blank" / middle-click new tabs, with Shield checks
  wc.setWindowOpenHandler(({ url, disposition, features }) => {
    const meta = viewMeta.get(wc.id) ?? { tabId: initialTabId, pane: initialPane };
    const fullId = getFullId(meta);

    if (url && /^https?:\/\//i.test(url) && !isAuthFlowUrl(url)) {
      if (isAggressiveSandboxEnabled() || checkShieldUrl(url, wc.getURL(), "document")) {
        recordShieldBlock(fullId, url);
        return { action: "deny" };
      }
    }

    const popoutWin = getPopoutWindowForWebContents(wc.id);
    const ownerWin = popoutWin ?? getMainWindow();

    const isBlankWindowOpen = !url || url === "about:blank";
    const isPopup =
      disposition === "new-window" ||
      /\b(width|height|left|top)=/i.test(features || "") ||
      isBlankWindowOpen;
    if (isPopup) {
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          width: 540,
          height: 700,
          parent: ownerWin ?? undefined,
          autoHideMenuBar: true,
          backgroundColor: "#0b0d12",
          webPreferences: {
            preload: path.join(__dirname, "tabPreload.js"),
            contextIsolation: true,
            sandbox: true,
            nodeIntegration: false,
            ...(isForbidden ? { partition: FORBIDDEN_PARTITION } : {}),
          },
        },
      };
    }

    if (url && /^https?:\/\//i.test(url)) {
      if (popoutWin && disposition !== "background-tab") {
        void wc.loadURL(url);
      } else {
        emitToUI("webview-new-tab-requested", {
          url,
          background: disposition === "background-tab",
        });
      }
    }
    return { action: "deny" };
  });

  // Native right-click context menu for webviews
  wc.on("context-menu", (_ev, params) => {
    const win = getPopoutWindowForWebContents(wc.id) ?? getMainWindow();
    if (!win) return;
    const template: Electron.MenuItemConstructorOptions[] = [];

    if (params.linkURL) {
      template.push(
        {
          label: "Open Link in New Tab",
          click: () => {
            if (/^https?:\/\//i.test(params.linkURL)) {
              emitToUI("webview-new-tab-requested", { url: params.linkURL, background: false });
            }
          },
        },
        {
          label: "Copy Link Address",
          click: () => clipboard.writeText(params.linkURL),
        },
        { type: "separator" }
      );
    }

    if (params.mediaType === "video") {
      template.push(
        {
          label: "Picture in Picture",
          click: () => {
            void wc.executeJavaScript(
              `(async () => {
                const v = document.querySelector("video");
                if (!v) return;
                if (document.pictureInPictureElement) await document.exitPictureInPicture();
                else if (v.requestPictureInPicture) await v.requestPictureInPicture();
              })()`
            ).catch(() => {});
          },
        },
        { type: "separator" }
      );
    }

    if (params.mediaType === "image" || params.hasImageContents) {
      if (params.srcURL && /^https?:\/\//i.test(params.srcURL)) {
        template.push({
          label: "Open Image in New Tab",
          click: () => {
            emitToUI("webview-new-tab-requested", { url: params.srcURL, background: false });
          },
        });
      }
      if (params.srcURL) {
        template.push({
          label: "Save Image As...",
          click: () => wc.downloadURL(params.srcURL),
        });
      }
      template.push({
        label: "Copy Image",
        enabled: params.hasImageContents,
        click: () => wc.copyImageAt(params.x, params.y),
      });
      if (params.srcURL) {
        template.push({
          label: "Copy Image Address",
          click: () => clipboard.writeText(params.srcURL),
        });
      }
      template.push({ type: "separator" });
    }

    if (params.isEditable) {
      template.push(
        { role: "cut", enabled: params.editFlags.canCut },
        { role: "copy", enabled: params.editFlags.canCopy },
        { role: "paste", enabled: params.editFlags.canPaste },
        { role: "selectAll", enabled: params.editFlags.canSelectAll },
        { type: "separator" }
      );
    } else if (params.selectionText) {
      template.push(
        { role: "copy" },
        { type: "separator" }
      );
    }

    template.push(
      {
        label: "Back",
        enabled: wc.navigationHistory.canGoBack(),
        click: () => wc.navigationHistory.goBack(),
      },
      {
        label: "Forward",
        enabled: wc.navigationHistory.canGoForward(),
        click: () => wc.navigationHistory.goForward(),
      },
      {
        label: "Reload",
        click: () => wc.reload(),
      },
      { type: "separator" },
      {
        label: "Inspect Element",
        click: () => wc.inspectElement(params.x, params.y),
      }
    );

    const menu = Menu.buildFromTemplate(template);
    const extMenuItems = getExtensionContextMenuItems(wc, params);
    if (extMenuItems.length > 0) {
      menu.append(new MenuItem({ type: "separator" }));
      for (const item of extMenuItems) {
        menu.append(item);
      }
    }
    menu.popup({ window: win });
  });

  let navGeneration = 0;

  // Brave/Chromium-modeled LoadProgressTracker per WebContents:
  // Driven strictly by real Chromium navigation & loading lifecycle events
  // with asymptotic stage trickling and a self-healing wc.isLoading() watchdog
  // so the bar can never get stuck at 15-20%.
  const loadState: LoadProgressState = {
    loading: false,
    progress: 0,
    stage: "idle",
    trickleTimer: null,
  };
  loadStateByWc.set(wcId, loadState);

  const stageCeiling = (stage: LoadStage): number => {
    switch (stage) {
      case "starting":
        return 0.36;
      case "committed":
        return 0.66;
      case "dom-ready":
        return 0.86;
      case "loaded":
        return 0.96;
      default:
        return 0;
    }
  };

  const emitProgress = (
    status: "started" | "loading" | "finished" | "failed" | "aborted" | "idle",
    progress: number
  ) => {
    const meta = viewMeta.get(wc.id);
    if (!meta) return; // Popped-out views have no main-window meta
    emitToUI("webview-load-progress", {
      tab_id: getFullId(meta),
      progress,
      status,
    });
  };

  const ensureTrickle = () => {
    if (loadState.trickleTimer) return;
    loadState.trickleTimer = setInterval(() => {
      if (wc.isDestroyed()) {
        clearLoadTrickle(loadState);
        loadState.loading = false;
        loadState.stage = "idle";
        loadStateByWc.delete(wcId);
        return;
      }
      // Self-healing watchdog: if Chromium already finished loading, never leave the bar stuck
      if (!wc.isLoading()) {
        clearLoadTrickle(loadState);
        loadState.loading = false;
        loadState.stage = "idle";
        loadState.progress = 1.0;
        emitProgress("finished", 1.0);
        return;
      }
      const cap = stageCeiling(loadState.stage);
      if (loadState.progress < cap) {
        const remaining = cap - loadState.progress;
        loadState.progress = Math.min(cap, loadState.progress + Math.max(0.008, remaining * 0.14));
        emitProgress("loading", loadState.progress);
      }
    }, 180);
  };

  const beginLoad = () => {
    const wasLoading = loadState.loading;
    loadState.loading = true;
    loadState.stage = "starting";
    if (!wasLoading || loadState.progress <= 0 || loadState.progress >= 0.99) {
      loadState.progress = 0.1;
      emitProgress("started", loadState.progress);
    }
    ensureTrickle();
  };

  const advanceLoadStage = (stage: LoadStage, floor: number) => {
    if (!loadState.loading) {
      if (!wc.isLoading()) return;
      loadState.loading = true;
    }
    loadState.stage = stage;
    if (floor > loadState.progress) {
      loadState.progress = floor;
    }
    emitProgress("loading", loadState.progress);
    ensureTrickle();
  };

  const endLoad = (status: "finished" | "failed" | "aborted") => {
    clearLoadTrickle(loadState);
    const wasLoading = loadState.loading;
    loadState.loading = false;
    loadState.stage = "idle";
    loadState.progress = status === "aborted" ? 0 : 1.0;
    if (wasLoading || status === "aborted") {
      emitProgress(status, loadState.progress);
    }
  };

  wc.on("did-start-loading", () => {
    const url = wc.getURL();
    if (url === "about:blank" && !loadState.loading) {
      // Allow initial navigation away from about:blank to start via did-start-navigation
      beginLoad();
      return;
    }
    beginLoad();
  });

  wc.on("did-redirect-navigation", (_ev, _url, isInPlace, isMainFrame) => {
    if (!isMainFrame || isInPlace) return;
    advanceLoadStage("starting", Math.max(loadState.progress, 0.24));
  });

  wc.on("dom-ready", () => {
    advanceLoadStage("dom-ready", 0.74);
  });

  wc.on("did-finish-load", () => {
    const meta = viewMeta.get(wc.id) ?? { tabId: initialTabId, pane: initialPane };
    const entry = tabs.get(meta.tabId);
    const targetZoom =
      meta.pane === "left"
        ? entry?.zoomLeft
        : meta.pane === "right"
          ? entry?.zoomRight
          : entry?.zoomSingle;
    wc.setZoomFactor(targetZoom ?? initialZoom);
    if (!isGoogleAuthUrl(wc.getURL())) {
      void wc.executeJavaScript(getMediaObserverScript()).catch(() => {});
    }

    if (loadState.loading) {
      advanceLoadStage("loaded", 0.92);
    }
  });

  wc.on("did-stop-loading", () => {
    endLoad("finished");
  });

  wc.on("did-fail-load", (_ev, errorCode, _errorDescription, _validatedURL, isMainFrame) => {
    if (!isMainFrame) return;
    if (errorCode === -3) {
      // ERR_ABORTED: user clicked Stop, or a new navigation replaced this one
      if (!wc.isLoading()) {
        endLoad("aborted");
      }
      return;
    }
    endLoad("failed");
  });

  wc.on("render-process-gone", () => {
    endLoad("aborted");
  });

  wc.once("destroyed", () => {
    clearLoadTrickle(loadState);
    loadStateByWc.delete(wcId);
  });

  wc.on("page-title-updated", (_ev, title) => {
    const meta = viewMeta.get(wc.id) ?? { tabId: initialTabId, pane: initialPane };
    // Always include the source tab id. Background tabs keep updating their
    // document title (e.g. YouTube), and without this the UI would apply that
    // title to whichever tab happens to be active.
    const payload = { tab_id: meta.tabId, title };
    if (meta.pane === "single") {
      emitToUI("webview-title-changed", payload);
    } else if (meta.pane === "left") {
      emitToUI("webview-split-left-title-changed", payload);
    } else {
      emitToUI("webview-split-right-title-changed", payload);
    }
  });

  const handleNav = (navUrl: string) => {
    if (!navUrl || navUrl === "about:blank") return;
    const meta = viewMeta.get(wc.id) ?? { tabId: initialTabId, pane: initialPane };
    if (meta.pane === "single") {
      emitToUI("webview-url-changed", { tab_id: meta.tabId, url: navUrl });
    } else {
      emitToUI("webview-split-url-changed", { tab_id: meta.tabId, pane: meta.pane, url: navUrl });
    }
  };

  // Keep navigator.userAgent (main world + workers) consistent with the HTTP header on Google sign-in.
  let authRetries = 0;
  const applyAuthUa = (navUrl: string): void => {
    try {
      if (wc.isDestroyed()) return;
      void navUrl;
      const want = getCleanChromeUa();
      if (wc.getUserAgent() !== want) wc.setUserAgent(want);
    } catch {}
  };
  wc.on("will-navigate", (_ev, navUrl) => applyAuthUa(navUrl));
  wc.on("will-redirect", (_ev, navUrl) => applyAuthUa(navUrl));

  // Google intermittently shows "This browser or app may not be secure"; auto-retry transparently.
  const retryIfBlocked = (): void => {
    try {
      if (wc.isDestroyed() || !isGoogleAuthUrl(wc.getURL()) || authRetries >= 3) return;
      void wc
        .executeJavaScript(
          `/may not be secure|couldn.t sign you in/i.test(document.body ? document.body.innerText : "")`
        )
        .then((blocked: boolean) => {
          if (blocked && !wc.isDestroyed()) {
            authRetries += 1;
            setTimeout(() => {
              if (!wc.isDestroyed()) wc.reloadIgnoringCache();
            }, 400 * authRetries);
          }
        })
        .catch(() => {});
    } catch {}
  };
  wc.on("did-finish-load", retryIfBlocked);

  wc.on("did-start-navigation", (_ev, navUrl, isInPlace, isMainFrame) => {
    if (!isMainFrame || !navUrl) return;
    applyAuthUa(navUrl);
    if (!isInPlace && !isGoogleAuthUrl(navUrl)) authRetries = 0;
    if (!isInPlace) {
      navGeneration += 1;
      faviconStateByWc.delete(wcId);
      const meta = viewMeta.get(wc.id) ?? { tabId: initialTabId, pane: initialPane };
      if (navUrl !== "about:blank") {
        // Reset & begin load immediately on main-frame document navigation
        loadState.loading = true;
        loadState.stage = "starting";
        loadState.progress = 0.1;
        emitProgress("started", 0.1);
        ensureTrickle();
        // Show the site's known icon immediately instead of an empty slot until the page loads.
        const origin = originOf(navUrl);
        const known = origin
          ? (knownIconByOrigin.get(origin) ?? getCachedFavicon(navUrl)?.data_url ?? null)
          : null;
        emitToUI("webview-favicon-updated", {
          tab_id: getFullId(meta),
          icon_url: known,
          nav_gen: navGeneration,
        });
        // Unknown site: fetch /favicon.ico in parallel with the page load so the icon can
        // appear before the page finishes. The page's own icon always overrides this guess.
        if (!known && origin) {
          const gen = navGeneration;
          void fetchAsDataUrl(`${origin}/favicon.ico`).then((data) => {
            if (!data || wc.isDestroyed() || gen !== navGeneration) return;
            if (faviconStateByWc.get(wcId)?.navGen === gen) return;
            emitToUI("webview-favicon-updated", {
              tab_id: getFullId(meta),
              icon_url: data,
              nav_gen: gen,
            });
          });
        }
      }
      if (mediaStateByView.delete(getFullId(meta))) {
        emitChosenMediaState();
      }
    }
  });

  wc.on("did-navigate", (_ev, url) => {
    handleNav(url);
    if (loadState.loading) {
      advanceLoadStage("committed", 0.42);
    }
  });
  wc.on("did-navigate-in-page", (_ev, url, isMainFrame) => {
    if (isMainFrame) handleNav(url);
  });

  const emitFavicon = (iconUrl: string): void => {
    const meta = viewMeta.get(wc.id) ?? { tabId: initialTabId, pane: initialPane };
    faviconStateByWc.set(wcId, { iconUrl, navGen: navGeneration });
    if (!isForbidden) {
      const origin = originOf(wc.getURL());
      if (origin) knownIconByOrigin.set(origin, iconUrl);
      // Persist so the next visit (even after restart) shows this icon instantly.
      if (/^https?:\/\//i.test(iconUrl) || iconUrl.startsWith("data:image/")) {
        const cached = getCachedFavicon(wc.getURL());
        if (!cached || cached.icon_url !== iconUrl) {
          void resolveSiteLogo(wc.getURL(), iconUrl, undefined, true).catch(() => {});
        }
      }
    }
    emitToUI("webview-favicon-updated", {
      tab_id: getFullId(meta),
      icon_url: iconUrl,
      nav_gen: navGeneration,
    });
  };

  wc.on("page-favicon-updated", (_ev, favicons) => {
    const iconUrl = favicons?.[0];
    if (!iconUrl) return;
    emitFavicon(iconUrl);
  });

  // Safety net: Chromium can skip the favicon event on cross-site navigations (e.g. Drive -> Docs),
  // which left the previous page's icon cleared. If this navigation never reported an icon, read it
  // from the page itself.
  const ensureFavicon = (): void => {
    if (wc.isDestroyed()) return;
    const gen = navGeneration;
    if (faviconStateByWc.get(wcId)?.navGen === gen) return;
    const pageUrl = wc.getURL();
    if (!/^https?:\/\//i.test(pageUrl)) return;
    void wc
      .executeJavaScript(
        `(() => { const l = [...document.querySelectorAll('link[rel~="icon"],link[rel="apple-touch-icon"]')].map(e => e.href).filter(Boolean); return l[0] || ""; })()`
      )
      .then((href: string) => {
        if (wc.isDestroyed() || gen !== navGeneration) return;
        if (faviconStateByWc.get(wcId)?.navGen === gen) return;
        emitFavicon(href || new URL("/favicon.ico", pageUrl).href);
      })
      .catch(() => {});
  };
  wc.on("did-finish-load", () => {
    ensureFavicon();
    setTimeout(ensureFavicon, 1500);
  });

  wc.on("found-in-page", (_ev, result) => {
    const meta = viewMeta.get(wc.id) ?? { tabId: initialTabId, pane: initialPane };
    updateFindOverlayResult(result.activeMatchOrdinal, result.matches);
    emitToUI("webview-find-result", {
      tab_id: getFullId(meta),
      activeMatchOrdinal: result.activeMatchOrdinal,
      matches: result.matches,
      finalUpdate: result.finalUpdate,
    });
  });

  wc.on("enter-html-full-screen", () => {
    const win = getMainWindow();
    if (!win || win.isDestroyed() || !win.contentView.children.includes(view)) return;
    htmlFullscreenView = view;
    layoutActiveViews();
  });

  wc.on("leave-html-full-screen", () => {
    const win = getMainWindow();
    if (!win || win.isDestroyed() || !win.contentView.children.includes(view)) return;
    if (htmlFullscreenView === view) {
      htmlFullscreenView = null;
    }
    layoutActiveViews();
  });

  wc.on("focus", () => {
    hideOmnibarPopup();
    emitToUI("webview-focused", {});
    const meta = viewMeta.get(wc.id) ?? { tabId: initialTabId, pane: initialPane };
    if (meta.pane === "left" || meta.pane === "right") {
      const entry = tabs.get(meta.tabId);
      if (entry) entry.activePane = meta.pane;
      selectExtensionTab(wc);
      emitToUI("webview-split-pane-focused", { tab_id: meta.tabId, pane: meta.pane });
    }
  });

  wc.on("destroyed", () => {
    const meta = viewMeta.get(wcId);
    if (meta && mediaStateByView.delete(getFullId(meta))) {
      emitChosenMediaState();
    }
    try {
      untrackExtensionTab(wc);
    } catch {}
    viewMeta.delete(wcId);
    shortcutTrackedViews.delete(wcId);
    faviconStateByWc.delete(wcId);
    unregisterShieldWebContents(wcId);
  });

  return view;
}

// Chromium signals when any media in the tab starts playing, including media
// inside iframes. Playback position and metadata are pushed from the page
// observer instead of polling executeJavaScript on a timer.
function setupMediaEvents(wc: WebContents, rootTabId: string): void {
  wc.on("media-started-playing", () => {
    lastMediaTabId = rootTabId;
  });
}

function pickMediaEntry(): { rootTabId: string; state: MediaState } | null {
  const entries = Array.from(mediaStateByView.values());
  if (entries.length === 0) return null;

  const inActiveTab = activeTabId
    ? entries.filter((entry) => entry.rootTabId === activeTabId)
    : [];
  const inLastTab = lastMediaTabId
    ? entries.filter((entry) => entry.rootTabId === lastMediaTabId)
    : [];

  return (
    inActiveTab.find((entry) => entry.state.isPlaying) ||
    entries.find((entry) => entry.state.isPlaying) ||
    inLastTab[0] ||
    inActiveTab[0] ||
    entries[0]
  );
}

function emitChosenMediaState(): void {
  const chosen = pickMediaEntry();
  if (!chosen) {
    if (lastEmittedMediaTabId) {
      emitToUI("webview-media-state", {
        tabId: lastEmittedMediaTabId,
        hasMedia: false,
        isPlaying: false,
        currentTime: 0,
        duration: 0,
        volume: 1,
        muted: false,
        title: "",
        artist: "",
      });
      lastEmittedMediaTabId = null;
    }
    return;
  }

  lastEmittedMediaTabId = chosen.rootTabId;
  emitToUI("webview-media-state", { ...chosen.state, tabId: chosen.rootTabId });
}

export function handleMediaState(wcId: number, rawState: unknown): void {
  const meta = viewMeta.get(wcId);
  if (!meta || !rawState || typeof rawState !== "object") return;

  const raw = rawState as Partial<MediaState>;
  const key = getFullId(meta);

  if (!raw.hasMedia) {
    if (mediaStateByView.delete(key)) emitChosenMediaState();
    return;
  }

  const finite = (value: unknown, fallback: number): number =>
    typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : fallback;

  const state: MediaState = {
    hasMedia: true,
    isPlaying: Boolean(raw.isPlaying),
    currentTime: finite(raw.currentTime, 0),
    duration: finite(raw.duration, 0),
    volume: Math.min(1, finite(raw.volume, 1)),
    muted: Boolean(raw.muted),
    title: typeof raw.title === "string" ? raw.title : "",
    artist: typeof raw.artist === "string" ? raw.artist : "",
    artwork: typeof raw.artwork === "string" ? raw.artwork : "",
  };

  mediaStateByView.set(key, { rootTabId: meta.tabId, state });
  if (state.isPlaying) lastMediaTabId = meta.tabId;
  emitChosenMediaState();
}

function ensureSplitDividerView(): WebContentsView {
  if (isLiveView(splitDividerView)) {
    return splitDividerView;
  }
  const divView = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, "splitDividerPreload.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  divView.setBackgroundColor("#141416");
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100%; height: 100%;
      background: #141416;
      display: flex; align-items: center; justify-content: center;
      cursor: col-resize; user-select: none; overflow: hidden;
    }
    #handle {
      width: 4px; height: 36%; min-height: 160px; border-radius: 999px;
      background: #3a3a3e; transition: background 0.15s;
    }
    body:hover #handle, body.dragging #handle {
      background: #f85e2a;
    }
  </style></head><body>
    <div id="handle"></div>
    <script>
      let dragging = false;
      document.body.addEventListener("pointerdown", (e) => {
        dragging = true;
        document.body.classList.add("dragging");
        try { document.body.setPointerCapture(e.pointerId); } catch (_) {}
      });
      document.body.addEventListener("pointermove", (e) => {
        if (!dragging) return;
        window.yoonspaceSplitDivider?.dragToScreenX(e.screenX);
      });
      const stopDrag = () => {
        dragging = false;
        document.body.classList.remove("dragging");
      };
      document.body.addEventListener("pointerup", stopDrag);
      document.body.addEventListener("pointercancel", stopDrag);
      document.body.addEventListener("lostpointercapture", stopDrag);
      document.body.addEventListener("dblclick", () => {
        window.yoonspaceSplitDivider?.resetRatio();
      });
    </script>
  </body></html>`;
  void divView.webContents.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  splitDividerView = divView;
  return divView;
}

function hideSplitDivider(): void {
  const win = getMainWindow();
  if (win && splitDividerView && win.contentView.children.includes(splitDividerView)) {
    try {
      win.contentView.removeChildView(splitDividerView);
    } catch {}
  }
}

function detachAllViews(): void {
  const win = getMainWindow();
  if (!win) return;
  hideSplitDivider();
  for (const entry of tabs.values()) {
    for (const v of [entry.single, entry.left, entry.right]) {
      if (v && win.contentView.children.includes(v)) {
        try {
          win.contentView.removeChildView(v);
        } catch {}
      }
    }
  }
}

function detachInactiveViews(keepTabId: string | null): void {
  const win = getMainWindow();
  if (!win) return;
  for (const [id, entry] of tabs.entries()) {
    if (id === keepTabId) continue;
    for (const v of [entry.single, entry.left, entry.right]) {
      if (v && win.contentView.children.includes(v)) {
        try {
          win.contentView.removeChildView(v);
        } catch {}
      }
    }
  }
}

function ensureChildView(v: WebContentsView): void {
  const win = getMainWindow();
  if (!win) return;
  if (!win.contentView.children.includes(v)) {
    win.contentView.addChildView(v);
  }
}

function layoutActiveViews(): void {
  const win = getMainWindow();
  if (!win || webviewsHidden || dragMode || !activeTabId) return;

  if (htmlFullscreenView && isLiveView(htmlFullscreenView)) {
    hideSplitDivider();
    const ui = getUIView();
    for (const child of [...win.contentView.children]) {
      if (child !== ui && child !== htmlFullscreenView) {
        try {
          win.contentView.removeChildView(child);
        } catch {}
      }
    }
    if (win.contentView.children[win.contentView.children.length - 1] !== htmlFullscreenView) {
      try {
        win.contentView.removeChildView(htmlFullscreenView);
      } catch {}
      win.contentView.addChildView(htmlFullscreenView);
    }
    const b = win.getContentBounds();
    htmlFullscreenView.setBounds({
      x: 0,
      y: 0,
      width: Math.max(100, b.width),
      height: Math.max(100, b.height),
    });
    selectExtensionTab(htmlFullscreenView.webContents);
    return;
  }

  const entry = tabs.get(activeTabId);
  if (!entry) return;

  detachInactiveViews(activeTabId);

  const isWindowFullscreen = isMainWindowFullscreen || win.isFullScreen();
  const winContentBounds = isWindowFullscreen ? win.getContentBounds() : null;
  if (isWindowFullscreen) {
    hideOmnibarPopup();
    closeExtensionPopup();
  }

  const x = isWindowFullscreen ? 0 : Math.round(currentBounds.x);
  const y = isWindowFullscreen ? 0 : Math.round(currentBounds.y);
  const w = Math.max(
    100,
    Math.round(isWindowFullscreen && winContentBounds ? winContentBounds.width : currentBounds.width)
  );
  const h = Math.max(
    100,
    Math.round(isWindowFullscreen && winContentBounds ? winContentBounds.height : currentBounds.height)
  );

  if (!entry.isSplit && entry.single) {
    hideSplitDivider();
    ensureChildView(entry.single);
    entry.single.setBounds({ x, y, width: w, height: h });
    selectExtensionTab(entry.single.webContents);
  } else if (entry.isSplit && entry.left && entry.right) {
    const ratio = Math.max(MIN_SPLIT_RATIO, Math.min(MAX_SPLIT_RATIO, entry.splitRatio));
    const gap = 10;
    const leftW = Math.max(50, Math.round((w - gap) * ratio));
    const rightW = Math.max(50, w - gap - leftW);
    ensureChildView(entry.left);
    ensureChildView(entry.right);
    const divider = ensureSplitDividerView();
    ensureChildView(divider);
    entry.left.setBounds({ x, y, width: leftW, height: h });
    divider.setBounds({ x: x + leftW, y, width: gap, height: h });
    entry.right.setBounds({ x: x + leftW + gap, y, width: rightW, height: h });
    const focusedPane = entry.activePane === "right" ? entry.right : entry.left;
    selectExtensionTab(focusedPane.webContents);
  }

  syncOverlaysToFront(win);
}

export function setMainWindowFullscreen(fullscreen: boolean): void {
  isMainWindowFullscreen = fullscreen;
  if (fullscreen) {
    hideOmnibarPopup();
    closeExtensionPopup();
    closeFindOverlay();
    layoutActiveViews();
    if (!webviewsHidden && !dragMode && activeTabId) {
      const target =
        htmlFullscreenView && isLiveView(htmlFullscreenView)
          ? htmlFullscreenView.webContents
          : getActiveWebContents();
      if (target && !target.isDestroyed()) {
        target.focus();
      }
    }
  } else {
    clearHtmlFullscreen();
  }
}

export function syncFullscreenWebviewBounds(): void {
  const win = getMainWindow();
  if (
    (htmlFullscreenView && isLiveView(htmlFullscreenView)) ||
    isMainWindowFullscreen ||
    (win && !win.isDestroyed() && win.isFullScreen())
  ) {
    layoutActiveViews();
  }
}

export function clearHtmlFullscreen(): void {
  isMainWindowFullscreen = false;
  if (htmlFullscreenView) {
    const prev = htmlFullscreenView;
    htmlFullscreenView = null;
    if (isLiveView(prev)) {
      void prev.webContents
        .executeJavaScript("if (document.fullscreenElement) document.exitFullscreen().catch(() => {});")
        .catch(() => {});
    }
  }
  layoutActiveViews();
}

function destroyView(v?: WebContentsView, force = false): void {
  if (!v) return;
  if (v === htmlFullscreenView) {
    htmlFullscreenView = null;
  }
  const win = getMainWindow();
  if (win) {
    try {
      win.contentView.removeChildView(v);
    } catch {}
  }
  try {
    if (isLiveView(v)) {
      if (force) {
        try {
          v.webContents.stop();
        } catch {}
        v.webContents.close({ waitForBeforeUnload: false });
      } else {
        (v.webContents as unknown as { close?: () => void }).close?.();
      }
    }
  } catch {}
}

export function spawnSingleView(
  url: string,
  bounds: SplitBounds,
  tabId = "single_view",
  zoom?: number | null,
  isForbidden = false
): void {
  currentBounds = bounds;
  webviewsHidden = false;

  const existing = tabs.get(tabId);
  if (existing && !existing.isSplit && existing.single) {
    activeTabId = tabId;
    layoutActiveViews();
    const norm = normalizeUrl(url);
    if (existing.single.webContents.getURL() !== norm) {
      loadTabUrl(existing.single.webContents, norm);
    }
    return;
  }

  detachInactiveViews(tabId);

  if (existing) {
    destroyView(existing.single);
    destroyView(existing.left);
    destroyView(existing.right);
  }

  const z = zoom ?? getDefaultZoom();
  const single = createBrowserView(tabId, "single", z, isForbidden);
  tabs.set(tabId, {
    tabId,
    isSplit: false,
    isForbidden,
    single,
    splitRatio: 0.5,
    zoomSingle: z,
    zoomLeft: z,
    zoomRight: z,
  });
  activeTabId = tabId;
  layoutActiveViews();
  loadTabUrl(single.webContents, url);
}

export function spawnSplit(
  leftUrl: string,
  rightUrl: string,
  bounds: SplitBounds,
  tabId = "split_view",
  leftZoom?: number | null,
  rightZoom?: number | null,
  isForbidden = false
): void {
  currentBounds = bounds;
  webviewsHidden = false;
  detachAllViews();

  const existing = tabs.get(tabId);
  if (existing) {
    destroyView(existing.single);
    destroyView(existing.left);
    destroyView(existing.right);
  }

  const lz = leftZoom ?? getDefaultZoom();
  const rz = rightZoom ?? getDefaultZoom();
  const ratio = splitRatios.get(tabId) ?? bounds.split_ratio ?? 0.5;
  const left = createBrowserView(tabId, "left", lz, isForbidden);
  const right = createBrowserView(tabId, "right", rz, isForbidden);

  tabs.set(tabId, {
    tabId,
    isSplit: true,
    isForbidden,
    left,
    right,
    splitRatio: ratio,
    zoomSingle: lz,
    zoomLeft: lz,
    zoomRight: rz,
  });
  activeTabId = tabId;
  layoutActiveViews();
  loadTabUrl(left.webContents, leftUrl);
  loadTabUrl(right.webContents, rightUrl);
}

export function updateSplitLayout(bounds: SplitBounds): void {
  currentBounds = bounds;
  if (activeTabId) {
    const entry = tabs.get(activeTabId);
    if (entry && bounds.split_ratio !== undefined) {
      entry.splitRatio = Math.max(MIN_SPLIT_RATIO, Math.min(MAX_SPLIT_RATIO, bounds.split_ratio));
    }
  }
  layoutActiveViews();
}

export function handleSplitDragScreenX(screenX: number): void {
  const win = getMainWindow();
  if (!win || !activeTabId) return;
  const entry = tabs.get(activeTabId);
  if (!entry || !entry.isSplit) return;

  const isFs = isMainWindowFullscreen || win.isFullScreen();
  const winBounds = win.getContentBounds();
  const splitLeftScreenX = winBounds.x + (isFs ? 0 : currentBounds.x);
  const totalW = Math.max(100, isFs ? winBounds.width : currentBounds.width);
  const rawRatio = (screenX - splitLeftScreenX) / totalW;
  const clamped = Math.max(MIN_SPLIT_RATIO, Math.min(MAX_SPLIT_RATIO, rawRatio));
  setSplitRatio(activeTabId, clamped);
}

export function resetActiveSplitRatio(): void {
  if (!activeTabId) return;
  setSplitRatio(activeTabId, 0.5);
}

export function setSplitRatio(tabId: string | undefined, ratio: number): void {
  const clamped = Math.max(MIN_SPLIT_RATIO, Math.min(MAX_SPLIT_RATIO, ratio));
  const id = tabId || activeTabId || "split_view";
  splitRatios.set(id, clamped);
  const entry = tabs.get(id);
  if (entry) {
    entry.splitRatio = clamped;
    layoutActiveViews();
    const leftW = Math.round(currentBounds.width * clamped);
    const rightW = Math.round(currentBounds.width - leftW);
    emitToUI("split-ratio-changed", {
      tab_id: id,
      ratio: clamped,
      left_width: leftW,
      right_width: rightW,
    });
  }
}

export function setActiveSplitPane(tabId: string, pane: "left" | "right"): void {
  const entry = tabs.get(tabId);
  if (!entry || !entry.isSplit) return;
  entry.activePane = pane;
  const target = pane === "right" ? entry.right : entry.left;
  if (isLiveView(target)) {
    selectExtensionTab(target.webContents);
  }
}

export function navigateSplit(pane: "left" | "right", url: string): void {
  if (!activeTabId) return;
  const entry = tabs.get(activeTabId);
  if (!entry) return;
  entry.activePane = pane;
  const target = pane === "left" ? entry.left : entry.right;
  if (target) {
    selectExtensionTab(target.webContents);
    loadTabUrl(target.webContents, url);
  }
}

export function navigateTab(tabId: string, url: string): void {
  const entry = tabs.get(tabId) || (activeTabId ? tabs.get(activeTabId) : undefined);
  if (!entry) return;
  const target = entry.single || entry.left;
  if (target) {
    loadTabUrl(target.webContents, url);
  }
}

function getPrimaryWebContents(tabId: string, pane?: string | null): WebContents | null {
  const entry = tabs.get(tabId) || (activeTabId ? tabs.get(activeTabId) : undefined);
  if (!entry) return null;
  if (pane === "left") return entry.left?.webContents ?? null;
  if (pane === "right") return entry.right?.webContents ?? null;
  return (entry.single || entry.left)?.webContents ?? null;
}

export function webviewGoBack(tabId: string): void {
  const wc = getPrimaryWebContents(tabId);
  if (wc && wc.navigationHistory.canGoBack()) {
    wc.navigationHistory.goBack();
  }
}

export function webviewGoForward(tabId: string): void {
  const wc = getPrimaryWebContents(tabId);
  if (wc && wc.navigationHistory.canGoForward()) {
    wc.navigationHistory.goForward();
  }
}

export function webviewReload(tabId: string, hard = false): void {
  const entry = tabs.get(tabId);
  if (!entry) return;
  const doReload = (view?: WebContentsView) => {
    if (!view || !isLiveView(view)) return;
    if (hard) {
      view.webContents.reloadIgnoringCache();
    } else {
      view.webContents.reload();
    }
  };
  doReload(entry.single);
  doReload(entry.left);
  doReload(entry.right);
}

export function webviewStop(tabId: string): void {
  const entry = tabs.get(tabId);
  if (!entry) return;
  const doStop = (view?: WebContentsView) => {
    if (!view || !isLiveView(view)) return;
    view.webContents.stop();
    const state = loadStateByWc.get(view.webContents.id);
    if (state) {
      clearLoadTrickle(state);
      state.loading = false;
      state.stage = "idle";
      state.progress = 0;
    }
    const meta = viewMeta.get(view.webContents.id);
    if (meta) {
      emitToUI("webview-load-progress", {
        tab_id: getFullId(meta),
        progress: 0,
        status: "aborted",
      });
    }
  };
  doStop(entry.single);
  doStop(entry.left);
  doStop(entry.right);
}

export function hideWebviews(): void {
  closeExtensionPopup();
  closeFindOverlay();
  if (htmlFullscreenView) {
    htmlFullscreenView = null;
    const win = getMainWindow();
    if (win && win.isFullScreen()) {
      win.setFullScreen(false);
    }
  }
  webviewsHidden = true;
  detachAllViews();
  if (getMainWindow()?.isFocused()) {
    getUIView()?.webContents.focus();
  }
}

export function setDragMode(active: boolean): void {
  dragMode = active;
  if (active) {
    detachAllViews();
  } else {
    layoutActiveViews();
  }
}

export function showTabView(tabId: string, bounds: SplitBounds): boolean {
  currentBounds = bounds;
  const entry = tabs.get(tabId);
  if (!entry) return false;
  webviewsHidden = false;
  activeTabId = tabId;
  layoutActiveViews();
  syncLoadStateForView(entry.single);
  syncLoadStateForView(entry.left);
  syncLoadStateForView(entry.right);
  return true;
}

export function minimizeSplitPane(
  tabId: string,
  paneToMinimize: "left" | "right",
  minimizedTabId: string,
  bounds: SplitBounds
): boolean {
  const entry = tabs.get(tabId);
  if (!entry || !entry.isSplit || !entry.left || !entry.right) return false;

  const minView = paneToMinimize === "left" ? entry.left : entry.right;
  const keepView = paneToMinimize === "left" ? entry.right : entry.left;
  const minZoom = paneToMinimize === "left" ? entry.zoomLeft : entry.zoomRight;
  const keepZoom = paneToMinimize === "left" ? entry.zoomRight : entry.zoomLeft;

  setViewMeta(minView, minimizedTabId, "single");
  tabs.set(minimizedTabId, {
    tabId: minimizedTabId,
    isSplit: false,
    single: minView,
    splitRatio: 0.5,
    zoomSingle: minZoom,
    zoomLeft: minZoom,
    zoomRight: minZoom,
  });

  setViewMeta(keepView, tabId, "single");
  tabs.set(tabId, {
    tabId,
    isSplit: false,
    single: keepView,
    splitRatio: 0.5,
    zoomSingle: keepZoom,
    zoomLeft: keepZoom,
    zoomRight: keepZoom,
  });

  currentBounds = bounds;
  activeTabId = tabId;
  detachAllViews();
  layoutActiveViews();
  reemitCachedFaviconForView(minView);
  reemitCachedFaviconForView(keepView);
  return true;
}

export function extractViewForPopout(
  tabId: string
): { view: WebContentsView; url: string; title: string; isForbidden: boolean } | null {
  const entry = tabs.get(tabId);
  if (!entry) return null;

  const target = entry.single || entry.left;
  if (!target || !isLiveView(target)) {
    return null;
  }

  const win = getMainWindow();
  if (win) {
    try {
      win.contentView.removeChildView(target);
    } catch {}
  }

  if (target === htmlFullscreenView) {
    htmlFullscreenView = null;
  }
  viewMeta.delete(target.webContents.id);
  for (const [key, media] of mediaStateByView) {
    if (media.rootTabId === tabId) mediaStateByView.delete(key);
  }
  if (lastMediaTabId === tabId) {
    lastMediaTabId = null;
    emitChosenMediaState();
  }

  // If it was a split tab, destroy the secondary right pane cleanly
  if (entry.isSplit && entry.right) {
    destroyView(entry.right, true);
  }
  if (entry.isSplit || activeTabId === tabId) {
    hideSplitDivider();
  }
  tabs.delete(tabId);
  if (activeTabId === tabId) {
    activeTabId = null;
  }

  return {
    view: target,
    url: target.webContents.getURL(),
    title: target.webContents.getTitle(),
    isForbidden: Boolean(entry.isForbidden),
  };
}

export function createPopoutWebView(url: string, isForbidden: boolean): WebContentsView {
  const z = getDefaultZoom();
  const view = createBrowserView(`popout-${Date.now()}`, "single", z, isForbidden);
  viewMeta.delete(view.webContents.id);
  loadTabUrl(view.webContents, url);
  return view;
}

export function reattachViewFromPopout(
  view: WebContentsView,
  tabId: string,
  isForbidden: boolean
): { ok: boolean; zoom: number; faviconUrl?: string } {
  if (!isLiveView(view)) {
    return { ok: false, zoom: getDefaultZoom() };
  }

  const wcId = view.webContents.id;
  const zoom = view.webContents.getZoomFactor() || getDefaultZoom();
  setViewMeta(view, tabId, "single");
  tabs.set(tabId, {
    tabId,
    isSplit: false,
    isForbidden,
    single: view,
    splitRatio: 0.5,
    zoomSingle: zoom,
    zoomLeft: zoom,
    zoomRight: zoom,
  });

  const cachedIcon = faviconStateByWc.get(wcId)?.iconUrl ?? undefined;
  return { ok: true, zoom, faviconUrl: cachedIcon };
}

export function mergeTabsToSplit(
  activeId: string,
  otherTabId: string,
  otherPane: "left" | "right",
  bounds: SplitBounds
): boolean {
  const activeEntry = tabs.get(activeId);
  const otherEntry = tabs.get(otherTabId);
  if (!activeEntry?.single || !otherEntry?.single) return false;

  const leftView = otherPane === "left" ? otherEntry.single : activeEntry.single;
  const rightView = otherPane === "left" ? activeEntry.single : otherEntry.single;
  const lz = otherPane === "left" ? otherEntry.zoomSingle : activeEntry.zoomSingle;
  const rz = otherPane === "left" ? activeEntry.zoomSingle : otherEntry.zoomSingle;

  tabs.delete(otherTabId);
  setViewMeta(leftView, activeId, "left");
  setViewMeta(rightView, activeId, "right");
  tabs.set(activeId, {
    tabId: activeId,
    isSplit: true,
    left: leftView,
    right: rightView,
    splitRatio: splitRatios.get(activeId) ?? bounds.split_ratio ?? 0.5,
    zoomSingle: lz,
    zoomLeft: lz,
    zoomRight: rz,
  });

  currentBounds = bounds;
  activeTabId = activeId;
  detachAllViews();
  layoutActiveViews();
  reemitCachedFaviconForView(leftView);
  reemitCachedFaviconForView(rightView);
  return true;
}

export function closeTab(tabId: string): void {
  const entry = tabs.get(tabId);
  if (!entry) return;
  if (entry.isSplit || activeTabId === tabId) {
    hideSplitDivider();
  }
  const hadMedia =
    lastMediaTabId === tabId ||
    Array.from(mediaStateByView.values()).some((media) => media.rootTabId === tabId);
  for (const [key, media] of mediaStateByView) {
    if (media.rootTabId === tabId) mediaStateByView.delete(key);
  }
  destroyView(entry.single);
  destroyView(entry.left);
  destroyView(entry.right);
  tabs.delete(tabId);
  if (activeTabId === tabId) {
    activeTabId = null;
    if (getMainWindow()?.isFocused()) {
      getUIView()?.webContents.focus();
    }
  }
  if (hadMedia) {
    if (lastMediaTabId === tabId) lastMediaTabId = null;
    emitChosenMediaState();
  }
}

export function closeForbiddenTabs(): void {
  const forbiddenIds: string[] = [];
  for (const [id, entry] of tabs.entries()) {
    if (entry.isForbidden) {
      forbiddenIds.push(id);
    }
  }
  for (const id of forbiddenIds) {
    closeTab(id);
  }
}

export function closeAllTabs(): void {
  const allIds = Array.from(tabs.keys());
  for (const id of allIds) {
    closeTab(id);
  }
}

export function killAllTabs(): void {
  hideSplitDivider();
  const hadMedia = lastMediaTabId !== null || mediaStateByView.size > 0;
  for (const entry of tabs.values()) {
    if (entry.single && isLiveView(entry.single)) viewMeta.delete(entry.single.webContents.id);
    if (entry.left && isLiveView(entry.left)) viewMeta.delete(entry.left.webContents.id);
    if (entry.right && isLiveView(entry.right)) viewMeta.delete(entry.right.webContents.id);
    destroyView(entry.single, true);
    destroyView(entry.left, true);
    destroyView(entry.right, true);
  }
  tabs.clear();
  mediaStateByView.clear();
  lastMediaTabId = null;
  activeTabId = null;
  if (getMainWindow()?.isFocused()) {
    getUIView()?.webContents.focus();
  }
  if (hadMedia) {
    emitChosenMediaState();
  }
}

export function handleWebviewWheelZoom(webContentsId: number, deltaY: number): void {
  const meta = viewMeta.get(webContentsId);
  if (!meta) return;
  const paneArg = meta.pane === "single" ? null : meta.pane;
  if (deltaY < 0) {
    webviewZoomIn(meta.tabId, paneArg);
  } else if (deltaY > 0) {
    webviewZoomOut(meta.tabId, paneArg);
  }
}

export function setWebviewZoom(tabId: string, pane: string | null, zoom: number): number {
  const clamped = Math.max(0.25, Math.min(3.0, Math.round(zoom * 100) / 100));
  const entry = tabs.get(tabId);
  if (!entry) return clamped;
  const wc = getPrimaryWebContents(tabId, pane);
  if (wc) wc.setZoomFactor(clamped);
  if (pane === "left") entry.zoomLeft = clamped;
  else if (pane === "right") entry.zoomRight = clamped;
  else entry.zoomSingle = clamped;

  emitToUI("webview-zoom-changed", {
    tab_id: tabId,
    pane: pane ?? undefined,
    zoom: clamped,
  });
  return clamped;
}

export function getWebviewZoom(tabId: string, pane: string | null): number {
  const wc = getPrimaryWebContents(tabId, pane);
  return wc ? Math.round(wc.getZoomFactor() * 100) / 100 : 1.0;
}

export function webviewZoomIn(tabId: string, pane: string | null): number {
  return setWebviewZoom(tabId, pane, getWebviewZoom(tabId, pane) + 0.1);
}

export function webviewZoomOut(tabId: string, pane: string | null): number {
  return setWebviewZoom(tabId, pane, getWebviewZoom(tabId, pane) - 0.1);
}

export function webviewZoomReset(tabId: string, pane: string | null): number {
  return setWebviewZoom(tabId, pane, 1.0);
}

export function webviewFindInPage(
  tabId: string,
  text: string,
  options?: { forward?: boolean; findNext?: boolean; matchCase?: boolean },
  pane?: string | null
): void {
  const entry = tabs.get(tabId);
  if (!entry) return;
  const view =
    pane === "left"
      ? entry.left
      : pane === "right"
        ? entry.right
        : entry.single ?? entry.left;
  if (!view || view.webContents.isDestroyed()) return;
  if (!text) {
    view.webContents.stopFindInPage("clearSelection");
    return;
  }
  view.webContents.findInPage(text, {
    forward: options?.forward ?? true,
    findNext: options?.findNext ?? false,
    matchCase: options?.matchCase ?? false,
  });
}

export function webviewStopFindInPage(tabId: string, pane?: string | null): void {
  const entry = tabs.get(tabId);
  if (!entry) return;
  const view =
    pane === "left"
      ? entry.left
      : pane === "right"
        ? entry.right
        : entry.single ?? entry.left;
  if (!view || view.webContents.isDestroyed()) return;
  view.webContents.stopFindInPage("clearSelection");
}

export function webviewMediaCommand(
  tabId: string | null,
  command: string,
  value?: number | null
): void {
  const id = tabId || lastMediaTabId || activeTabId;
  if (!id) return;
  const entry = tabs.get(id);
  if (!entry) return;
  const targets = [entry.single, entry.left, entry.right]
    .filter(isLiveView)
    .map((v) => v.webContents);

  const script = `(function() {
    const cmd = ${JSON.stringify(command)};
    const val = ${JSON.stringify(value ?? null)};
    const list = Array.from(document.querySelectorAll("video, audio"));
    const m = list.find((el) => !el.paused) || list[0];
    if (cmd === "volume" && typeof val === "number") {
      const norm = val > 1 ? val / 100 : val;
      if (window.__YOONSPACE_SET_VOLUME__) window.__YOONSPACE_SET_VOLUME__(norm);
      return;
    }
    if (cmd === "pip") {
      const vids = Array.from(document.querySelectorAll("video"));
      const v = vids.find((el) => !el.paused) || vids[0];
      if (!v) return;
      if (document.pictureInPictureElement) {
        void document.exitPictureInPicture();
      } else if (typeof v.requestPictureInPicture === "function") {
        void v.requestPictureInPicture();
      }
      return;
    }
    if (!m) return;
    if (cmd === "play_pause") { if (m.paused) m.play(); else m.pause(); }
    else if (cmd === "play") m.play();
    else if (cmd === "pause") m.pause();
    else if (cmd === "mute") m.muted = !m.muted;
    else if (cmd === "seek" && typeof val === "number") {
      const targetTime = (val <= 1 && Number.isFinite(m.duration) && m.duration > 0)
        ? m.duration * val
        : val;
      m.currentTime = Math.max(0, targetTime);
    }
    else if (cmd === "next") m.currentTime = Math.min(m.duration || 0, (m.currentTime || 0) + 10);
    else if (cmd === "prev") m.currentTime = Math.max(0, (m.currentTime || 0) - 10);
  })();`;

  for (const wc of targets) {
    void wc.executeJavaScript(script, command === "pip").catch(() => {});
  }
}

export interface WebviewShortcutInput {
  key?: string;
  ctrl?: boolean;
  alt?: boolean;
  shift?: boolean;
}

export function handleWebviewShortcut(wc: WebContents, input: WebviewShortcutInput): void {
  if (!wc || wc.isDestroyed() || !shortcutTrackedViews.has(wc.id)) return;
  if (!input || typeof input !== "object") return;
  const key = String(input.key || "").toLowerCase();
  const ctrl = Boolean(input.ctrl);
  const alt = Boolean(input.alt);
  const shift = Boolean(input.shift);
  if (!key) return;

  if (!ctrl && !alt && !shift && key === "f11") {
    const win = getPopoutWindowForWebContents(wc.id) ?? getMainWindow();
    if (win && !win.isDestroyed()) win.setFullScreen(!win.isFullScreen());
  } else if (
    (!ctrl && !alt && !shift && key === "f12") ||
    (ctrl && shift && !alt && key === "i")
  ) {
    if (wc.isDevToolsOpened()) wc.closeDevTools();
    else wc.openDevTools({ mode: "detach" });
  } else if ((!ctrl && !alt && key === "f5") || (ctrl && !alt && key === "r")) {
    if (shift) wc.reloadIgnoringCache();
    else wc.reload();
  } else if (alt && !ctrl && !shift && key === "arrowleft") {
    if (wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
  } else if (alt && !ctrl && !shift && key === "arrowright") {
    if (wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
  } else if (ctrl && (key === "+" || key === "=")) {
    const meta = viewMeta.get(wc.id);
    if (meta) webviewZoomIn(meta.tabId, meta.pane === "single" ? null : meta.pane);
  } else if (ctrl && (key === "-" || key === "_")) {
    const meta = viewMeta.get(wc.id);
    if (meta) webviewZoomOut(meta.tabId, meta.pane === "single" ? null : meta.pane);
  } else if (ctrl && key === "0") {
    const meta = viewMeta.get(wc.id);
    if (meta) webviewZoomReset(meta.tabId, meta.pane === "single" ? null : meta.pane);
  } else if (
    ctrl &&
    (key === "l" ||
      key === "t" ||
      key === "w" ||
      key === "d" ||
      key === "h" ||
      key === "b" ||
      key === "f" ||
      key === ",")
  ) {
    const popoutWin = getPopoutWindowForWebContents(wc.id);
    if (popoutWin) {
      if (key === "l") {
        focusPopoutUrlBar(wc.id);
      } else if (key === "w") {
        if (!popoutWin.isDestroyed()) popoutWin.close();
      }
      return;
    }
    if (key !== "w" && key !== "b") {
      getUIView()?.webContents.focus();
    }
    emitToUI("webview-shortcut", { key: input.key });
  }
}

export function getActiveWebContents(): WebContents | null {
  if (!activeTabId || webviewsHidden) return null;
  return getPrimaryWebContents(activeTabId);
}

// ---------- DeepSeek tab reading ----------

export interface ExtractedTabContent {
  tab_id: string;
  title: string;
  url: string;
  content: string;
  chars: number;
  error?: string;
}

export function listOpenTabsForDeepSeek(): DeepSeekTabInfo[] {
  const result: DeepSeekTabInfo[] = [];
  for (const entry of tabs.values()) {
    const singleWc =
      entry.single && isLiveView(entry.single) ? entry.single.webContents : null;
    const leftWc = entry.left && isLiveView(entry.left) ? entry.left.webContents : null;
    const rightWc = entry.right && isLiveView(entry.right) ? entry.right.webContents : null;

    if (!singleWc && !leftWc && !rightWc) continue;

    let title = "";
    let url = "";
    try {
      if (entry.isSplit) {
        const activeWc = entry.activePane === "right" ? rightWc || leftWc : leftWc || rightWc;
        title = activeWc?.getTitle() || "";
        url = activeWc?.getURL() || "";
      } else if (singleWc) {
        title = singleWc.getTitle() || "";
        url = singleWc.getURL() || "";
      }
    } catch {
      // tab may be navigating or destroying
    }

    result.push({
      id: entry.tabId,
      title: title || url || "Untitled tab",
      url,
      is_split: entry.isSplit,
      active: entry.tabId === activeTabId,
    });
  }
  // Active tab first so it is the default context source.
  result.sort((a, b) => Number(b.active) - Number(a.active));
  return result;
}

function extractPageForDeepSeek(maxChars: number): {
  title: string;
  url: string;
  description: string;
  selection: string;
  metadata: string;
  structured: string;
  text: string;
} {
  const MAX_NODES = 80000;
  let visited = 0;

  const resolveUrl = (raw: string | null | undefined): string => {
    if (!raw) return "";
    const value = String(raw).trim();
    if (!value) return "";
    if (/^(data:|javascript:|blob:|about:)/i.test(value)) return "";
    try {
      return new URL(value, location.href).href;
    } catch {
      return value;
    }
  };

  const normalizeText = (value: string): string =>
    String(value || "")
      .replace(/\r/g, "")
      .replace(/[ \t\f\v]+/g, " ")
      .replace(/ *\n */g, "\n")
      .trim();

  interface RenderCtx {
    listDepth?: number;
  }

  function renderChildren(node: Node, ctx: RenderCtx): string {
    let out = "";
    const children = node.childNodes;
    for (let i = 0; i < children.length; i++) out += renderNode(children[i], ctx);
    return out;
  }

  function renderLightAndShadow(el: HTMLElement, ctx: RenderCtx): string {
    let out = renderChildren(el, ctx);
    try {
      const shadow = (el as HTMLElement & { shadowRoot?: ShadowRoot | null }).shadowRoot;
      if (shadow) out += "\n" + renderChildren(shadow, ctx);
    } catch (_) {}
    return out;
  }

  function renderNode(node: Node, ctx: RenderCtx): string {
    if (!node) return "";
    if (node.nodeType === 3) {
      const raw = node.nodeValue || "";
      if (!raw.trim()) return " ";
      return raw.replace(/\s+/g, " ");
    }
    if (node.nodeType !== 1) return "";
    if (++visited > MAX_NODES) return "";

    const el = node as HTMLElement;
    const tag = el.tagName;
    if (
      tag === "SCRIPT" ||
      tag === "STYLE" ||
      tag === "NOSCRIPT" ||
      tag === "TEMPLATE" ||
      tag === "META" ||
      tag === "LINK" ||
      tag === "BASE" ||
      tag === "SOURCE" ||
      tag === "TRACK" ||
      tag === "SLOT"
    ) {
      return "";
    }
    if (el.hasAttribute("hidden")) return "";
    if (el.getAttribute("aria-hidden") === "true") return "";
    try {
      const st = el.style;
      if (st && (st.display === "none" || st.visibility === "hidden")) return "";
    } catch (_) {}

    if (tag === "BR") return "\n";
    if (tag === "HR") return "\n\n---\n\n";

    if (tag === "SVG") {
      const titleEl = el.querySelector("title, desc");
      const label = titleEl ? normalizeText(titleEl.textContent || "") : "";
      return label ? `\n[Graphic: ${label}]\n` : "";
    }
    if (tag === "CANVAS") {
      const fallback = normalizeText(el.textContent || "");
      return fallback ? `\n${fallback}\n` : "";
    }

    if (tag === "IMG") {
      const alt = normalizeText(
        el.getAttribute("alt") ||
          el.getAttribute("title") ||
          el.getAttribute("aria-label") ||
          ""
      );
      let src = el.getAttribute("src") || el.getAttribute("data-src") || "";
      try {
        const current = (el as HTMLImageElement).currentSrc;
        if (current) src = current;
      } catch (_) {}
      const resolved = resolveUrl(src);
      if (!alt && !resolved) return "";
      return `\n![${alt}]${resolved ? `(${resolved})` : ""}\n`;
    }

    if (tag === "PRE") {
      const code = String(el.textContent || "")
        .replace(/\r/g, "")
        .replace(/\n+$/, "");
      if (!code.trim()) return "";
      const codeEl = el.querySelector("code");
      const cls = `${codeEl ? codeEl.className : ""} ${el.className || ""} ${el.getAttribute("data-language") || ""}`;
      const langMatch = /(?:language|lang)-([a-z0-9_+-]+)/i.exec(cls);
      const lang = langMatch ? langMatch[1] : "";
      const fence = code.includes("```") ? "~~~" : "```";
      return `\n\n${fence}${lang}\n${code}\n${fence}\n\n`;
    }

    if (tag === "CODE" || tag === "KBD" || tag === "SAMP") {
      const code = normalizeText(el.textContent || "");
      return code ? ` \`${code}\` ` : "";
    }

    if (tag === "TABLE") {
      const rows = Array.from(el.querySelectorAll("tr")).slice(0, 400);
      const lines: string[] = [];
      let firstRow = true;
      for (const row of rows) {
        const cells = Array.from(row.children).filter(
          (c) => c.tagName === "TD" || c.tagName === "TH"
        );
        if (cells.length === 0) continue;
        const vals = cells.map((c) =>
          normalizeText(renderChildren(c, { ...ctx }))
            .replace(/\n+/g, " ")
            .replace(/\|/g, "\\|")
        );
        lines.push("| " + vals.join(" | ") + " |");
        if (firstRow) {
          lines.push("| " + vals.map(() => "---").join(" | ") + " |");
          firstRow = false;
        }
      }
      if (lines.length === 0) {
        const fallback = normalizeText(el.textContent || "");
        return fallback ? `\n\n${fallback}\n\n` : "";
      }
      const caption = el.querySelector("caption");
      const captionText = caption ? normalizeText(caption.textContent || "") : "";
      return `\n\n${captionText ? `**${captionText}**\n` : ""}${lines.join("\n")}\n\n`;
    }

    if (tag === "UL" || tag === "OL") {
      const depth = ctx.listDepth || 0;
      const items = Array.from(el.children).filter((c) => c.tagName === "LI");
      if (items.length === 0) {
        const inner = renderLightAndShadow(el, ctx).trim();
        return inner ? `\n\n${inner}\n\n` : "";
      }
      const lines = items.map((li, idx) => {
        const content = renderChildren(li, { ...ctx, listDepth: depth + 1 }).trim();
        const prefix = tag === "OL" ? `${idx + 1}. ` : "- ";
        const indent = "  ".repeat(depth);
        return indent + prefix + content.replace(/\n/g, "\n" + "  ".repeat(depth + 1));
      });
      return `\n\n${lines.join("\n")}\n\n`;
    }

    if (tag === "LI") {
      const content = renderChildren(el, ctx).trim();
      return content ? `\n- ${content}\n` : "";
    }

    if (tag === "A") {
      const href = resolveUrl(el.getAttribute("href"));
      let label = normalizeText(renderChildren(el, ctx));
      if (!label) {
        label = normalizeText(
          el.getAttribute("aria-label") || el.getAttribute("title") || ""
        );
      }
      if (!href) return label ? ` ${label} ` : "";
      if (!label) return ` ${href} `;
      if (label === href) return ` ${href} `;
      return ` [${label.replace(/\]/g, "\\]")}](${href}) `;
    }

    const headingMatch = /^H([1-6])$/.exec(tag);
    if (headingMatch) {
      const text = normalizeText(renderChildren(el, ctx));
      if (!text) return "";
      return `\n\n${"#".repeat(Number(headingMatch[1]))} ${text}\n\n`;
    }

    if (tag === "BLOCKQUOTE") {
      const inner = renderChildren(el, ctx).trim();
      if (!inner) return "";
      const quoted = inner
        .split("\n")
        .map((line) => `> ${line}`)
        .join("\n");
      return `\n\n${quoted}\n\n`;
    }

    if (tag === "DETAILS") {
      const inner = renderChildren(el, ctx).trim();
      return inner ? `\n\n${inner}\n\n` : "";
    }

    if (tag === "SUMMARY") {
      const text = normalizeText(renderChildren(el, ctx));
      return text ? `\n**${text}**\n` : "";
    }

    if (tag === "DT") {
      const text = normalizeText(renderChildren(el, ctx));
      return text ? `\n**${text}**\n` : "";
    }

    if (tag === "DD") {
      const inner = renderLightAndShadow(el, ctx).trim();
      return inner ? `\n${inner}\n` : "";
    }

    if (tag === "FIGCAPTION") {
      const text = normalizeText(renderChildren(el, ctx));
      return text ? `\n_${text}_\n` : "";
    }

    if (tag === "INPUT") {
      const type = String(el.getAttribute("type") || "text").toLowerCase();
      if (type === "hidden") return "";
      const label = normalizeText(
        el.getAttribute("aria-label") ||
          el.getAttribute("placeholder") ||
          el.getAttribute("title") ||
          el.getAttribute("name") ||
          ""
      );
      if (type === "checkbox" || type === "radio") {
        const checked =
          Boolean((el as HTMLInputElement).checked) || el.hasAttribute("checked");
        return `\n[Input ${type}${label ? `: ${label}` : ""}${checked ? " (checked)" : ""}]\n`;
      }
      let value = "";
      if (type !== "password") {
        value = normalizeText(
          String((el as HTMLInputElement).value || el.getAttribute("value") || "")
        ).slice(0, 2000);
      }
      const description = [type, label].filter(Boolean).join(", ");
      return `\n[Input ${description}${value ? ` = ${value}` : ""}]\n`;
    }

    if (tag === "TEXTAREA") {
      const label = normalizeText(
        el.getAttribute("aria-label") ||
          el.getAttribute("placeholder") ||
          el.getAttribute("title") ||
          el.getAttribute("name") ||
          ""
      );
      const value = normalizeText(
        String((el as HTMLTextAreaElement).value || el.textContent || "")
      ).slice(0, 4000);
      return `\n[Textarea${label ? `: ${label}` : ""}${value ? ` = ${value}` : ""}]\n`;
    }

    if (tag === "SELECT") {
      const label = normalizeText(
        el.getAttribute("aria-label") ||
          el.getAttribute("title") ||
          el.getAttribute("name") ||
          ""
      );
      const options = Array.from(el.querySelectorAll("option"))
        .slice(0, 300)
        .map((o) => normalizeText(o.textContent || ""))
        .filter(Boolean);
      return `\n[Select${label ? `: ${label}` : ""}${options.length ? `: ${options.join(" / ")}` : ""}]\n`;
    }

    if (tag === "BUTTON" || el.getAttribute("role") === "button") {
      const text = normalizeText(
        renderChildren(el, ctx) ||
          el.getAttribute("aria-label") ||
          el.getAttribute("title") ||
          ""
      );
      return text ? `\n[Button: ${text}]\n` : "";
    }

    if (tag === "IFRAME") {
      const src = resolveUrl(el.getAttribute("src"));
      const title = normalizeText(
        el.getAttribute("title") || el.getAttribute("name") || ""
      );
      const fallback = normalizeText(el.textContent || "");
      return `\n\n[Embedded frame${title ? `: ${title}` : ""}${src ? ` (${src})` : ""}]${fallback ? `\n${fallback}` : ""}\n\n`;
    }

    if (tag === "VIDEO" || tag === "AUDIO") {
      const title = normalizeText(
        el.getAttribute("title") || el.getAttribute("aria-label") || ""
      );
      const sourceEl = el.querySelector("source");
      const mediaSrc = resolveUrl(
        el.getAttribute("src") || (sourceEl ? sourceEl.getAttribute("src") : "")
      );
      const poster = resolveUrl(el.getAttribute("poster"));
      const inner = renderChildren(el, ctx).trim();
      const bits = [tag.toLowerCase()];
      if (title) bits.push(title);
      if (mediaSrc) bits.push(mediaSrc);
      if (poster) bits.push(`poster: ${poster}`);
      return `\n\n[${bits.join(" - ")}]${inner ? `\n${inner}` : ""}\n\n`;
    }

    const blockTags = new Set([
      "ADDRESS",
      "ARTICLE",
      "ASIDE",
      "BODY",
      "DIALOG",
      "DIV",
      "FIELDSET",
      "FIGURE",
      "FOOTER",
      "FORM",
      "HEADER",
      "HTML",
      "MAIN",
      "NAV",
      "P",
      "SECTION",
    ]);
    if (blockTags.has(tag)) {
      const inner = renderLightAndShadow(el, ctx).trim();
      return inner ? `\n\n${inner}\n\n` : "";
    }

    return renderLightAndShadow(el, ctx);
  }

  const descriptionEl = document.querySelector(
    'meta[name="description"], meta[property="og:description"], meta[name="twitter:description"]'
  );
  const description = descriptionEl
    ? normalizeText(descriptionEl.getAttribute("content") || "")
    : "";
  const selection = String(window.getSelection ? window.getSelection() : "")
    .trim()
    .slice(0, 10000);

  const metaLines: string[] = [];
  const seenMeta = new Set<string>();
  const pushMeta = (key: string, value: string): void => {
    const k = String(key || "").trim();
    const v = normalizeText(value || "").slice(0, 1200);
    if (!k || !v) return;
    const id = `${k}\u0000${v}`;
    if (seenMeta.has(id)) return;
    seenMeta.add(id);
    metaLines.push(`${k}: ${v}`);
  };

  try {
    const htmlEl = document.documentElement;
    const lang = htmlEl.getAttribute("lang");
    if (lang) pushMeta("lang", lang);
    const dir = htmlEl.getAttribute("dir");
    if (dir) pushMeta("dir", dir);
    const canonical = document.querySelector('link[rel="canonical"]');
    const canonicalHref = canonical ? resolveUrl(canonical.getAttribute("href")) : "";
    if (canonicalHref) pushMeta("canonical", canonicalHref);
    const metaAllow = /^(keywords|author|robots|og:|twitter:|article:|product:|book:|profile:|music:|video:|fb:|al:|citation_)/i;
    document.querySelectorAll("meta").forEach((m) => {
      const key = (
        m.getAttribute("property") ||
        m.getAttribute("name") ||
        m.getAttribute("itemprop") ||
        ""
      ).trim();
      const content = (m.getAttribute("content") || "").trim();
      if (!key || !content || !metaAllow.test(key)) return;
      if (/description$/i.test(key)) return;
      pushMeta(key, content);
    });
  } catch (_) {}

  const structuredParts: string[] = [];
  let structuredLength = 0;
  try {
    document.querySelectorAll('script[type="application/ld+json"]').forEach((s) => {
      if (structuredLength >= 12000) return;
      const raw = String(s.textContent || "").trim();
      if (!raw) return;
      const chunk = raw.slice(0, 12000 - structuredLength);
      structuredParts.push(chunk);
      structuredLength += chunk.length;
    });
  } catch (_) {}

  let text = "";
  try {
    const root: Node = document.body || document.documentElement;
    if (root) text = renderNode(root, {});
  } catch (_) {}

  text = String(text || "")
    .replace(/\u00a0/g, " ")
    .replace(/\r/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  const limit = Math.max(1000, Math.floor(maxChars));
  if (text.length > limit) {
    let cut = text.lastIndexOf("\n", limit);
    if (cut < limit * 0.85) cut = limit;
    text = text.slice(0, cut).trimEnd() + "\n...[truncated]";
  }

  return {
    title: document.title || "",
    url: location.href || "",
    description,
    selection,
    metadata: metaLines.join("\n"),
    structured: structuredParts.join("\n"),
    text,
  };
}

function buildTabExtractionScript(maxChars: number): string {
  return `(${extractPageForDeepSeek.toString()})(${Math.max(500, Math.floor(maxChars))})`;
}

function executeWithTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Timed out reading page")), timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

interface RawTabExtraction {
  title?: string;
  url?: string;
  description?: string;
  selection?: string;
  metadata?: string;
  structured?: string;
  text?: string;
  error?: string;
}

async function extractPaneText(
  wc: WebContents | null,
  maxChars: number
): Promise<RawTabExtraction | null> {
  if (!wc || wc.isDestroyed()) return null;
  let url = "";
  try {
    url = wc.getURL();
  } catch {
    return null;
  }
  if (!url || url === "about:blank" || url.startsWith("devtools:") || url.startsWith("chrome:")) {
    return null;
  }
  try {
    const result = await executeWithTimeout(
      wc.executeJavaScript(buildTabExtractionScript(maxChars), false) as Promise<RawTabExtraction>,
      12000
    );
    if (!result || typeof result !== "object") return null;

    // Also collect readable content from embedded frames (same-origin and cross-origin)
    // since many sites render key content inside iframes.
    const frameParts: string[] = [];
    try {
      const mainFrame = wc.mainFrame;
      const frameList: Electron.WebFrameMain[] =
        mainFrame && !mainFrame.isDestroyed() ? mainFrame.framesInSubtree : [];
      const frameBudget = Math.min(14000, Math.max(2000, Math.floor(maxChars / 4)));
      const candidates = frameList
        .filter((frame) => frame && frame !== mainFrame)
        .slice(0, 8);
      const extractedFrames = await Promise.all(
        candidates.map(async (frame) => {
          try {
            if (frame.isDestroyed()) return "";
            let frameUrl = "";
            try {
              frameUrl = frame.url || "";
            } catch {}
            const frameResult = await executeWithTimeout(
              frame.executeJavaScript(
                buildTabExtractionScript(frameBudget),
                false
              ) as Promise<RawTabExtraction>,
              3500
            );
            if (!frameResult || typeof frameResult !== "object") return "";
            const frameText = [
              frameResult.selection ? `User selection: ${frameResult.selection}` : "",
              frameResult.text || "",
            ]
              .filter(Boolean)
              .join("\n")
              .trim();
            if (!frameText) return "";
            const label = frameResult.title || frameUrl || "frame";
            const resolvedUrl = frameResult.url || frameUrl;
            return `--- Embedded frame: ${label}${resolvedUrl ? ` (${resolvedUrl})` : ""} ---\n${frameText}`;
          } catch {
            return "";
          }
        })
      );
      for (const part of extractedFrames) {
        if (part) frameParts.push(part);
      }
    } catch {}

    if (frameParts.length > 0) {
      result.text = [result.text || "", ...frameParts].filter(Boolean).join("\n\n");
    }
    return result;
  } catch (err) {
    let title = "";
    try {
      title = wc.getTitle();
    } catch {}
    return { title, url, text: "", error: err instanceof Error ? err.message : String(err) };
  }
}

export async function extractTabContent(
  tabId: string,
  maxChars = 24000
): Promise<ExtractedTabContent> {
  const entry = tabs.get(tabId);
  if (!entry) {
    return {
      tab_id: tabId,
      title: "",
      url: "",
      content: "",
      chars: 0,
      error: "Tab is no longer open",
    };
  }

  const singleWc =
    entry.single && isLiveView(entry.single) ? entry.single.webContents : null;
  const leftWc = entry.left && isLiveView(entry.left) ? entry.left.webContents : null;
  const rightWc = entry.right && isLiveView(entry.right) ? entry.right.webContents : null;
  const activeSplitWc =
    entry.activePane === "right" ? rightWc || leftWc : leftWc || rightWc;

  const panes: Array<{ wc: WebContents | null; label: string }> = entry.isSplit
    ? [{ wc: activeSplitWc, label: "" }]
    : [{ wc: singleWc, label: "" }];

  const perPaneLimit = maxChars;
  const parts: string[] = [];
  const titles: string[] = [];
  let url = "";
  let error: string | undefined;

  for (const pane of panes) {
    const extracted = await extractPaneText(pane.wc, perPaneLimit);
    if (!extracted) continue;
    if (extracted.title) titles.push(extracted.title);
    if (!url && extracted.url) url = extracted.url;
    if (extracted.error && !error) error = extracted.error;

    const segments: string[] = [];
    if (extracted.title) segments.push(`Title: ${extracted.title}`);
    if (extracted.url) segments.push(`URL: ${extracted.url}`);
    if (extracted.description) segments.push(`Description: ${extracted.description}`);
    if (extracted.selection) segments.push(`User selection: ${extracted.selection}`);
    if (extracted.metadata) segments.push(`Page metadata:\n${extracted.metadata}`);
    if (extracted.structured) segments.push(`Structured data:\n${extracted.structured}`);
    if (extracted.text) segments.push(`Content:\n${extracted.text}`);

    if (segments.length > 0) {
      parts.push(`${pane.label ? `${pane.label}\n` : ""}${segments.join("\n")}`);
    }
  }

  const content = parts.join("\n\n").slice(0, maxChars);
  if (!content && !error) {
    error = "Page content is empty or not readable";
  }
  return {
    tab_id: tabId,
    title: titles.join(" | "),
    url,
    content,
    chars: content.length,
    ...(error && !content ? { error } : {}),
  };
}

export function getCurrentWebviewBounds(): SplitBounds {
  return { ...currentBounds };
}
