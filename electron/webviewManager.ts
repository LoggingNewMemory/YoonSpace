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
import type { SplitBounds } from "../src/types";
import {
  closeExtensionPopup,
  getExtensionContextMenuItems,
  selectExtensionTab,
  trackExtensionTab,
  untrackExtensionTab,
} from "./extensions";
import {
  checkShieldUrl,
  isAggressiveSandboxEnabled,
  isUpgradeHttpsEnabled,
  recordShieldBlock,
  registerShieldWebContents,
  unregisterShieldWebContents,
} from "./shield";
import {
  emitToUI,
  FIREFOX_AUTH_UA,
  getCleanChromeUa,
  getMainWindow,
  getUIView,
  isGoogleAuthUrl,
} from "./state";
import {
  fetchAsDataUrl,
  getSavedMediaVolume,
  loadConfig,
  saveFaviconToCache,
} from "./storage";

const MIN_SPLIT_RATIO = 0.3;
const MAX_SPLIT_RATIO = 0.7;

interface TabEntry {
  tabId: string;
  isSplit: boolean;
  single?: WebContentsView;
  left?: WebContentsView;
  right?: WebContentsView;
  splitRatio: number;
  zoomSingle: number;
  zoomLeft: number;
  zoomRight: number;
  lastActiveAt: number;
  suspended?: boolean;
  suspendedSingleUrl?: string;
  suspendedLeftUrl?: string;
  suspendedRightUrl?: string;
}

interface ViewMeta {
  tabId: string;
  pane: "single" | "left" | "right";
}

const tabs = new Map<string, TabEntry>();
const splitRatios = new Map<string, number>();
const viewMeta = new Map<number, ViewMeta>();
let activeTabId: string | null = null;
let lastMediaTabId: string | null = null;
let splitDividerView: WebContentsView | null = null;
let currentBounds: SplitBounds = { x: 0, y: 100, width: 1280, height: 740, split_ratio: 0.5 };
let webviewsHidden = false;
let dragMode = false;

