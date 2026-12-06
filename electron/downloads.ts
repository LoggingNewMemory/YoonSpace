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

import { app, dialog, session, shell, type DownloadItem as ElectronDownloadItem } from "electron";
import * as crypto from "crypto";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import type { DownloadItem } from "../src/types";
import { emitToUI, getUserDataDir } from "./state";
import { loadConfig, saveConfig } from "./storage";

const downloads = new Map<string, DownloadItem>();
const activeHandles = new Map<string, ElectronDownloadItem>();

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
