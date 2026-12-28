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

import type { BaseWindow, WebContentsView } from "electron";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

let mainWindow: BaseWindow | null = null;
let uiView: WebContentsView | null = null;

export function setMainWindow(win: BaseWindow, ui: WebContentsView): void {
  mainWindow = win;
  uiView = ui;
}

export function clearMainWindow(win?: BaseWindow | null): void {
  if (win && mainWindow && mainWindow !== win) return;
  mainWindow = null;
  uiView = null;
}

export function getMainWindow(): BaseWindow | null {
  return mainWindow;
}

export function getUIView(): WebContentsView | null {
  return uiView;
}

export function emitToUI(eventName: string, payload?: unknown): void {
  if (!uiView || uiView.webContents.isDestroyed()) return;
  try {
    uiView.webContents.send("yoonspace:event", {
      event: eventName,
      payload,
    });
  } catch (err) {
    console.warn(`emitToUI(${eventName}) failed:`, err);
  }
}

export function ensureDir(dirPath: string): string {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
  return dirPath;
}

export function getConfigDir(): string {
  const xdg = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
  return ensureDir(path.join(xdg, "yoonspace"));
}

export function getUserDataDir(): string {
  const xdg = process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share");
  return ensureDir(path.join(xdg, "yoonspace"));
}

export function getCacheDir(): string {
  const xdg = process.env.XDG_CACHE_HOME || path.join(os.homedir(), ".cache");
  return ensureDir(path.join(xdg, "yoonspace"));
}

export function getFaviconCacheDir(): string {
  return ensureDir(path.join(getCacheDir(), "favicons"));
}

export function getResourcePath(...segments: string[]): string {
  // In dev: project root/resources/...; in packaged app: process.resourcesPath/resources/...
  const devPath = path.join(process.cwd(), "resources", ...segments);
  if (fs.existsSync(devPath)) return devPath;
  const relPath = path.join(__dirname, "..", "..", "resources", ...segments);
  if (fs.existsSync(relPath)) return relPath;
  const prodPath = path.join(process.resourcesPath || process.cwd(), "resources", ...segments);
  if (fs.existsSync(prodPath)) return prodPath;
  return devPath;
}

export const FIREFOX_AUTH_UA =
  "Mozilla/5.0 (X11; Linux x86_64; rv:145.0) Gecko/20100101 Firefox/145.0";

export function getChromeVersionFull(): string {
  return process.versions.chrome || "140.0.0.0";
}

export function getChromeVersionMajor(): string {
  return getChromeVersionFull().split(".")[0] || "140";
}

let cleanChromeUa = `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${getChromeVersionFull()} Safari/537.36`;

export function setCleanChromeUa(ua: string): void {
  cleanChromeUa = ua;
}

export function getCleanChromeUa(): string {
  return cleanChromeUa;
}

export function isGoogleAuthUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    return /^(accounts|myaccount|consent|gds)\.(google|youtube)\./i.test(u.hostname);
  } catch {
    return false;
  }
}

export function isAuthFlowUrl(rawUrl: string): boolean {
  if (isGoogleAuthUrl(rawUrl)) return true;
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase();
    const p = u.pathname.toLowerCase();
    return (
      /^(login|auth|oauth|sso|accounts|signin)\./.test(host) ||
      /\/(oauth2?|signin|login\/oauth|auth\/login)/.test(p)
    );
  } catch {
    return false;
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val < 10 && idx > 0 ? val.toFixed(1) : Math.round(val)} ${units[idx]}`;
}