function getFullId(meta: ViewMeta): string {
  return meta.pane === "single" ? meta.tabId : `${meta.tabId}_${meta.pane}`;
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
      !trimmed.startsWith("http://127.0.0.1")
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

function getMediaObserverScript(tabId: string): string {
  const targetVol = (getSavedMediaVolume() / 100).toFixed(4);
  return `(function() {
    if (window.__YOONSPACE_MEDIA_OBSERVER__) return;
    window.__YOONSPACE_MEDIA_OBSERVER__ = true;
    const TAB_ID = ${JSON.stringify(tabId)};
    window.__YOONSPACE_TARGET_VOLUME__ = ${targetVol};
    window.__YOONSPACE_SET_VOLUME__ = function(vol) {
      const clamped = Math.max(0, Math.min(1, Number.isFinite(vol) ? vol : 1));
      window.__YOONSPACE_TARGET_VOLUME__ = clamped;
      document.querySelectorAll("video, audio").forEach((m) => {
        try { m.volume = clamped; m.muted = (clamped === 0); } catch (_) {}
      });
    };
    window.__YOONSPACE_GET_MEDIA_STATE__ = function() {
      const list = Array.from(document.querySelectorAll("video, audio"));
      if (list.length === 0) return null;
      const m = list.find((el) => !el.paused) || list[0];
      return {
        tabId: TAB_ID,
        hasMedia: true,
        isPlaying: !m.paused && !m.ended,
        currentTime: Number.isFinite(m.currentTime) ? m.currentTime : 0,
        duration: Number.isFinite(m.duration) ? m.duration : 0,
        volume: typeof m.volume === "number" ? m.volume : 1,
        muted: Boolean(m.muted),
        title: (navigator.mediaSession && navigator.mediaSession.metadata && navigator.mediaSession.metadata.title) || document.title || "",
        artist: (navigator.mediaSession && navigator.mediaSession.metadata && navigator.mediaSession.metadata.artist) || location.hostname || ""
      };
    };
    setInterval(() => {
      document.querySelectorAll("video, audio").forEach((m) => {
        if (!m.dataset.__yoonVolInit) {
          m.dataset.__yoonVolInit = "1";
          try { m.volume = window.__YOONSPACE_TARGET_VOLUME__; } catch (_) {}
        }
      });
    }, 1000);
  })();`;
}

function createBrowserView(
  initialTabId: string,
  initialPane: "single" | "left" | "right",
  initialZoom: number
): WebContentsView {
  const view = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, "tabPreload.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: true,
    },
  });

  const wc = view.webContents;
  wc.setMaxListeners(30);
  setViewMeta(view, initialTabId, initialPane);
  setupMediaEvents(wc, initialTabId);
  trackExtensionTab(wc, getMainWindow());

  wc.setZoomFactor(initialZoom);

  // Handle popups (OAuth windows) vs target="_blank" / middle-click new tabs, with Shield checks
  wc.setWindowOpenHandler(({ url, disposition, features }) => {
    const meta = viewMeta.get(wc.id) ?? { tabId: initialTabId, pane: initialPane };
    const fullId = getFullId(meta);

    if (url && /^https?:\/\//i.test(url)) {
      if (isAggressiveSandboxEnabled() || checkShieldUrl(url)) {
        recordShieldBlock(fullId, url);
        return { action: "deny" };
      }
    }

    const isPopup =
      disposition === "new-window" || /\b(width|height|left|top)=/i.test(features || "");
    if (isPopup) {
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          width: 540,
          height: 700,
          parent: getMainWindow() ?? undefined,
          autoHideMenuBar: true,
          backgroundColor: "#0b0d12",
          webPreferences: {
            preload: path.join(__dirname, "tabPreload.js"),
            contextIsolation: true,
            sandbox: true,
            nodeIntegration: false,
          },
        },
      };
    }

    if (url && /^https?:\/\//i.test(url)) {
      emitToUI("webview-new-tab-requested", {
        url,
        background: disposition === "background-tab",
      });
    }
    return { action: "deny" };
  });

  // Native right-click context menu for webviews
  wc.on("context-menu", (_ev, params) => {
    const win = getMainWindow();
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

    if (params.mediaType === "image" && params.srcURL) {
      template.push(
        {
          label: "Save Image As...",
          click: () => wc.downloadURL(params.srcURL),
        },
        {
          label: "Copy Image Address",
          click: () => clipboard.writeText(params.srcURL),
        },
        { type: "separator" }
      );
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

  wc.on("did-start-loading", () => {
    const meta = viewMeta.get(wc.id) ?? { tabId: initialTabId, pane: initialPane };
    emitToUI("webview-load-progress", {
      tab_id: getFullId(meta),
      progress: 0.15,
      status: "started",
    });
  });

  wc.on("did-finish-load", () => {
    const meta = viewMeta.get(wc.id) ?? { tabId: initialTabId, pane: initialPane };
    const fullId = getFullId(meta);
    const entry = tabs.get(meta.tabId);
    const targetZoom =
      meta.pane === "left"
        ? entry?.zoomLeft
        : meta.pane === "right"
          ? entry?.zoomRight
          : entry?.zoomSingle;
    wc.setZoomFactor(targetZoom ?? initialZoom);
    void wc.executeJavaScript(getMediaObserverScript(fullId)).catch(() => {});
    emitToUI("webview-load-progress", {
      tab_id: fullId,
      progress: 1.0,
      status: "finished",
    });
  });

  wc.on("did-stop-loading", () => {
    const meta = viewMeta.get(wc.id) ?? { tabId: initialTabId, pane: initialPane };
    emitToUI("webview-load-progress", {
      tab_id: getFullId(meta),
      progress: 1.0,
      status: "finished",
    });
  });

  wc.on("did-fail-load", (_ev, errorCode) => {
    const meta = viewMeta.get(wc.id) ?? { tabId: initialTabId, pane: initialPane };
    emitToUI("webview-load-progress", {
      tab_id: getFullId(meta),
      progress: 1.0,
      status: errorCode === -3 ? "finished" : "failed",
    });
  });

  wc.on("page-title-updated", (_ev, title) => {
    const meta = viewMeta.get(wc.id) ?? { tabId: initialTabId, pane: initialPane };
    if (meta.pane === "single") {
      emitToUI("webview-title-changed", title);
    } else if (meta.pane === "left") {
      emitToUI("webview-split-left-title-changed", title);
    } else {
      emitToUI("webview-split-right-title-changed", title);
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

  wc.on("did-start-navigation", (_ev, navUrl, _isInPlace, isMainFrame) => {
    if (!isMainFrame || !navUrl) return;
    try {
      wc.setUserAgent(isGoogleAuthUrl(navUrl) ? FIREFOX_AUTH_UA : getCleanChromeUa());
    } catch {}
  });

  wc.on("did-navigate", (_ev, url) => handleNav(url));
  wc.on("did-navigate-in-page", (_ev, url, isMainFrame) => {
    if (isMainFrame) handleNav(url);
  });

  wc.on("page-favicon-updated", (_ev, favicons) => {
    const iconUrl = favicons?.[0];
    const pageUrl = wc.getURL();
    if (!iconUrl || !pageUrl) return;
    const meta = viewMeta.get(wc.id) ?? { tabId: initialTabId, pane: initialPane };
    const fullId = getFullId(meta);
    void fetchAsDataUrl(iconUrl).then((dataUrl) => {
      if (!dataUrl) return;
      let origin = pageUrl;
      try {
        origin = new URL(pageUrl).origin;
      } catch {}
      saveFaviconToCache(pageUrl, dataUrl, iconUrl, wc.getTitle());
      emitToUI("webview-favicon-cached", {
        tab_id: fullId,
        url: pageUrl,
        origin,
        data_url: dataUrl,
        icon_url: iconUrl,
        title: wc.getTitle(),
        from_cache: false,
      });
    });
  });

  // Keyboard shortcuts inside webviews
  wc.on("before-input-event", (event, input) => {
    if (input.type !== "keyDown") return;
    const mod = input.control || input.meta;
    const key = input.key.toLowerCase();
    const meta = viewMeta.get(wc.id) ?? { tabId: initialTabId, pane: initialPane };
    const paneArg = meta.pane === "single" ? null : meta.pane;

    if (input.key === "F12" || (mod && input.shift && key === "i")) {
      event.preventDefault();
      if (wc.isDevToolsOpened()) wc.closeDevTools();
      else wc.openDevTools({ mode: "detach" });
    } else if (input.key === "F5" || (mod && key === "r")) {
      event.preventDefault();
      if (input.shift) wc.reloadIgnoringCache();
      else wc.reload();
    } else if (input.alt && input.key === "ArrowLeft") {
      event.preventDefault();
      if (wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
    } else if (input.alt && input.key === "ArrowRight") {
      event.preventDefault();
      if (wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
    } else if (mod && (input.key === "=" || input.key === "+")) {
      event.preventDefault();
      webviewZoomIn(meta.tabId, paneArg);
    } else if (mod && (input.key === "-" || input.key === "_")) {
      event.preventDefault();
      webviewZoomOut(meta.tabId, paneArg);
    } else if (mod && input.key === "0") {
      event.preventDefault();
      webviewZoomReset(meta.tabId, paneArg);
    } else if (mod && (key === "l" || key === "t" || key === "w" || key === "d" || key === "h" || input.key === ",")) {
      event.preventDefault();
      if (key !== "w") {
        getUIView()?.webContents.focus();
      }
      emitToUI("webview-shortcut", { key: input.key });
    }
  });

  wc.on("focus", () => {
    const meta = viewMeta.get(wc.id) ?? { tabId: initialTabId, pane: initialPane };
    if (meta.pane === "left" || meta.pane === "right") {
      emitToUI("webview-split-pane-focused", { tab_id: meta.tabId, pane: meta.pane });
    }
  });

  wc.on("destroyed", () => {
    activeTabMediaIds.delete(wc.id);
    untrackExtensionTab(wc);
    viewMeta.delete(wc.id);
    unregisterShieldWebContents(wc.id);
  });

  return view;
}

const activeTabMediaIds = new Set<number>();

// Event-driven media tracking: avoid polling executeJavaScript on tabs with no media
function setupMediaEvents(wc: WebContents, rootTabId: string): void {
  wc.on("media-started-playing", () => {
    activeTabMediaIds.add(wc.id);
    lastMediaTabId = rootTabId;
  });
  wc.on("media-paused", () => {
    void wc
      .executeJavaScript("window.__YOONSPACE_GET_MEDIA_STATE__ && window.__YOONSPACE_GET_MEDIA_STATE__()")
      .then((state) => {
        if (state && (state as { hasMedia?: boolean }).hasMedia) {
          emitToUI("webview-media-state", { ...(state as object), tabId: rootTabId });
        }
      })
      .catch(() => {});
  });
}

// Poll media state ONLY for tabs that have active/audible media
setInterval(() => {
  if (tabs.size === 0 || activeTabMediaIds.size === 0) return;

  const jobs: Array<Promise<{ rootTabId: string; isActive: boolean; state: { hasMedia?: boolean; isPlaying?: boolean } | null }>> = [];

  for (const [rootTabId, entry] of tabs.entries()) {
    if (entry.suspended) continue;
    const wcs = [entry.single, entry.left, entry.right]
      .filter((v): v is WebContentsView => Boolean(v && !v.webContents.isDestroyed()))
      .map((v) => v.webContents)
      .filter((wc) => activeTabMediaIds.has(wc.id) || wc.isCurrentlyAudible());

    for (const wc of wcs) {
      jobs.push(
        wc
          .executeJavaScript("window.__YOONSPACE_GET_MEDIA_STATE__ && window.__YOONSPACE_GET_MEDIA_STATE__()")
          .then((state) => ({
            rootTabId,
            isActive: rootTabId === activeTabId,
            state: (state as { hasMedia?: boolean; isPlaying?: boolean } | null) ?? null,
          }))
          .catch(() => ({ rootTabId, isActive: rootTabId === activeTabId, state: null }))
      );
    }
  }

  if (jobs.length === 0) return;

  void Promise.all(jobs).then((results) => {
    const withMedia = results.filter((r) => r.state && r.state.hasMedia);
    if (withMedia.length === 0) return;

    const chosen =
      withMedia.find((r) => r.state?.isPlaying && r.isActive) ||
      withMedia.find((r) => r.state?.isPlaying) ||
      withMedia.find((r) => r.rootTabId === lastMediaTabId) ||
      withMedia.find((r) => r.isActive) ||
      withMedia[0];

    if (chosen && chosen.state) {
      lastMediaTabId = chosen.rootTabId;
      emitToUI("webview-media-state", {
        ...chosen.state,
        tabId: chosen.rootTabId,
      });
    }
  });
}, 1000);

function ensureSplitDividerView(): WebContentsView {
  if (splitDividerView && !splitDividerView.webContents.isDestroyed()) {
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
  const entry = tabs.get(activeTabId);
  if (!entry) return;

  detachInactiveViews(activeTabId);

  const x = Math.round(currentBounds.x);
  const y = Math.round(currentBounds.y);
  const w = Math.max(100, Math.round(currentBounds.width));
  const h = Math.max(100, Math.round(currentBounds.height));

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
    selectExtensionTab(entry.left.webContents);
  }
}

function destroyView(v?: WebContentsView): void {
  if (!v) return;
  const win = getMainWindow();
  if (win) {
    try {
      win.contentView.removeChildView(v);
    } catch {}
  }
  try {
    if (!v.webContents.isDestroyed()) {
      (v.webContents as unknown as { close?: () => void }).close?.();
    }
  } catch {}
}

export function spawnSingleView(
  url: string,
  bounds: SplitBounds,
  tabId = "single_view",
  zoom?: number | null
): void {
  currentBounds = bounds;
  webviewsHidden = false;

  const existing = tabs.get(tabId);
  if (existing && !existing.isSplit && existing.single) {
    activeTabId = tabId;
    layoutActiveViews();
    const norm = normalizeUrl(url);
    if (existing.single.webContents.getURL() !== norm) {
      void existing.single.webContents.loadURL(norm);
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
  const single = createBrowserView(tabId, "single", z);
  tabs.set(tabId, {
    tabId,
    isSplit: false,
    single,
    splitRatio: 0.5,
    zoomSingle: z,
    zoomLeft: z,
    zoomRight: z,
    lastActiveAt: Date.now(),
  });
  activeTabId = tabId;
  layoutActiveViews();
  void single.webContents.loadURL(normalizeUrl(url));
}

export function spawnSplit(
  leftUrl: string,
  rightUrl: string,
  bounds: SplitBounds,
  tabId = "split_view",
  leftZoom?: number | null,
  rightZoom?: number | null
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
  const left = createBrowserView(tabId, "left", lz);
  const right = createBrowserView(tabId, "right", rz);

  tabs.set(tabId, {
    tabId,
    isSplit: true,
    left,
    right,
    splitRatio: ratio,
    zoomSingle: lz,
    zoomLeft: lz,
    zoomRight: rz,
    lastActiveAt: Date.now(),
  });
  activeTabId = tabId;
  layoutActiveViews();
  void left.webContents.loadURL(normalizeUrl(leftUrl));
  void right.webContents.loadURL(normalizeUrl(rightUrl));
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

  const winBounds = win.getContentBounds();
  const splitLeftScreenX = winBounds.x + currentBounds.x;
  const totalW = Math.max(100, currentBounds.width);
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

export function navigateSplit(pane: "left" | "right", url: string): void {
  if (!activeTabId) return;
  const entry = tabs.get(activeTabId);
  if (!entry) return;
  const target = pane === "left" ? entry.left : entry.right;
  if (target) {
    void target.webContents.loadURL(normalizeUrl(url));
  }
}

export function navigateTab(tabId: string, url: string): void {
  const entry = tabs.get(tabId) || (activeTabId ? tabs.get(activeTabId) : undefined);
  if (!entry) return;
  const target = entry.single || entry.left;
  if (target) {
    void target.webContents.loadURL(normalizeUrl(url));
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

export function webviewReload(tabId: string): void {
  const entry = tabs.get(tabId);
  if (!entry) return;
  entry.single?.webContents.reload();
  entry.left?.webContents.reload();
  entry.right?.webContents.reload();
}

export function checkSplitActive(): boolean {
  if (!activeTabId) return false;
  return Boolean(tabs.get(activeTabId)?.isSplit);
}

export function hideWebviews(): void {
  closeExtensionPopup();
  webviewsHidden = true;
  detachAllViews();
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

  if (entry.suspended) {
    entry.suspended = false;
    if (!entry.isSplit && entry.suspendedSingleUrl) {
      entry.single = createBrowserView(tabId, "single", entry.zoomSingle);
      void entry.single.webContents.loadURL(entry.suspendedSingleUrl);
    } else if (entry.isSplit && entry.suspendedLeftUrl && entry.suspendedRightUrl) {
      entry.left = createBrowserView(tabId, "left", entry.zoomLeft);
      entry.right = createBrowserView(tabId, "right", entry.zoomRight);
      void entry.left.webContents.loadURL(entry.suspendedLeftUrl);
      void entry.right.webContents.loadURL(entry.suspendedRightUrl);
    }
  }

  entry.lastActiveAt = Date.now();
  activeTabId = tabId;
  layoutActiveViews();
  return true;
}

export function suspendInactiveTabs(minIdleMs = 5 * 60 * 1000): number {
  const now = Date.now();
  let suspendedCount = 0;
  for (const [id, entry] of tabs.entries()) {
    if (id === activeTabId || entry.suspended) continue;
    if (now - (entry.lastActiveAt || 0) < minIdleMs) continue;

    if (!entry.isSplit && entry.single && !entry.single.webContents.isDestroyed()) {
      const url = entry.single.webContents.getURL();
      if (url && url !== "about:blank") {
        entry.suspendedSingleUrl = url;
        destroyView(entry.single);
        entry.single = undefined;
        entry.suspended = true;
        suspendedCount++;
      }
    } else if (entry.isSplit && entry.left && entry.right) {
      const lUrl = !entry.left.webContents.isDestroyed() ? entry.left.webContents.getURL() : "";
      const rUrl = !entry.right.webContents.isDestroyed() ? entry.right.webContents.getURL() : "";
      if (lUrl && rUrl) {
        entry.suspendedLeftUrl = lUrl;
        entry.suspendedRightUrl = rUrl;
        destroyView(entry.left);
        destroyView(entry.right);
        entry.left = undefined;
        entry.right = undefined;
        entry.suspended = true;
        suspendedCount++;
      }
    }
  }
  return suspendedCount;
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
    lastActiveAt: Date.now(),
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
    lastActiveAt: Date.now(),
  });

  currentBounds = bounds;
  activeTabId = tabId;
  detachAllViews();
  layoutActiveViews();
  return true;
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
    lastActiveAt: Date.now(),
  });

  currentBounds = bounds;
  activeTabId = activeId;
  detachAllViews();
  layoutActiveViews();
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
    [entry.single, entry.left, entry.right].some(
      (v) => v && !v.webContents.isDestroyed() && activeTabMediaIds.has(v.webContents.id)
    );
  for (const v of [entry.single, entry.left, entry.right]) {
    if (v && !v.webContents.isDestroyed()) {
      activeTabMediaIds.delete(v.webContents.id);
    }
  }
  destroyView(entry.single);
  destroyView(entry.left);
  destroyView(entry.right);
  tabs.delete(tabId);
  if (activeTabId === tabId) activeTabId = null;
  if (hadMedia) {
    if (lastMediaTabId === tabId) lastMediaTabId = null;
    emitToUI("webview-media-state", {
      tabId,
      hasMedia: false,
      isPlaying: false,
      currentTime: 0,
      duration: 0,
      volume: 1,
      muted: false,
      title: "",
      artist: "",
    });
  }
}

export function closeSplit(): void {
  if (!activeTabId) return;
  closeTab(activeTabId);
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
    .filter((v): v is WebContentsView => Boolean(v && !v.webContents.isDestroyed()))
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

export function getActiveWebContents(): WebContents | null {
  if (!activeTabId) return null;
  return getPrimaryWebContents(activeTabId);
}
