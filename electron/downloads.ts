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

import { app, dialog, ipcMain, session, shell, type DownloadItem as ElectronDownloadItem } from "electron";
import * as crypto from "crypto";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import type { DownloadItem } from "../src/types";
import { OverlayView } from "./overlayView";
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
    overflow: hidden;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    color: #e5e2e1;
    user-select: none;
  }
  .card {
    position: relative;
    width: 100%;
    height: 100%;
    background: rgba(23, 23, 25, 0.96);
    border: 1px solid #35353a;
    border-radius: 12px;
    padding: 11px 12px 10px 12px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    box-shadow: 0 12px 28px rgba(0, 0, 0, 0.55);
    overflow: hidden;
    animation: slideIn 220ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
  }
  @keyframes slideIn {
    from { opacity: 0; transform: translateY(-8px) scale(0.97); }
    to { opacity: 1; transform: translateY(0) scale(1); }
  }
  .top {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    min-width: 0;
  }
  .icon-wrap {
    width: 32px;
    height: 32px;
    border-radius: 9px;
    background: rgba(74, 222, 128, 0.14);
    border: 1px solid rgba(74, 222, 128, 0.32);
    color: #4ade80;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .meta {
    flex: 1;
    min-width: 0;
  }
  .label {
    font-size: 10.5px;
    font-weight: 600;
    letter-spacing: 0.03em;
    text-transform: uppercase;
    color: #4ade80;
    line-height: 1.2;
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
  .timer-bar {
    position: absolute;
    left: 0;
    bottom: 0;
    height: 2px;
    width: 100%;
    background: linear-gradient(90deg, #f85e2a, #4ade80);
    transform-origin: left center;
  }
</style>
</head>
<body>
  <div id="card" class="card">
    <div class="top">
      <div class="icon-wrap">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="20 6 9 17 4 12"></polyline>
        </svg>
      </div>
      <div class="meta">
        <div class="label">Download complete</div>
        <div id="dl-name" class="filename"></div>
        <div id="dl-size" class="size"></div>
      </div>
      <button id="btn-dismiss" class="close-btn" title="Dismiss" aria-label="Dismiss">
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
          <path d="M2 2L10 10M10 2L2 10"/>
        </svg>
      </button>
    </div>
    <div class="actions">
      <button id="btn-folder" class="btn">Show in Folder</button>
      <button id="btn-open" class="btn btn-primary">Open</button>
    </div>
    <div id="timer-bar" class="timer-bar"></div>
  </div>
<script>
  let currentId = "";
  const card = document.getElementById("card");
  const nameEl = document.getElementById("dl-name");
  const sizeEl = document.getElementById("dl-size");
  const timerBar = document.getElementById("timer-bar");

  window.__updateDownloadToast = function(data) {
    currentId = data.id || "";
    nameEl.textContent = data.filename || "File downloaded";
    nameEl.title = data.filename || "";
    sizeEl.textContent = data.sizeText || "";
    card.style.animation = "none";
    void card.offsetWidth;
    card.style.animation = "slideIn 220ms cubic-bezier(0.22, 1, 0.36, 1) forwards";
    timerBar.style.transition = "none";
    timerBar.style.transform = "scaleX(1)";
    void timerBar.offsetWidth;
    timerBar.style.transition = "transform 5500ms linear";
    timerBar.style.transform = "scaleX(0)";
  };

  document.getElementById("btn-open").addEventListener("click", () => {
    if (currentId) window.downloadToastBridge?.openFile(currentId);
  });
  document.getElementById("btn-folder").addEventListener("click", () => {
    if (currentId) window.downloadToastBridge?.showInFolder(currentId);
  });
  document.getElementById("btn-dismiss").addEventListener("click", () => {
    window.downloadToastBridge?.dismiss();
  });
  card.addEventListener("mouseenter", () => {
    timerBar.style.transition = "none";
    window.downloadToastBridge?.setHover(true);
  });
  card.addEventListener("mouseleave", () => {
    timerBar.style.transition = "transform 2500ms linear";
    timerBar.style.transform = "scaleX(0)";
    window.downloadToastBridge?.setHover(false);
  });
</script>
</body>
</html>`;

let downloadToastOverlay: OverlayView | null = null;
let downloadToastTimer: NodeJS.Timeout | null = null;
let downloadToastIpcRegistered = false;

function formatToastBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(sizes.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  const val = parseFloat((bytes / Math.pow(k, i)).toFixed(1));
  return `${val} ${sizes[i]}`;
}

function getDownloadToastOverlay(): OverlayView {
  if (!downloadToastOverlay) {
    downloadToastOverlay = new OverlayView({
      html: DOWNLOAD_TOAST_HTML,
      preload: path.join(__dirname, "downloadToastPreload.js"),
      backgroundColor: "#00000000",
    });
  }
  return downloadToastOverlay;
}

export function hideDownloadToast(): void {
  if (downloadToastTimer) {
    clearTimeout(downloadToastTimer);
    downloadToastTimer = null;
  }
  downloadToastOverlay?.hide();
}

function scheduleDownloadToastDismiss(ms = 5500): void {
  if (downloadToastTimer) clearTimeout(downloadToastTimer);
  downloadToastTimer = setTimeout(() => {
    downloadToastTimer = null;
    downloadToastOverlay?.hide();
  }, ms);
}

function showDownloadCompleteToast(record: DownloadItem): void {
  const win = getMainWindow();
  if (!win || win.isDestroyed()) return;
  const winBounds = win.getContentBounds();
  const width = 336;
  const height = 104;
  const x = Math.max(12, winBounds.width - width - 16);
  const y = 88;
  const sizeBytes = record.received_bytes > 0 ? record.received_bytes : record.total_bytes;
  const payload = JSON.stringify({
    id: record.id,
    filename: record.filename,
    sizeText: formatToastBytes(sizeBytes),
  });
  getDownloadToastOverlay().show(
    { x, y, width, height },
    `window.__updateDownloadToast && window.__updateDownloadToast(${payload});`
  );
  scheduleDownloadToastDismiss(5500);
}

function registerDownloadToastIpc(): void {
  if (downloadToastIpcRegistered) return;
  downloadToastIpcRegistered = true;
  ipcMain.on(
    "yoonspace:download-toast-action",
    (
      _event,
      payload: { type: "open" | "folder" | "dismiss" | "hover"; id?: string; hovering?: boolean }
    ) => {
      if (!payload) return;
      if (payload.type === "dismiss") {
        hideDownloadToast();
        return;
      }
      if (payload.type === "hover") {
        if (payload.hovering) {
          if (downloadToastTimer) {
            clearTimeout(downloadToastTimer);
            downloadToastTimer = null;
          }
        } else {
          scheduleDownloadToastDismiss(2500);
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
      }
      hideDownloadToast();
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

    const id = crypto.randomUUID();
    const filename = item.getFilename() || `download-${Date.now()}`;
    let dest = path.join(baseDir, filename);

    // Avoid overwriting existing files
    if (fs.existsSync(dest)) {
      const ext = path.extname(filename);
      const stem = path.basename(filename, ext);
      let idx = 1;
      while (fs.existsSync(dest)) {
        dest = path.join(baseDir, `${stem} (${idx})${ext}`);
        idx++;
      }
    }

    if (!dlSettings?.ask_where_to_save) {
      item.setSavePath(dest);
    } else {
      item.setSaveDialogOptions({ defaultPath: dest });
    }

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
        showDownloadCompleteToast(record);
        if (dlSettings?.open_folder_on_complete && record.destination) {
          shell.showItemInFolder(record.destination);
        }
      } else if (state === "cancelled") {
        record.state = "cancelled";
        emitToUI("download-cancelled", { ...record });
      } else {
        record.state = "failed";
        record.error = `Download ${state}`;
        emitToUI("download-failed", { ...record });
      }
      if (!ephemeral) {
        persistDownloadsHistory();
      }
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
