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

import { execFileSync } from "child_process";
import { type BaseWindow, BrowserWindow, dialog, session, type WebContents, WebContentsView } from "electron";
import { ElectronChromeExtensions } from "electron-chrome-extensions";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import type { ExtensionItem } from "../src/types";
import { emitToUI, ensureDir, getMainWindow, getUserDataDir } from "./state";

let chromeExtInstance: ElectronChromeExtensions | null = null;

export function getChromeExtensions(): ElectronChromeExtensions {
  if (!chromeExtInstance) {
    chromeExtInstance = new ElectronChromeExtensions({
      session: session.defaultSession,
      createTab: async (details) => {
        const win = getMainWindow();
        if (details.url && /^https?:\/\//i.test(details.url)) {
          emitToUI("webview-new-tab-requested", {
            url: details.url,
            background: details.active === false,
          });
        }
        const dummyWin = win ?? new BrowserWindow({ show: false });
        return [dummyWin instanceof BrowserWindow ? dummyWin.webContents : ({} as WebContents), dummyWin];
      },
    });
  }
  return chromeExtInstance;
}

export function trackExtensionTab(wc: WebContents, win: BaseWindow | null): void {
  if (!win) return;
  try {
    getChromeExtensions().addTab(wc, win);
  } catch {}
}

export function selectExtensionTab(wc: WebContents): void {
  try {
    getChromeExtensions().selectTab(wc);
  } catch {}
}

export function untrackExtensionTab(wc: WebContents): void {
  try {
    getChromeExtensions().removeTab(wc);
  } catch {}
}

export function getExtensionContextMenuItems(
  wc: WebContents,
  params: Electron.ContextMenuParams
): Electron.MenuItem[] {
  try {
    return getChromeExtensions().getContextMenuItems(wc, params);
  } catch {
    return [];
  }
}

interface StoredExtensionRecord {
  id: string;
  name: string;
  version: string;
  description?: string;
  path: string;
  enabled: boolean;
  pinned?: boolean;
  popupPath?: string;
  optionsPath?: string;
  iconDataUrl?: string;
  source: "webstore" | "unpacked";
}

function getExtensionsRootDir(): string {
  return ensureDir(path.join(getUserDataDir(), "extensions"));
}

function getRegistryPath(): string {
  return path.join(getExtensionsRootDir(), "registry.json");
}

