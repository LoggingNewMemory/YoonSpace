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

import {
  app,
  dialog,
  ipcMain,
  session,
  shell,
  type BaseWindow,
  type DownloadItem as ElectronDownloadItem,
} from "electron";
import * as crypto from "crypto";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import type { DownloadItem } from "../src/types";
import {
  beginExtensionDownloadInterception,
  consumeExtensionInitiatedDownload,
  enqueueDirectDownload,
} from "./extensionDownloads";
import { OverlayView } from "./overlayView";
import { getPopoutWindows } from "./popoutWindow";
import { emitToUI, getMainWindow, getUserDataDir } from "./state";
import { loadConfig, saveConfig } from "./storage";

const downloads = new Map<string, DownloadItem>();
const activeHandles = new Map<string, ElectronDownloadItem>();

const DOWNLOAD_TOAST_HTML = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%;
    height: 100%;
    background: transparent;
    overflow-x: hidden;
    overflow-y: auto;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    color: #e5e2e1;
    user-select: none;
  }
  body::-webkit-scrollbar { width: 0; height: 0; }
  #stack {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 0;
    width: 100%;
  }
  .card {
    position: relative;
    width: 100%;
    background: rgba(23, 23, 25, 0.96);
    border: 1px solid #35353a;
    border-radius: 12px;
    padding: 11px 12px 10px 12px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    overflow: hidden;
    flex-shrink: 0;
  }
  .card.animate-in {
    animation: slideIn 220ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  }
  @keyframes slideIn {
    from { opacity: 0; transform: translateX(18px) scale(0.97); }
    to { opacity: 1; transform: translateX(0) scale(1); }
  }
  @keyframes pulseIcon {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.45; }
  }
  .top {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    min-width: 0;
  }
  .meta {
    flex: 1;
    min-width: 0;
  }
  .label-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }
  .label {
    font-size: 10.5px;
    font-weight: 600;
    letter-spacing: 0.03em;
    text-transform: uppercase;
    color: #4ade80;
    line-height: 1.2;
  }
  .label.downloading { color: #f85e2a; }
  .label.failed { color: #ff5449; }
  .pct {
    font-size: 10.5px;
    font-weight: 700;
    color: #ffb59e;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  }
  .filename {
    font-size: 12.5px;
    font-weight: 600;
    color: #ffffff;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    margin-top: 2px;
  }
  .size {
    font-size: 10.5px;
    color: #9c9a98;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    margin-top: 1px;
  }
  .close-btn {
    width: 22px;
    height: 22px;
    border-radius: 6px;
    border: none;
    background: transparent;
    color: #8e8d91;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    transition: background 120ms ease, color 120ms ease;
  }
  .close-btn:hover {
    background: #2c2c32;
    color: #ffffff;
  }
  .progress-track {
    width: 100%;
    height: 4px;
    border-radius: 999px;
    background: #2a2a30;
    overflow: hidden;
    margin-top: 6px;
    display: none;
  }
  .progress-fill {
    height: 100%;
    width: 0%;
    background: var(--accent, #f85e2a);
    border-radius: 999px;
    transition: width 140ms ease-out;
  }
  .actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 6px;
    margin-top: 6px;
  }
  .btn {
    border: 1px solid #35353c;
    background: #232327;
    color: #e5e2e1;
    font-size: 11px;
    font-weight: 500;
    padding: 4px 10px;
    border-radius: 7px;
    cursor: pointer;
    transition: background 120ms ease, border-color 120ms ease, color 120ms ease;
  }
  .btn:hover {
    background: #2e2e34;
    border-color: #4b4b54;
    color: #ffffff;
  }
  .btn-primary {
    background: rgba(248, 94, 42, 0.16);
    border-color: rgba(248, 94, 42, 0.45);
    color: #ffb59e;
  }
  .btn-primary:hover {
    background: #f85e2a;
    border-color: #f85e2a;
    color: #ffffff;
  }
  .btn-danger:hover {
    background: rgba(255, 84, 73, 0.18);
    border-color: rgba(255, 84, 73, 0.5);
    color: #ffb4ab;
  }
  .hidden { display: none !important; }
  .timer-bar {
    position: absolute;
    left: 0;
    bottom: 0;
    height: 2px;
    width: 100%;
    background: var(--accent, #f85e2a);
    transform-origin: left center;
  }
</style>
</head>
<body>
  <div id="stack"></div>
<script>
  const stackEl = document.getElementById("stack");
  const cardMap = new Map();

  function createCard(id) {
    const card = document.createElement("div");
    card.className = "card animate-in";
    card.dataset.id = id;
    card.dataset.state = "";
    card.innerHTML = \`
      <div class="top">
        <div class="meta">
          <div class="label-row">
            <div class="label">Download complete</div>
            <div class="pct hidden">0%</div>
          </div>
          <div class="filename"></div>
          <div class="size"></div>
        </div>
        <button class="close-btn" title="Hide" aria-label="Hide">
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
            <path d="M2 2L10 10M10 2L2 10"/>
          </svg>
        </button>
      </div>
      <div class="progress-track">
        <div class="progress-fill"></div>
      </div>
      <div class="actions actions-completed">
        <button class="btn btn-folder">Show in Folder</button>
        <button class="btn btn-primary btn-open">Open</button>
      </div>
      <div class="actions actions-downloading hidden">
        <button class="btn btn-hide">Hide</button>
        <button class="btn btn-danger btn-cancel">Cancel</button>
      </div>
      <div class="timer-bar hidden"></div>
    \`;

    card.querySelector(".btn-open").addEventListener("click", () => {
      window.downloadToastBridge?.openFile(id);
    });
    card.querySelector(".btn-folder").addEventListener("click", () => {
      window.downloadToastBridge?.showInFolder(id);
    });
    card.querySelector(".btn-cancel").addEventListener("click", () => {
      window.downloadToastBridge?.cancelDownload(id);
    });
    card.querySelector(".btn-hide").addEventListener("click", () => {
      window.downloadToastBridge?.dismiss(id);
    });
    card.querySelector(".close-btn").addEventListener("click", () => {
      window.downloadToastBridge?.dismiss(id);
    });
    card.addEventListener("mouseenter", () => {
      const st = card.dataset.state;
      const timeoutMs = Number(card.dataset.timeoutMs || "0");
      if (st !== "downloading" && timeoutMs > 0) {
        const bar = card.querySelector(".timer-bar");
        if (bar) bar.style.transition = "none";
        window.downloadToastBridge?.setHover(id, true);
      }
    });
    card.addEventListener("mouseleave", () => {
      const st = card.dataset.state;
      const timeoutMs = Number(card.dataset.timeoutMs || "0");
      if (st !== "downloading" && timeoutMs > 0) {
        const bar = card.querySelector(".timer-bar");
        if (bar) {
          bar.style.transition = "transform 2000ms linear";
          bar.style.transform = "scaleX(0)";
        }
        window.downloadToastBridge?.setHover(id, false);
      }
    });
    return card;
  }

  function updateCard(card, data) {
    const prevState = card.dataset.state;
    const stateChanged = prevState !== data.state;
    card.dataset.state = data.state || "completed";
    card.dataset.timeoutMs = String(data.timeoutMs || 0);

    const labelEl = card.querySelector(".label");
    const pctEl = card.querySelector(".pct");
    const nameEl = card.querySelector(".filename");
    const sizeEl = card.querySelector(".size");
    const progressTrack = card.querySelector(".progress-track");
    const progressFill = card.querySelector(".progress-fill");
    const actionsCompleted = card.querySelector(".actions-completed");
    const actionsDownloading = card.querySelector(".actions-downloading");
    const timerBar = card.querySelector(".timer-bar");

    nameEl.textContent = data.filename || "File download";
    nameEl.title = data.filename || "";
    sizeEl.textContent = data.sizeText || "";

    labelEl.classList.remove("downloading", "failed");

    if (data.state === "downloading") {
      labelEl.classList.add("downloading");
      labelEl.textContent = "Downloading";
      pctEl.classList.remove("hidden");
      const pct = Math.max(0, Math.min(100, Math.round((data.progress || 0) * 100)));
      pctEl.textContent = data.hasTotal ? pct + "%" : "";
      progressTrack.style.display = "block";
      progressFill.style.width = (data.hasTotal ? Math.max(4, pct) : 35) + "%";
      actionsCompleted.classList.add("hidden");
      actionsDownloading.classList.remove("hidden");
      timerBar.classList.add("hidden");
    } else if (data.state === "failed") {
      labelEl.classList.add("failed");
      labelEl.textContent = "Download failed";
      pctEl.classList.add("hidden");
      progressTrack.style.display = "none";
      actionsCompleted.classList.add("hidden");
      actionsDownloading.classList.add("hidden");
      timerBar.classList.toggle("hidden", !(data.timeoutMs > 0));
    } else {
      labelEl.textContent = "Download complete";
      pctEl.classList.add("hidden");
      progressTrack.style.display = "none";
      actionsCompleted.classList.remove("hidden");
      actionsDownloading.classList.add("hidden");
      timerBar.classList.toggle("hidden", !(data.timeoutMs > 0));
    }

    if (stateChanged && data.state !== "downloading" && data.timeoutMs > 0) {
      timerBar.style.transition = "none";
      timerBar.style.transform = "scaleX(1)";
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (card.dataset.state !== "downloading" && Number(card.dataset.timeoutMs || "0") > 0) {
            timerBar.style.transition = "transform " + data.timeoutMs + "ms linear";
            timerBar.style.transform = "scaleX(0)";
          }
        });
      });
    }
  }

  window.__syncDownloadToasts = function(items, accent) {
    if (accent) {
      document.documentElement.style.setProperty("--accent", accent);
    }
    const activeIds = new Set(items.map((it) => it.id));
    for (const [id, el] of Array.from(cardMap.entries())) {
      if (!activeIds.has(id)) {
        el.remove();
        cardMap.delete(id);
      }
    }
    items.forEach((item, index) => {
      let card = cardMap.get(item.id);
      if (!card) {
        card = createCard(item.id);
        cardMap.set(item.id, card);
      }
      const currentAtIndex = stackEl.children[index];
      if (currentAtIndex !== card) {
        stackEl.insertBefore(card, currentAtIndex || null);
      }
      updateCard(card, item);
    });
  };
</script>
</body>
</html>`;

interface ToastEntry {
  record: DownloadItem;
  timer: NodeJS.Timeout | null;
  timeoutMs: number;
  lastPushMs: number;
}

interface ToastOverlayHost {
  win: BaseWindow;
  overlay: OverlayView;
}

const downloadToastOverlays = new Map<number, ToastOverlayHost>();
let downloadToastIpcRegistered = false;
const toastEntries = new Map<string, ToastEntry>();
const dismissedProgressToastIds = new Set<string>();

const THEME_ACCENT_HEX: Record<string, string> = {
  default: "#f85e2a",
  nekopara: "#f472b6",
  blue_archive: "#38bdf8",
  arknights: "#22d3ee",
  arknights_endfield: "#eaff00",
  zzz: "#ff2e63",
  genshin_impact: "#fbbf24",
  honkai_star_rail: "#f3d082",
  umamusume: "#4ade80",
};

function getThemeAccentHex(): string {
  const theme = loadConfig().theme || "default";
  return THEME_ACCENT_HEX[theme] || "#f85e2a";
}

function getNotificationTimeoutMs(): number {
  const secs = loadConfig().download_settings?.notification_timeout_secs;
  if (secs === 0) return 0;
  if (secs === 3) return 3000;
  return 5000;
}

function formatToastBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(sizes.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  const val = parseFloat((bytes / Math.pow(k, i)).toFixed(1));
  return `${val} ${sizes[i]}`;
}

function getToastHostWindows(): BaseWindow[] {
  const windows: BaseWindow[] = [];
  const mainWin = getMainWindow();
  if (mainWin && !mainWin.isDestroyed()) {
    windows.push(mainWin);
  }
  for (const win of getPopoutWindows()) {
    if (!win.isDestroyed() && !windows.includes(win)) {
      windows.push(win);
    }
  }
  return windows;
}

function getDownloadToastOverlay(win: BaseWindow): OverlayView {
  const winId = win.id;
  const existing = downloadToastOverlays.get(winId);
  if (existing && existing.win === win) {
    return existing.overlay;
  }
  if (existing) {
    existing.overlay.destroy();
    downloadToastOverlays.delete(winId);
  }

  const overlay = new OverlayView({
    html: DOWNLOAD_TOAST_HTML,
    preload: path.join(__dirname, "downloadToastPreload.js"),
    backgroundColor: "#00000000",
    getWindow: () => {
      const current = downloadToastOverlays.get(winId);
      return current && current.win === win ? win : null;
    },
  });
  downloadToastOverlays.set(winId, { win, overlay });

  win.once("closed", () => {
    const current = downloadToastOverlays.get(winId);
    if (current && current.win === win) {
      current.overlay.destroy();
      downloadToastOverlays.delete(winId);
    }
  });
  win.on("resize", () => {
    const current = downloadToastOverlays.get(winId);
    if (current && current.win === win && toastEntries.size > 0) {
      renderDownloadToastStack();
    }
  });

  return overlay;
}

function pruneDownloadToastOverlays(activeWindowIds: Set<number>): void {
  for (const [winId, host] of Array.from(downloadToastOverlays.entries())) {
    if (host.win.isDestroyed() || !activeWindowIds.has(winId)) {
      host.overlay.destroy();
      downloadToastOverlays.delete(winId);
    }
  }
}

function renderDownloadToastStack(): void {
  const hosts = getToastHostWindows();
  if (toastEntries.size === 0 || hosts.length === 0) {
    for (const host of downloadToastOverlays.values()) {
      host.overlay.hide();
    }
    return;
  }

  const activeWindowIds = new Set(hosts.map((win) => win.id));
  pruneDownloadToastOverlays(activeWindowIds);

  const ordered = Array.from(toastEntries.values()).reverse();
  const payloadItems = ordered.map((entry) => {
    const rec = entry.record;
    const hasTotal = rec.total_bytes > 0;
    let sizeText = "";
    if (rec.state === "downloading") {
      const recStr = formatToastBytes(rec.received_bytes) || "0 B";
      sizeText = hasTotal ? `${recStr} of ${formatToastBytes(rec.total_bytes)}` : recStr;
    } else if (rec.state === "failed") {
      sizeText = rec.error || "Download interrupted";
    } else {
      const sizeBytes = rec.received_bytes > 0 ? rec.received_bytes : rec.total_bytes;
      sizeText = formatToastBytes(sizeBytes);
    }
    return {
      id: rec.id,
      state: rec.state,
      filename: rec.filename,
      progress: rec.progress,
      hasTotal,
      sizeText,
      timeoutMs: entry.timeoutMs,
    };
  });

  const width = 336;
  const gap = 8;
  let contentHeight = 0;
  for (let i = 0; i < payloadItems.length; i++) {
    const item = payloadItems[i];
    const cardH = item.state === "downloading" ? 114 : item.state === "failed" ? 76 : 104;
    contentHeight += cardH + (i > 0 ? gap : 0);
  }

  const accent = getThemeAccentHex();
  const script = `window.__syncDownloadToasts && window.__syncDownloadToasts(${JSON.stringify(payloadItems)}, ${JSON.stringify(accent)});`;

  for (const win of hosts) {
    const winBounds = win.getContentBounds();
    const maxHeight = Math.max(120, winBounds.height - 104);
    const height = Math.min(contentHeight, maxHeight);
    const x = Math.max(12, winBounds.width - width - 16);
    const y = 88;
    getDownloadToastOverlay(win).show({ x, y, width, height }, script);
  }
}

function removeToastEntry(id: string): void {
  const entry = toastEntries.get(id);
  if (!entry) return;
  if (entry.timer) {
    clearTimeout(entry.timer);
    entry.timer = null;
  }
  toastEntries.delete(id);
  renderDownloadToastStack();
}

export function hideDownloadToast(): void {
  for (const entry of toastEntries.values()) {
    if (entry.timer) clearTimeout(entry.timer);
  }
  toastEntries.clear();
  for (const host of downloadToastOverlays.values()) {
    host.overlay.hide();
  }
}

function scheduleToastEntryDismiss(id: string, ms: number): void {
  const entry = toastEntries.get(id);
  if (!entry) return;
  if (entry.timer) {
    clearTimeout(entry.timer);
    entry.timer = null;
  }
  if (ms <= 0) return;
  entry.timer = setTimeout(() => {
    removeToastEntry(id);
  }, ms);
}

function showDownloadToast(record: DownloadItem, force = false): void {
  if (getToastHostWindows().length === 0) return;

  const existing = toastEntries.get(record.id);

  if (record.state === "downloading") {
    if (dismissedProgressToastIds.has(record.id)) return;
    const now = Date.now();
    if (!force && existing && now - existing.lastPushMs < 120) return;
    if (existing?.timer) {
      clearTimeout(existing.timer);
      existing.timer = null;
    }
    const entry: ToastEntry = existing
      ? { ...existing, record: { ...record }, timeoutMs: 0, lastPushMs: now }
      : { record: { ...record }, timer: null, timeoutMs: 0, lastPushMs: now };
    toastEntries.set(record.id, entry);
    renderDownloadToastStack();
    return;
  }

  dismissedProgressToastIds.delete(record.id);
  const timeoutMs = getNotificationTimeoutMs();
  if (existing?.timer) {
    clearTimeout(existing.timer);
  }
  // Re-insert so newly completed/failed notifications move to the top of the stack
  toastEntries.delete(record.id);
  const entry: ToastEntry = {
    record: { ...record },
    timer: null,
    timeoutMs,
    lastPushMs: Date.now(),
  };
  toastEntries.set(record.id, entry);
  renderDownloadToastStack();

  if (timeoutMs > 0) {
    scheduleToastEntryDismiss(record.id, timeoutMs);
  }
}

function registerDownloadToastIpc(): void {
  if (downloadToastIpcRegistered) return;
  downloadToastIpcRegistered = true;
  ipcMain.on(
    "yoonspace:download-toast-action",
    (
      _event,
      payload: { type: "open" | "folder" | "cancel" | "dismiss" | "hover"; id?: string; hovering?: boolean }
    ) => {
      if (!payload) return;
      if (payload.type === "dismiss") {
        if (payload.id) {
          const entry = toastEntries.get(payload.id);
          if (entry?.record.state === "downloading") {
            dismissedProgressToastIds.add(payload.id);
          }
          removeToastEntry(payload.id);
        } else {
          hideDownloadToast();
        }
        return;
      }
      if (payload.type === "cancel") {
        if (payload.id) {
          dismissedProgressToastIds.add(payload.id);
          cancelDownload(payload.id);
          removeToastEntry(payload.id);
        }
        return;
      }
      if (payload.type === "hover") {
        if (!payload.id) return;
        const entry = toastEntries.get(payload.id);
        if (!entry || entry.record.state === "downloading" || entry.timeoutMs <= 0) return;
        if (payload.hovering) {
          if (entry.timer) {
            clearTimeout(entry.timer);
            entry.timer = null;
          }
        } else {
          scheduleToastEntryDismiss(payload.id, 2000);
        }
        return;
      }
      if (payload.id) {
        const rec = downloads.get(payload.id);
        if (rec?.destination && fs.existsSync(rec.destination)) {
          if (payload.type === "open") {
            void shell.openPath(rec.destination);
          } else if (payload.type === "folder") {
            shell.showItemInFolder(rec.destination);
          }
        }
        removeToastEntry(payload.id);
      }
    }
  );
}

function getDownloadsHistoryPath(): string {
  return path.join(getUserDataDir(), "downloads.json");
}

function pruneMissingDownloads(): boolean {
  let removed = false;
  for (const [id, item] of Array.from(downloads.entries())) {
    if (item.state === "completed" && (!item.destination || !fs.existsSync(item.destination))) {
      downloads.delete(id);
      removed = true;
    }
  }
  return removed;
}

function loadDownloadsHistory(): void {
  const p = getDownloadsHistoryPath();
  if (!fs.existsSync(p)) return;
  try {
    const arr = JSON.parse(fs.readFileSync(p, "utf-8")) as DownloadItem[];
    if (Array.isArray(arr)) {
      for (const item of arr) {
        if (item.state === "downloading") {
          item.state = "cancelled";
        }
        downloads.set(item.id, item);
      }
      if (pruneMissingDownloads()) {
        persistDownloadsHistory();
      }
    }
  } catch {
    // ignore
  }
}

function persistDownloadsHistory(): void {
  try {
    const list = Array.from(downloads.values())
      .filter((item) => !ephemeralDownloadIds.has(item.id))
      .sort((a, b) => b.created_at - a.created_at);
    fs.writeFileSync(getDownloadsHistoryPath(), JSON.stringify(list.slice(0, 200), null, 2), "utf-8");
  } catch {
    // ignore
  }
}

const attachedDownloadSessions = new WeakSet<Electron.Session>();
const ephemeralDownloadIds = new Set<string>();

export function attachDownloadHandlerToSession(
  ses: Electron.Session,
  ephemeral = false
): void {
  if (attachedDownloadSessions.has(ses)) return;
  attachedDownloadSessions.add(ses);

  ses.on("will-download", (_event, item) => {
    const cfg = loadConfig();
    const dlSettings = cfg.download_settings;
    const baseDir =
      dlSettings?.download_dir || app.getPath("downloads") || path.join(os.homedir(), "Downloads");
    if (!fs.existsSync(baseDir)) {
      fs.mkdirSync(baseDir, { recursive: true });
    }

    const extensionInitiated = consumeExtensionInitiatedDownload(item.getURL());
    const rawFilename =
      extensionInitiated?.filename || item.getFilename() || `download-${Date.now()}`;
    const saveAs = extensionInitiated?.saveAs || Boolean(dlSettings?.ask_where_to_save);

    const buildDest = (name: string): string => {
      const safeName = path.basename(name) || `download-${Date.now()}`;
      let candidate = path.join(baseDir, safeName);
      if (fs.existsSync(candidate)) {
        const ext = path.extname(safeName);
        const stem = path.basename(safeName, ext);
        let idx = 1;
        while (fs.existsSync(candidate)) {
          candidate = path.join(baseDir, `${stem} (${idx})${ext}`);
          idx++;
        }
      }
      return candidate;
    };

    const initialDest = buildDest(rawFilename);

    if (!saveAs) {
      item.setSavePath(initialDest);
    } else {
      item.setSaveDialogOptions({ defaultPath: initialDest });
    }

    const interception = extensionInitiated
      ? null
      : beginExtensionDownloadInterception(ses, item);

    const proceedWithDownload = (suggestedFilename?: string): void => {
      let state = "";
      try {
        state = item.getState();
      } catch {
        // ignore
      }
      if (state === "cancelled") return;

      const suggestedSafe = suggestedFilename ? path.basename(suggestedFilename) : "";

      if (state === "completed") {
        let finalDest = item.getSavePath() || initialDest;
        if (suggestedSafe && !saveAs && suggestedSafe !== rawFilename) {
          const suggestedDest = buildDest(suggestedSafe);
          try {
            if (fs.existsSync(finalDest)) {
              fs.renameSync(finalDest, suggestedDest);
              finalDest = suggestedDest;
            }
          } catch {
            // keep original destination if rename fails
          }
        }
        const id = crypto.randomUUID();
        const record: DownloadItem = {
          id,
          filename: path.basename(finalDest),
          url: item.getURL(),
          destination: finalDest,
          total_bytes: item.getTotalBytes() || item.getReceivedBytes(),
          received_bytes: item.getReceivedBytes(),
          progress: 1,
          state: "completed",
          created_at: Date.now(),
        };
        downloads.set(id, record);
        if (ephemeral) {
          ephemeralDownloadIds.add(id);
        }
        emitToUI("download-started", { ...record });
        emitToUI("download-completed", { ...record });
        showDownloadToast(record, true);
        if (dlSettings?.open_folder_on_complete && record.destination) {
          shell.showItemInFolder(record.destination);
        }
        if (!ephemeral) {
          persistDownloadsHistory();
        }
        return;
      }

      if (suggestedSafe && !saveAs && suggestedSafe !== rawFilename) {
        try {
          item.cancel();
        } catch {
          // ignore
        }
        enqueueDirectDownload(item.getURL(), suggestedSafe);
        try {
          ses.downloadURL(item.getURL());
        } catch {
          // ignore
        }
        return;
      }

      let dest = initialDest;
      if (suggestedSafe && saveAs) {
        dest = buildDest(suggestedSafe);
      }

      const id = crypto.randomUUID();
      const record: DownloadItem = {
        id,
        filename: path.basename(dest),
        url: item.getURL(),
        destination: dest,
        total_bytes: item.getTotalBytes(),
        received_bytes: 0,
        progress: 0,
        state: "downloading",
        created_at: Date.now(),
      };
      downloads.set(id, record);
      if (ephemeral) {
        ephemeralDownloadIds.add(id);
      }
      activeHandles.set(id, item);
      emitToUI("download-started", { ...record });
      showDownloadToast(record, true);

      if (item.isPaused()) {
        try {
          item.resume();
        } catch {
          // ignore
        }
      }

      item.on("updated", (_ev, state) => {
        record.destination = item.getSavePath() || record.destination;
        record.filename = path.basename(record.destination);
        record.total_bytes = item.getTotalBytes();
        record.received_bytes = item.getReceivedBytes();
        record.progress =
          record.total_bytes > 0
            ? Math.min(1, Math.max(0, record.received_bytes / record.total_bytes))
            : 0;

        if (state === "progressing") {
          emitToUI("download-progress", { ...record });
          showDownloadToast(record, false);
        }
      });

      item.once("done", (_ev, state) => {
        activeHandles.delete(id);
        record.destination = item.getSavePath() || record.destination;
        record.filename = path.basename(record.destination);
        record.received_bytes = item.getReceivedBytes();
        if (state === "completed") {
          record.state = "completed";
          record.progress = 1;
          emitToUI("download-completed", { ...record });
          showDownloadToast(record, true);
          if (dlSettings?.open_folder_on_complete && record.destination) {
            shell.showItemInFolder(record.destination);
          }
        } else if (state === "cancelled") {
          record.state = "cancelled";
          dismissedProgressToastIds.delete(id);
          removeToastEntry(id);
          emitToUI("download-cancelled", { ...record });
        } else {
          record.state = "failed";
          record.error = `Download ${state}`;
          emitToUI("download-failed", { ...record });
          showDownloadToast(record, true);
        }
        if (!ephemeral) {
          persistDownloadsHistory();
        }
      });
    };

    if (!interception) {
      proceedWithDownload();
      return;
    }

    interception.then((decision) => {
      if (decision.action === "cancel") {
        try {
          const state = item.getState();
          if (state === "completed") {
            const completedPath = item.getSavePath() || initialDest;
            try {
              if (completedPath && fs.existsSync(completedPath)) {
                fs.unlinkSync(completedPath);
              }
            } catch {
              // ignore
            }
          } else {
            item.cancel();
          }
        } catch {
          try {
            item.cancel();
          } catch {
            // ignore
          }
        }
        return;
      }
      proceedWithDownload(decision.filename);
    });
  });
}

export function initDownloadHandler(): void {
  loadDownloadsHistory();
  registerDownloadToastIpc();
  attachDownloadHandlerToSession(session.defaultSession, false);
}

export function clearEphemeralDownloads(): void {
  if (ephemeralDownloadIds.size === 0) return;
  for (const id of ephemeralDownloadIds) {
    const handle = activeHandles.get(id);
    if (handle) {
      try {
        handle.cancel();
      } catch {
        // ignore
      }
      activeHandles.delete(id);
    }
    downloads.delete(id);
  }
  ephemeralDownloadIds.clear();
  emitToUI("downloads-cleared", {});
}

export function getDownloads(): DownloadItem[] {
  if (pruneMissingDownloads()) {
    persistDownloadsHistory();
  }
  return Array.from(downloads.values()).sort((a, b) => b.created_at - a.created_at);
}

export function clearDownloads(): void {
  for (const [id, item] of Array.from(downloads.entries())) {
    if (item.state !== "downloading") {
      downloads.delete(id);
    }
  }
  persistDownloadsHistory();
}

export function removeDownload(id: string): void {
  const item = downloads.get(id);
  if (!item || item.state === "downloading") return;
  downloads.delete(id);
  ephemeralDownloadIds.delete(id);
  persistDownloadsHistory();
}

export async function openDownloadFile(id: string): Promise<void> {
  const item = downloads.get(id);
  if (item?.destination && fs.existsSync(item.destination)) {
    await shell.openPath(item.destination);
  }
}

export async function openDownloadDir(customPath?: string | null): Promise<void> {
  if (customPath && fs.existsSync(customPath)) {
    if (fs.statSync(customPath).isDirectory()) {
      await shell.openPath(customPath);
    } else {
      shell.showItemInFolder(customPath);
    }
    return;
  }
  const cfg = loadConfig();
  const dir =
    cfg.download_settings?.download_dir ||
    app.getPath("downloads") ||
    path.join(os.homedir(), "Downloads");
  await shell.openPath(dir);
}

export async function selectDownloadDir(): Promise<string | null> {
  const cfg = loadConfig();
  const res = await dialog.showOpenDialog({
    title: "Select Download Folder",
    defaultPath: cfg.download_settings?.download_dir || app.getPath("downloads"),
    properties: ["openDirectory"],
  });
  if (res.canceled || res.filePaths.length === 0) return null;
  const chosen = res.filePaths[0];
  cfg.download_settings = {
    download_dir: chosen,
    ask_where_to_save: cfg.download_settings?.ask_where_to_save ?? false,
    open_folder_on_complete: cfg.download_settings?.open_folder_on_complete ?? false,
    notification_timeout_secs: cfg.download_settings?.notification_timeout_secs ?? 5,
  };
  saveConfig(cfg);
  return chosen;
}

export function cancelDownload(id: string): void {
  const handle = activeHandles.get(id);
  if (handle) {
    handle.cancel();
  }
}
