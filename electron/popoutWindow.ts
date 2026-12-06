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

import { BaseWindow, ipcMain, screen, WebContentsView } from "electron";
import * as fs from "fs";
import * as path from "path";
import { getResourcePath } from "./state";
import {
  createPopoutWebView,
  extractViewForPopout,
  normalizeUrl,
} from "./webviewManager";

const HEADER_HEIGHT = 44;

interface PopoutEntry {
  win: BaseWindow;
  headerView: WebContentsView;
  contentView: WebContentsView;
  isForbidden: boolean;
}

const popoutWindows = new Map<number, PopoutEntry>();
let ipcRegistered = false;

function buildHeaderHtml(isForbidden: boolean): string {
  const bg = isForbidden ? "#150922" : "#0e0e0e";
  const border = isForbidden ? "rgba(168,85,247,0.3)" : "#232328";
  const inputBg = isForbidden ? "#1f1030" : "#1c1c20";
  const accent = isForbidden ? "#c084fc" : "#f85e2a";
  const forbiddenBadge = isForbidden
    ? `<span style="padding:2px 7px;border-radius:999px;background:rgba(168,85,247,0.2);border:1px solid rgba(168,85,247,0.45);color:#d8b4fe;font-size:10px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;flex-shrink:0;">Forbidden</span>`
    : "";

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%; height: 100%; overflow: hidden;
    background: ${bg}; color: #e5e2e1;
    font-family: system-ui, -apple-system, sans-serif;
    user-select: none;
  }
  .bar {
    height: ${HEADER_HEIGHT}px;
    padding: 0 10px;
    display: flex; align-items: center; gap: 8px;
    border-bottom: 1px solid ${border};
    -webkit-app-region: drag;
  }
  .no-drag { -webkit-app-region: no-drag; }
  .btn {
    width: 28px; height: 28px; border: 0; border-radius: 8px;
    background: transparent; color: #9c9a98; cursor: pointer;
    display: inline-flex; align-items: center; justify-content: center;
    transition: background 0.15s, color 0.15s, transform 0.1s;
  }
  .btn:hover:not(:disabled) { background: #28282b; color: #e5e2e1; }
  .btn:active:not(:disabled) { transform: scale(0.95); }
  .btn:disabled { opacity: 0.3; cursor: default; }
  .win-btn {
    width: 20px; height: 20px; border-radius: 9999px;
    background: #222222; color: #8e8a88;
    border: 1px solid rgba(255,255,255,0.05);
    display: inline-flex; align-items: center; justify-content: center;
    cursor: pointer; transition: background 0.15s, color 0.15s, border-color 0.15s, transform 0.1s;
  }
  .win-btn:hover { background: #383838; color: #e5e2e1; }
  .win-btn:active { transform: scale(0.95); }
  .win-btn-close {
    background: #2d1515; color: #e06c6c;
    border: 1px solid rgba(239,68,68,0.1);
  }
  .win-btn-close:hover { background: #e95420; color: #ffffff; border-color: #e95420; }
  .url-form {
    flex: 1; display: flex; align-items: center; gap: 8px;
    height: 30px; padding: 0 10px; border-radius: 8px;
    background: ${inputBg}; border: 1px solid ${border};
  }
  .url-form:focus-within { border-color: ${accent}; }
  .url-input {
    flex: 1; min-width: 0; border: 0; outline: 0;
    background: transparent; color: #e5e2e1; font-size: 12px;
  }
  .controls { display: flex; align-items: center; gap: 6px; margin-left: auto; }
</style>
</head>
<body>
  <div class="bar">
    <div class="no-drag" style="display:flex;align-items:center;gap:2px;">
      <button id="btn-back" class="btn" title="Back (Alt+Left)" aria-label="Back">
        <svg width="18" height="18" viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true">
          <path d="m313-440 224 224-57 56-320-320 320-320 57 56-224 224h487v80H313Z"/>
        </svg>
      </button>
      <button id="btn-fwd" class="btn" title="Forward (Alt+Right)" aria-label="Forward">
        <svg width="18" height="18" viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true">
          <path d="M647-440H160v-80h487L423-744l57-56 320 320-320 320-57-56 224-224Z"/>
        </svg>
      </button>
      <button id="btn-rel" class="btn" title="Reload (Ctrl+R / F5)" aria-label="Reload">
        <svg width="18" height="18" viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true">
          <path d="M480-160q-134 0-227-93t-93-227q0-134 93-227t227-93q69 0 132 28.5T720-690v-110h80v280H520v-80h168q-32-56-87.5-88T480-720q-100 0-170 70t-70 170q0 100 70 170t170 70q77 0 139-44t87-116h84q-28 106-114 173t-196 67Z"/>
        </svg>
      </button>
    </div>
    ${forbiddenBadge}
    <form id="url-form" class="url-form no-drag">
      <input id="url-input" class="url-input" type="text" autocomplete="off" spellcheck="false" placeholder="Search or enter URL..." />
    </form>
    <div class="controls no-drag">
      <button id="btn-min" class="win-btn" title="Minimize" aria-label="Minimize">
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
          <path d="M1.5 5H8.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>
        </svg>
      </button>
      <button id="btn-max" class="win-btn" title="Maximize" aria-label="Maximize">
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
          <rect x="1.75" y="1.75" width="6.5" height="6.5" rx="1.2" stroke="currentColor" stroke-width="1.2"/>
        </svg>
      </button>
      <button id="btn-cls" class="win-btn win-btn-close" title="Close" aria-label="Close">
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
          <path d="M2.2 2.2L7.8 7.8M7.8 2.2L2.2 7.8" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>
        </svg>
      </button>
    </div>
  </div>
  <script>
    const b = window.popoutBridge;
    const btnBack = document.getElementById("btn-back");
    const btnFwd = document.getElementById("btn-fwd");
    const btnRel = document.getElementById("btn-rel");
    const btnMin = document.getElementById("btn-min");
    const btnMax = document.getElementById("btn-max");
    const btnCls = document.getElementById("btn-cls");
    const form = document.getElementById("url-form");
    const input = document.getElementById("url-input");

    btnBack.addEventListener("click", () => b.sendAction("back"));
    btnFwd.addEventListener("click", () => b.sendAction("forward"));
    btnRel.addEventListener("click", () => b.sendAction("reload"));
    btnMin.addEventListener("click", () => b.sendAction("minimize"));
    btnMax.addEventListener("click", () => b.sendAction("maximize"));
    btnCls.addEventListener("click", () => b.sendAction("close"));
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const val = input.value.trim();
      if (val) b.sendAction("navigate", val);
    });

    b.onState((s) => {
      btnBack.disabled = !s.canGoBack;
      btnFwd.disabled = !s.canGoForward;
      if (document.activeElement !== input && s.url) {
        input.value = s.url;
      }
      btnMax.title = s.isMaximized ? "Restore" : "Maximize";
    });
  </script>
</body>
</html>`;
}

function ensurePopoutIpc(): void {
  if (ipcRegistered) return;
  ipcRegistered = true;

  ipcMain.on("yoonspace:popout-action", (event, { action, payload }) => {
    const senderId = event.sender.id;
    let found: PopoutEntry | undefined;
    for (const entry of popoutWindows.values()) {
      if (entry.headerView.webContents.id === senderId) {
        found = entry;
        break;
      }
    }
    if (!found) return;
    const { win, contentView } = found;
    if (win.isDestroyed()) return;
    const wc = contentView.webContents;
    if (wc.isDestroyed()) return;

    switch (action) {
      case "back":
        if (wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
        break;
      case "forward":
        if (wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
        break;
      case "reload":
        wc.reload();
        break;
      case "navigate":
        if (typeof payload === "string" && payload.trim()) {
          void wc.loadURL(normalizeUrl(payload));
        }
        break;
      case "minimize":
        win.minimize();
        break;
      case "maximize":
        if (win.isMaximized()) win.unmaximize();
        else win.maximize();
        break;
      case "close":
        if (!win.isDestroyed()) win.close();
        break;
    }
  });
}

export interface PopoutTabOptions {
  tabId: string;
  url: string;
  title?: string;
  isForbidden?: boolean;
  screenX: number;
  screenY: number;
}

export function openPopoutWindow(opts: PopoutTabOptions): void {
  ensurePopoutIpc();

  const extracted = extractViewForPopout(opts.tabId);
  const isForbidden = extracted ? extracted.isForbidden : Boolean(opts.isForbidden);
  const targetUrl = extracted?.url || opts.url || "about:blank";
  const initialTitle = extracted?.title || opts.title || "YoonSpace";

  const width = 1120;
  const height = 740;
  const display = screen.getDisplayNearestPoint({
    x: Math.round(opts.screenX || 0),
    y: Math.round(opts.screenY || 0),
  });
  const wa = display.workArea;
  const x = Math.max(wa.x, Math.min(wa.x + wa.width - width, Math.round(opts.screenX - width / 2)));
  const y = Math.max(wa.y, Math.min(wa.y + wa.height - height, Math.round(opts.screenY - 24)));

  const iconPath = getResourcePath("icons", "icon.png");
  const win = new BaseWindow({
    title: initialTitle,
    width,
    height,
    x,
    y,
    minWidth: 640,
    minHeight: 420,
    frame: false,
    backgroundColor: "#0b0d12",
    show: false,
    ...(fs.existsSync(iconPath) ? { icon: iconPath } : {}),
  });

  const headerView = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, "popoutPreload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const contentView =
    extracted?.view ?? createPopoutWebView(targetUrl, isForbidden);

  win.contentView.addChildView(headerView);
  win.contentView.addChildView(contentView);

  let isHtmlFullscreen = false;

  const syncBounds = () => {
    if (win.isDestroyed()) return;
    const b = win.getContentBounds();
    if (isHtmlFullscreen) {
      headerView.setBounds({ x: 0, y: -HEADER_HEIGHT, width: b.width, height: HEADER_HEIGHT });
      contentView.setBounds({ x: 0, y: 0, width: b.width, height: b.height });
    } else {
      headerView.setBounds({ x: 0, y: 0, width: b.width, height: HEADER_HEIGHT });
      contentView.setBounds({
        x: 0,
        y: HEADER_HEIGHT,
        width: b.width,
        height: Math.max(100, b.height - HEADER_HEIGHT),
      });
    }
  };

  const pushState = () => {
    if (win.isDestroyed() || headerView.webContents.isDestroyed() || contentView.webContents.isDestroyed()) {
      return;
    }
    const wc = contentView.webContents;
    const currentUrl = wc.getURL() || targetUrl;
    const currentTitle = wc.getTitle() || initialTitle;
    win.setTitle(currentTitle);
    headerView.webContents.send("yoonspace:popout-state", {
      url: currentUrl,
      title: currentTitle,
      canGoBack: wc.navigationHistory.canGoBack(),
      canGoForward: wc.navigationHistory.canGoForward(),
      isMaximized: win.isMaximized(),
      isForbidden,
    });
  };

  const wc = contentView.webContents;
  const onEnterFs = () => {
    if (win.isDestroyed()) return;
    isHtmlFullscreen = true;
    if (!win.isFullScreen()) win.setFullScreen(true);
    syncBounds();
  };
  const onLeaveFs = () => {
    if (win.isDestroyed()) return;
    isHtmlFullscreen = false;
    if (win.isFullScreen()) win.setFullScreen(false);
    syncBounds();
  };

  wc.on("did-navigate", pushState);
  wc.on("did-navigate-in-page", pushState);
  wc.on("page-title-updated", pushState);
  wc.on("enter-html-full-screen", onEnterFs);
  wc.on("leave-html-full-screen", onLeaveFs);

  win.on("resize", syncBounds);
  win.on("maximize", () => {
    syncBounds();
    pushState();
  });
  win.on("unmaximize", () => {
    syncBounds();
    pushState();
  });
  win.on("enter-full-screen", syncBounds);
  win.on("leave-full-screen", () => {
    isHtmlFullscreen = false;
    syncBounds();
  });

  const winId = win.id;
  const entry: PopoutEntry = { win, headerView, contentView, isForbidden };
  popoutWindows.set(winId, entry);

  win.on("closed", () => {
    popoutWindows.delete(winId);
    try {
      if (!wc.isDestroyed()) {
        wc.removeListener("did-navigate", pushState);
        wc.removeListener("did-navigate-in-page", pushState);
        wc.removeListener("page-title-updated", pushState);
        wc.removeListener("enter-html-full-screen", onEnterFs);
        wc.removeListener("leave-html-full-screen", onLeaveFs);
        wc.close({ waitForBeforeUnload: false });
      }
    } catch {}
    try {
      if (!headerView.webContents.isDestroyed()) {
        headerView.webContents.close({ waitForBeforeUnload: false });
      }
    } catch {}
  });

  void headerView.webContents
    .loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(buildHeaderHtml(isForbidden))}`)
    .then(() => {
      pushState();
    });

  syncBounds();
  win.show();
  win.focus();
}

export function closeForbiddenPopoutWindows(): void {
  for (const entry of Array.from(popoutWindows.values())) {
    if (entry.isForbidden && !entry.win.isDestroyed()) {
      entry.win.close();
    }
  }
}