function loadRegistry(): StoredExtensionRecord[] {
  const p = getRegistryPath();
  if (!fs.existsSync(p)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(p, "utf-8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveRegistry(items: StoredExtensionRecord[]): void {
  const p = getRegistryPath();
  const tmp = `${p}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(items, null, 2), "utf-8");
  fs.renameSync(tmp, p);
}

function resolveLocalizedMsg(extDir: string, value?: string): string | undefined {
  if (!value) return value;
  if (value.startsWith("__MSG_") && value.endsWith("__")) {
    const key = value.slice(6, -2);
    for (const lang of ["en", "en_US"]) {
      const msgFile = path.join(extDir, "_locales", lang, "messages.json");
      if (fs.existsSync(msgFile)) {
        try {
          const msgs = JSON.parse(fs.readFileSync(msgFile, "utf-8")) as Record<
            string,
            { message?: string }
          >;
          const found =
            msgs[key]?.message ||
            Object.entries(msgs).find(([k]) => k.toLowerCase() === key.toLowerCase())?.[1]?.message;
          if (found) return found;
        } catch {}
      }
    }
  }
  return value;
}

function ensureExtensionCompatShim(extDir: string): void {
  const manifestPath = path.join(extDir, "manifest.json");
  if (!fs.existsSync(manifestPath)) return;
  try {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf-8")) as {
      background?: { service_worker?: string; scripts?: string[] };
    };
    const bgRel = manifest.background?.service_worker || manifest.background?.scripts?.[0];
    if (!bgRel) return;
    const bgPath = path.join(extDir, bgRel);
    if (!fs.existsSync(bgPath)) return;
    const content = fs.readFileSync(bgPath, "utf-8");
    const marker = "/* __YOONSPACE_CHROME_SHIM__ */";
    if (content.includes(marker)) return;

    const shim = `${marker}
(function(){
  if (typeof chrome === "undefined") return;
  chrome.extension = chrome.extension || {};
  if (typeof chrome.extension.isAllowedFileSchemeAccess !== "function") {
    chrome.extension.isAllowedFileSchemeAccess = function(cb){ if (typeof cb === "function") cb(true); return Promise.resolve(true); };
  }
  if (typeof chrome.extension.isAllowedIncognitoAccess !== "function") {
    chrome.extension.isAllowedIncognitoAccess = function(cb){ if (typeof cb === "function") cb(false); return Promise.resolve(false); };
  }
  if (!chrome.fontSettings) {
    chrome.fontSettings = {
      getFontList: function(cb){
        var list = [{ fontId: "sans-serif", displayName: "Sans Serif" }, { fontId: "serif", displayName: "Serif" }, { fontId: "monospace", displayName: "Monospace" }];
        if (typeof cb === "function") cb(list);
        return Promise.resolve(list);
      }
    };
  }
  if (!chrome.contextMenus) {
    chrome.contextMenus = { create: function(){}, update: function(){}, remove: function(){}, removeAll: function(){}, onClicked: { addListener: function(){} } };
  }
  if (!chrome.commands) {
    chrome.commands = { getAll: function(cb){ if (typeof cb === "function") cb([]); return Promise.resolve([]); }, onCommand: { addListener: function(){} } };
  }
})();
`;
    fs.writeFileSync(bgPath, shim + content, "utf-8");
  } catch {
    // non-fatal
  }
}

function readManifestMeta(extDir: string): {
  name: string;
  version: string;
  description?: string;
  popupPath?: string;
  optionsPath?: string;
  iconDataUrl?: string;
} {
  const manifestPath = path.join(extDir, "manifest.json");
  if (!fs.existsSync(manifestPath)) {
    throw new Error("manifest.json not found in extension folder");
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf-8")) as {
    name?: string;
    version?: string;
    description?: string;
    action?: { default_popup?: string };
    browser_action?: { default_popup?: string };
    page_action?: { default_popup?: string };
    options_page?: string;
    options_ui?: { page?: string };
    icons?: Record<string, string>;
  };

  const name = resolveLocalizedMsg(extDir, manifest.name) || path.basename(extDir);
  const description = resolveLocalizedMsg(extDir, manifest.description);

  let iconDataUrl: string | undefined;
  if (manifest.icons) {
    const sizes = Object.keys(manifest.icons)
      .map((s) => Number(s))
      .filter((n) => Number.isFinite(n))
      .sort((a, b) => b - a);
    const bestKey = sizes.length > 0 ? String(sizes[0]) : Object.keys(manifest.icons)[0];
    const relIcon = bestKey ? manifest.icons[bestKey] : undefined;
    if (relIcon) {
      const iconFull = path.join(extDir, relIcon);
      if (fs.existsSync(iconFull)) {
        try {
          const ext = path.extname(iconFull).toLowerCase().replace(".", "") || "png";
          const buf = fs.readFileSync(iconFull);
          iconDataUrl = `data:image/${ext};base64,${buf.toString("base64")}`;
        } catch {}
      }
    }
  }

  const popupPath =
    manifest.action?.default_popup ||
    manifest.browser_action?.default_popup ||
    manifest.page_action?.default_popup;
  const optionsPath = manifest.options_ui?.page || manifest.options_page;

  return {
    name,
    version: manifest.version || "1.0.0",
    description,
    popupPath,
    optionsPath,
    iconDataUrl,
  };
}

async function loadIntoSession(record: StoredExtensionRecord): Promise<string> {
  ensureExtensionCompatShim(record.path);
  const ses = session.defaultSession;
  const loaded = await ses.extensions.loadExtension(record.path, { allowFileAccess: true });
  return loaded.id;
}

export async function initExtensions(): Promise<void> {
  getChromeExtensions();
  const list = loadRegistry();
  let changed = false;
  for (const item of list) {
    if (!item.enabled || !fs.existsSync(item.path)) continue;
    try {
      const meta = readManifestMeta(item.path);
      if (meta.description && item.description !== meta.description) {
        item.description = meta.description;
        changed = true;
      }
      const loadedId = await loadIntoSession(item);
      if (loadedId && loadedId !== item.id) {
        item.id = loadedId;
        changed = true;
      }
    } catch (err) {
      console.warn(`Failed to load extension ${item.name}:`, err);
    }
  }
  if (changed) saveRegistry(list);
}

export function listExtensions(): ExtensionItem[] {
  return loadRegistry().map((r) => ({
    id: r.id,
    name: r.name,
    version: r.version,
    description: r.description,
    path: r.path,
    enabled: r.enabled,
    pinned: r.pinned !== false,
    has_popup: Boolean(r.popupPath),
    has_options: Boolean(r.optionsPath),
    icon_data_url: r.iconDataUrl,
    source: r.source,
  }));
}

export async function installUnpackedExtension(): Promise<ExtensionItem | null> {
  const res = await dialog.showOpenDialog({
    title: "Select Unpacked Chrome Extension Folder",
    defaultPath: os.homedir(),
    properties: ["openDirectory"],
  });
  if (res.canceled || res.filePaths.length === 0) return null;
  const folder = res.filePaths[0];
  ensureExtensionCompatShim(folder);
  const meta = readManifestMeta(folder);

  const loaded = await session.defaultSession.extensions.loadExtension(folder, {
    allowFileAccess: true,
  });

  const list = loadRegistry().filter((r) => r.id !== loaded.id && r.path !== folder);
  const record: StoredExtensionRecord = {
    id: loaded.id,
    name: meta.name,
    version: meta.version,
    description: meta.description,
    path: folder,
    enabled: true,
    pinned: true,
    popupPath: meta.popupPath,
    optionsPath: meta.optionsPath,
    iconDataUrl: meta.iconDataUrl,
    source: "unpacked",
  };
  list.push(record);
  saveRegistry(list);
  emitToUI("extensions-changed");
  return listExtensions().find((x) => x.id === record.id) ?? null;
}

function extractWebStoreId(input: string): string | null {
  const trimmed = input.trim();
  if (/^[a-p]{32}$/i.test(trimmed)) return trimmed.toLowerCase();
  const match = trimmed.match(/\/([a-p]{32})(?:[/?#]|$)/i) || trimmed.match(/([a-p]{32})/i);
  return match ? match[1].toLowerCase() : null;
}

function crxBufferToZipBuffer(buf: Buffer): Buffer {
  if (buf.length < 16 || buf.subarray(0, 4).toString("ascii") !== "Cr24") {
    // Already a raw ZIP
    if (buf.length >= 2 && buf[0] === 0x50 && buf[1] === 0x4b) {
      return buf;
    }
    throw new Error("Downloaded file is not a valid CRX or ZIP archive");
  }
  const version = buf.readUInt32LE(4);
  if (version === 3) {
    const headerSize = buf.readUInt32LE(8);
    return buf.subarray(12 + headerSize);
  }
  if (version === 2) {
    const pubKeyLen = buf.readUInt32LE(8);
    const sigLen = buf.readUInt32LE(12);
    return buf.subarray(16 + pubKeyLen + sigLen);
  }
  throw new Error(`Unsupported CRX version: ${version}`);
}

function extractZipToDir(zipPath: string, destDir: string): void {
  ensureDir(destDir);
  try {
    execFileSync("unzip", ["-oq", zipPath, "-d", destDir], { timeout: 15000 });
    return;
  } catch {
    execFileSync("python3", ["-m", "zipfile", "-e", zipPath, destDir], { timeout: 15000 });
  }
}

export async function installWebStoreExtension(urlOrId: string): Promise<ExtensionItem> {
  const extId = extractWebStoreId(urlOrId);
  if (!extId) {
    throw new Error("Invalid Chrome Web Store URL or extension ID");
  }

  const crxUrl = `https://clients2.google.com/service/update2/crx?response=redirect&prodversion=134.0.0.0&acceptformat=crx2,crx3&x=id%3D${extId}%26uc`;
  const res = await fetch(crxUrl, {
    redirect: "follow",
    headers: {
      "User-Agent":
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
    },
  });
  if (!res.ok) {
    throw new Error(`Failed to download extension (${res.status})`);
  }
  const crxBuf = Buffer.from(await res.arrayBuffer());
  const zipBuf = crxBufferToZipBuffer(crxBuf);

  const destDir = path.join(getExtensionsRootDir(), extId);
  if (fs.existsSync(destDir)) {
    fs.rmSync(destDir, { recursive: true, force: true });
  }
  const tmpZip = path.join(os.tmpdir(), `yoonspace-ext-${extId}-${Date.now()}.zip`);
  fs.writeFileSync(tmpZip, zipBuf);
  try {
    extractZipToDir(tmpZip, destDir);
  } finally {
    if (fs.existsSync(tmpZip)) fs.unlinkSync(tmpZip);
  }

  ensureExtensionCompatShim(destDir);
  const meta = readManifestMeta(destDir);
  const loaded = await session.defaultSession.extensions.loadExtension(destDir, {
    allowFileAccess: true,
  });

  const list = loadRegistry().filter((r) => r.id !== loaded.id && r.id !== extId);
  const record: StoredExtensionRecord = {
    id: loaded.id,
    name: meta.name,
    version: meta.version,
    description: meta.description,
    path: destDir,
    enabled: true,
    pinned: true,
    popupPath: meta.popupPath,
    optionsPath: meta.optionsPath,
    iconDataUrl: meta.iconDataUrl,
    source: "webstore",
  };
  list.push(record);
  saveRegistry(list);
  emitToUI("extensions-changed");

  return listExtensions().find((x) => x.id === record.id)!;
}

export async function toggleExtension(id: string, enabled: boolean): Promise<boolean> {
  const list = loadRegistry();
  const item = list.find((r) => r.id === id);
  if (!item) return false;
  item.enabled = enabled;
  if (enabled) {
    const loadedId = await loadIntoSession(item);
    item.id = loadedId;
  } else {
    closeExtensionPopup();
    try {
      session.defaultSession.extensions.removeExtension(item.id);
    } catch {}
  }
  saveRegistry(list);
  emitToUI("extensions-changed");
  return enabled;
}

export function setExtensionPinned(id: string, pinned: boolean): boolean {
  const list = loadRegistry();
  const item = list.find((r) => r.id === id);
  if (!item) return false;
  item.pinned = pinned;
  if (!pinned && extPopupExtId === id) {
    closeExtensionPopup();
  }
  saveRegistry(list);
  emitToUI("extensions-changed");
  return pinned;
}

export function removeExtension(id: string): void {
  closeExtensionPopup();
  const list = loadRegistry();
  const item = list.find((r) => r.id === id);
  if (item) {
    try {
      session.defaultSession.extensions.removeExtension(item.id);
    } catch {}
    if (item.source === "webstore" && fs.existsSync(item.path)) {
      try {
        fs.rmSync(item.path, { recursive: true, force: true });
      } catch {}
    }
  }
  saveRegistry(list.filter((r) => r.id !== id));
  emitToUI("extensions-changed");
}

let extPopupView: WebContentsView | null = null;
let extPopupExtId: string | null = null;
let extPopupOpenedAt = 0;

export function closeExtensionPopup(): void {
  const win = getMainWindow();
  if (win && extPopupView) {
    try {
      if (win.contentView.children.includes(extPopupView)) {
        win.contentView.removeChildView(extPopupView);
      }
    } catch {}
  }
  extPopupExtId = null;
}

export function openExtensionPopup(id: string, mode: "popup" | "options" = "popup"): void {
  const win = getMainWindow();
  const item = loadRegistry().find((r) => r.id === id);
  if (!win || !item || !item.enabled) return;
  const rel = mode === "options" ? item.optionsPath || item.popupPath : item.popupPath || item.optionsPath;
  if (!rel) return;

  // Toggle closed if clicking the same extension icon again
  if (extPopupExtId === id && extPopupView && win.contentView.children.includes(extPopupView)) {
    closeExtensionPopup();
    return;
  }

  const targetUrl = `chrome-extension://${item.id}/${rel.replace(/^\/+/, "")}`;

  const positionPopup = (w: number, h: number) => {
    const curWin = getMainWindow();
    if (!curWin || !extPopupView) return;
    const wb = curWin.getContentBounds();
    const maxW = Math.max(200, wb.width - 24);
    const maxH = Math.max(200, wb.height - 96);
    const targetW = Math.max(100, Math.min(maxW, Math.ceil(w)));
    const targetH = Math.max(100, Math.min(maxH, Math.ceil(h)));
    const x = Math.max(12, wb.width - targetW - 14);
    const y = 84;
    extPopupView.setBounds({ x, y, width: targetW, height: targetH });
  };

  const defaultW = mode === "options" ? 500 : 320;
  const defaultH = mode === "options" ? 560 : 510;
  let lastPreferredW = defaultW;
  let lastPreferredH = defaultH;
  let revealTimer: NodeJS.Timeout | null = null;

  if (!extPopupView || extPopupView.webContents.isDestroyed()) {
    extPopupView = new WebContentsView({
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
        enablePreferredSizeMode: true,
      },
    });
    extPopupView.setBackgroundColor("#00000000");
    extPopupView.webContents.on("before-input-event", (ev, input) => {
      if (input.type === "keyDown" && input.key === "Escape") {
        ev.preventDefault();
        closeExtensionPopup();
      }
    });
    extPopupView.webContents.on("blur", () => {
      if (Date.now() - extPopupOpenedAt > 250) {
        closeExtensionPopup();
      }
    });
  }

  extPopupView.webContents.removeAllListeners("preferred-size-changed");
  extPopupView.webContents.on("preferred-size-changed", (_ev, preferredSize) => {
    if (preferredSize.width > 0 && preferredSize.height > 0) {
      lastPreferredW = preferredSize.width;
      lastPreferredH = preferredSize.height;
      if (extPopupView?.getVisible()) {
        positionPopup(lastPreferredW, lastPreferredH);
      }
    }
  });

  try {
    if (win.contentView.children.includes(extPopupView)) {
      win.contentView.removeChildView(extPopupView);
    }
  } catch {}
  extPopupView.setVisible(false);
  win.contentView.addChildView(extPopupView);
  positionPopup(defaultW, defaultH);

  extPopupExtId = id;
  extPopupOpenedAt = Date.now();

  extPopupView.webContents.once("did-finish-load", () => {
    if (!extPopupView || extPopupView.webContents.isDestroyed()) return;
    if (revealTimer) clearTimeout(revealTimer);
    revealTimer = setTimeout(() => {
      if (!extPopupView || extPopupView.webContents.isDestroyed() || extPopupExtId !== id) return;
      positionPopup(lastPreferredW, lastPreferredH);
      extPopupOpenedAt = Date.now();
      extPopupView.setVisible(true);
      if (win?.isFocused()) {
        extPopupView.webContents.focus();
      }
    }, 60);
  });

  void extPopupView.webContents.loadURL(targetUrl);
}
