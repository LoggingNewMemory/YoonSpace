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

import { BaseWindow, clipboard, ipcMain, screen, WebContentsView } from "electron";
import * as fs from "fs";
import * as path from "path";
import {
  createOmnibarOverlay,
  renderOmnibarPopupOn,
  type OmnibarPopupItem,
} from "./omnibarOverlay";
import { OverlayView } from "./overlayView";
import { emitToUI, getMainWindow, getResourcePath } from "./state";
import {
  getSearchSuggestions,
  listBookmarks,
  listHistory,
  loadConfig,
} from "./storage";
import {
  createPopoutWebView,
  extractViewForPopout,
  normalizeUrl,
  reattachViewFromPopout,
} from "./webviewManager";

interface PopoutAccentPalette {
  accent: string;
  accentRgb: string;
  accentSoft: string;
}

const THEME_ACCENT_PALETTES: Record<string, PopoutAccentPalette> = {
  default: { accent: "#f85e2a", accentRgb: "248, 94, 42", accentSoft: "#ffb59e" },
  nekopara: { accent: "#f472b6", accentRgb: "244, 114, 182", accentSoft: "#ffd6e8" },
  blue_archive: { accent: "#38bdf8", accentRgb: "56, 189, 248", accentSoft: "#bae6fd" },
  arknights: { accent: "#22d3ee", accentRgb: "34, 211, 238", accentSoft: "#a5f3fc" },
  arknights_endfield: { accent: "#eaff00", accentRgb: "234, 255, 0", accentSoft: "#f5ff8a" },
  zzz: { accent: "#ff2e63", accentRgb: "255, 46, 99", accentSoft: "#ff9eb8" },
  genshin_impact: { accent: "#fbbf24", accentRgb: "251, 191, 36", accentSoft: "#fde68a" },
  honkai_star_rail: { accent: "#f3d082", accentRgb: "243, 208, 130", accentSoft: "#fae4b0" },
  umamusume: { accent: "#4ade80", accentRgb: "74, 222, 128", accentSoft: "#bbf7d0" },
};

const FORBIDDEN_ACCENT_PALETTE: PopoutAccentPalette = {
  accent: "#c084fc",
  accentRgb: "192, 132, 252",
  accentSoft: "#e9d5ff",
};

function resolvePopoutPalette(isForbidden: boolean): PopoutAccentPalette {
  if (isForbidden) return FORBIDDEN_ACCENT_PALETTE;
  const theme = loadConfig().theme || "default";
  return THEME_ACCENT_PALETTES[theme] || THEME_ACCENT_PALETTES.default;
}

const HEADER_HEIGHT = 70; // 32px spacious drag/tab strip + 38px compact nav bar
const NATIVE_DOCK_TOP_ZONE = 112;
const NATIVE_DOCK_LEFT_ZONE = 96;
const LINUX_SETTLE_DOCK_MS = 460;
const NATIVE_DOCK_ARM_DELAY_MS = 900;

function isWaylandSession(): boolean {
  return (
    process.platform === "linux" &&
    Boolean(process.env.WAYLAND_DISPLAY) &&
    process.env.ELECTRON_OZONE_PLATFORM_HINT !== "x11" &&
    !process.argv.includes("--ozone-platform=x11")
  );
}

export function isCursorOutsideMainWindow(): boolean {
  if (isWaylandSession()) {
    // On Wayland, global window/cursor coordinates are unavailable (often reported as 0,0)
    return false;
  }
  const mainWin = getMainWindow();
  if (!mainWin || mainWin.isDestroyed() || !mainWin.isVisible() || mainWin.isMinimized()) {
    return false;
  }
  const cursor = screen.getCursorScreenPoint();
  const mb = mainWin.getBounds();
  return (
    cursor.x < mb.x ||
    cursor.y < mb.y ||
    cursor.x >= mb.x + mb.width ||
    cursor.y >= mb.y + mb.height
  );
}

interface PopoutEntry {
  win: BaseWindow;
  headerView: WebContentsView;
  contentView: WebContentsView;
  omnibarOverlay: OverlayView;
  omnibarItems: OmnibarPopupItem[];
  omnibarActiveIndex: number;
  omnibarQuery: string;
  omnibarOpen: boolean;
  omnibarRect: { x: number; y: number; width: number } | null;
  omnibarRemoteTimer: ReturnType<typeof setTimeout> | null;
  omnibarRemoteSeq: number;
  isForbidden: boolean;
  favicon: string;
  isLoading: boolean;
  reattaching: boolean;
  isTabPillDragging: boolean;
  tabDragOffsetX: number;
  tabDragOffsetY: number;
  isHoveringDock: boolean;
  nativeDockArmedAt: number;
  nativeDockSettleTimer: ReturnType<typeof setTimeout> | null;
  pushState: () => void;
  detachContentListeners: () => void;
}

const popoutWindows = new Map<number, PopoutEntry>();
let ipcRegistered = false;
let mainForbiddenMode = false;
let dockOverlayOwnerWinId: number | null = null;
let dockOverlay: OverlayView | null = null;
let respawnMainWindowHandler: (() => void) | null = null;

export function setPopoutMainForbiddenMode(enabled: boolean): void {
  mainForbiddenMode = Boolean(enabled);
}

export function setPopoutRespawnMainHandler(handler: () => void): void {
  respawnMainWindowHandler = handler;
}

export function syncPopoutTheme(): void {
  for (const entry of popoutWindows.values()) {
    if (!entry.win.isDestroyed()) {
      entry.pushState();
      if (entry.omnibarOpen) {
        renderPopoutOmnibar(entry);
      }
    }
  }
}

export function syncPopoutDockAvailability(): void {
  for (const entry of popoutWindows.values()) {
    if (entry.win.isDestroyed()) continue;
    if (!hasMainWindowForDock(entry)) {
      setDockHoverState(entry, false);
      if (entry.isTabPillDragging) {
        entry.isTabPillDragging = false;
      }
    }
    entry.pushState();
  }
}

export function getPopoutWindows(): BaseWindow[] {
  const windows: BaseWindow[] = [];
  for (const entry of popoutWindows.values()) {
    if (!entry.win.isDestroyed()) {
      windows.push(entry.win);
    }
  }
  return windows;
}

export function getPopoutWindowForWebContents(wcId: number): BaseWindow | null {
  for (const entry of popoutWindows.values()) {
    if (entry.win.isDestroyed()) continue;
    if (
      (!entry.contentView.webContents.isDestroyed() &&
        entry.contentView.webContents.id === wcId) ||
      (!entry.headerView.webContents.isDestroyed() &&
        entry.headerView.webContents.id === wcId)
    ) {
      return entry.win;
    }
  }
  return null;
}

export function focusPopoutUrlBar(wcId: number): boolean {
  for (const entry of popoutWindows.values()) {
    if (entry.win.isDestroyed()) continue;
    if (
      !entry.contentView.webContents.isDestroyed() &&
      entry.contentView.webContents.id === wcId
    ) {
      if (!entry.headerView.webContents.isDestroyed()) {
        entry.headerView.webContents.focus();
        sendPopoutInputSync(entry, { focus: true });
      }
      return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// Popout Omnibar Autocomplete Engine
// ---------------------------------------------------------------------------

function stripUrlProtocol(url: string): string {
  return url.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/+$/, "");
}

function isLikelyUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//i.test(trimmed)) return true;
  if (/^(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0)(:\d+)?(\/.*)?$/i.test(trimmed)) return true;
  return /^([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}(:\d+)?(\/.*)?$/.test(trimmed);
}

function evaluatePopoutMath(raw: string): { expression: string; answer: string } | null {
  const expr = raw.trim();
  if (expr.length < 3 || expr.length > 100) return null;
  if (!/^[0-9+\-*/%^().\s]+$/.test(expr)) return null;
  if (!/[+*/%^]|(?<=\d)\s*-\s*\d/.test(expr)) return null;

  let pos = 0;
  const skipWs = () => {
    while (pos < expr.length && expr[pos] === " ") pos++;
  };
  const parseExpr = (): number => {
    let left = parseTerm();
    while (true) {
      skipWs();
      const ch = expr[pos];
      if (ch === "+" || ch === "-") {
        pos++;
        const right = parseTerm();
        left = ch === "+" ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  };
  const parseTerm = (): number => {
    let left = parsePower();
    while (true) {
      skipWs();
      const ch = expr[pos];
      if (ch === "*" || ch === "/" || ch === "%") {
        pos++;
        const right = parsePower();
        if ((ch === "/" || ch === "%") && right === 0) return NaN;
        left = ch === "*" ? left * right : ch === "/" ? left / right : left % right;
      } else {
        break;
      }
    }
    return left;
  };
  const parsePower = (): number => {
    const base = parseUnary();
    skipWs();
    if (expr[pos] === "^") {
      pos++;
      return Math.pow(base, parsePower());
    }
    return base;
  };
  const parseUnary = (): number => {
    skipWs();
    if (expr[pos] === "+") {
      pos++;
      return parseUnary();
    }
    if (expr[pos] === "-") {
      pos++;
      return -parseUnary();
    }
    return parsePrimary();
  };
  const parsePrimary = (): number => {
    skipWs();
    if (expr[pos] === "(") {
      pos++;
      const val = parseExpr();
      skipWs();
      if (expr[pos] !== ")") return NaN;
      pos++;
      return val;
    }
    const start = pos;
    let dots = 0;
    while (pos < expr.length && ((expr[pos] >= "0" && expr[pos] <= "9") || expr[pos] === ".")) {
      if (expr[pos] === ".") dots++;
      if (dots > 1) return NaN;
      pos++;
    }
    if (pos === start) return NaN;
    const num = Number(expr.slice(start, pos));
    return Number.isFinite(num) ? num : NaN;
  };

  const result = parseExpr();
  skipWs();
  if (pos !== expr.length || !Number.isFinite(result)) return null;
  const formatted = Number.isInteger(result)
    ? String(result)
    : Number(result.toPrecision(12)).toString();
  return { expression: expr, answer: formatted };
}

function scoreMatch(queryLower: string, target: string, baseBoost: number): number {
  if (!queryLower) return baseBoost;
  const lower = target.toLowerCase();
  if (lower === queryLower) return baseBoost + 500;
  if (lower.startsWith(queryLower)) return baseBoost + 320;
  if (lower.includes(` ${queryLower}`)) return baseBoost + 210;
  const idx = lower.indexOf(queryLower);
  if (idx >= 0) return baseBoost + Math.max(40, 160 - idx * 2);
  return -1;
}

function getPopoutLocalSuggestions(rawQuery: string, maxResults = 5): OmnibarPopupItem[] {
  const trimmed = rawQuery.trim();
  const q = trimmed.toLowerCase();
  if (!q) return [];

  const seen = new Set<string>();
  const scored: Array<OmnibarPopupItem & { score: number }> = [];

  const math = evaluatePopoutMath(trimmed);
  if (math) {
    scored.push({
      id: `calc:${math.expression}`,
      value: math.answer,
      title: `= ${math.answer}`,
      subtitle: math.expression,
      kind: "calculator",
      score: 980,
    });
  }

  const pushCandidate = (
    primary: string,
    secondary: string | undefined,
    baseBoost: number,
    item: OmnibarPopupItem,
    fullUrl?: string
  ) => {
    const s1 = scoreMatch(q, primary, baseBoost);
    const s2 = secondary ? scoreMatch(q, secondary, baseBoost - 15) : -1;
    const s3 = fullUrl ? scoreMatch(q, fullUrl, baseBoost) : -1;
    const score = Math.max(s1, s2, s3);
    if (score <= 0) return;
    const key = item.value.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    scored.push({ ...item, score });
  };

  for (const bm of listBookmarks()) {
    if (!bm.url) continue;
    const displayUrl = stripUrlProtocol(bm.url);
    pushCandidate(
      displayUrl,
      bm.title,
      420,
      {
        id: `bm:${bm.id}`,
        value: bm.url,
        title: bm.title || displayUrl,
        subtitle: displayUrl,
        kind: "bookmark",
      },
      bm.url
    );
  }

  const historyRes = listHistory(trimmed, 40, 0);
  for (const h of historyRes.items) {
    if (!h.url) continue;
    const displayUrl = stripUrlProtocol(h.url);
    pushCandidate(
      displayUrl,
      h.title,
      150 + Math.min(40, (h.visit_count || 1) * 5),
      {
        id: `hist:${h.id}`,
        value: h.url,
        title: h.title || displayUrl,
        subtitle: displayUrl,
        kind: "history",
      },
      h.url
    );
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, maxResults).map(({ score: _score, ...rest }) => rest);
}

function getPopoutInlineCompletion(rawQuery: string, items: OmnibarPopupItem[]): string | null {
  if (!rawQuery || rawQuery.length < 2) return null;
  const qLower = rawQuery.toLowerCase();
  const hasScheme = /^https?:\/\//i.test(qLower);

  const tryMatch = (item: OmnibarPopupItem): string | null => {
    const candidate = hasScheme
      ? item.value
      : isLikelyUrl(item.value) || /^https?:\/\//i.test(item.value)
      ? stripUrlProtocol(item.value)
      : item.value;
    return candidate.toLowerCase().startsWith(qLower) && candidate.length > rawQuery.length
      ? candidate
      : null;
  };

  for (const item of items) {
    if (item.kind === "bookmark") {
      const m = tryMatch(item);
      if (m) return m;
    }
  }
  for (const item of items) {
    if (item.kind !== "history") continue;
    if (!isLikelyUrl(item.value) && !/^https?:\/\//i.test(item.value)) continue;
    const m = tryMatch(item);
    if (m) return m;
  }
  return null;
}

function sendPopoutInputSync(
  entry: PopoutEntry,
  data: {
    value?: string;
    selectFrom?: number;
    selectTo?: number;
    blur?: boolean;
    focus?: boolean;
    omnibarOpen?: boolean;
  }
): void {
  if (!entry.headerView.webContents.isDestroyed()) {
    entry.headerView.webContents.send("yoonspace:popout-input-sync", data);
  }
}

function clearPopoutOmnibarTimer(entry: PopoutEntry): void {
  if (entry.omnibarRemoteTimer) {
    clearTimeout(entry.omnibarRemoteTimer);
    entry.omnibarRemoteTimer = null;
  }
}

function closePopoutOmnibar(entry: PopoutEntry): void {
  clearPopoutOmnibarTimer(entry);
  entry.omnibarRemoteSeq++;
  entry.omnibarActiveIndex = -1;
  entry.omnibarItems = [];
  if (entry.omnibarOpen) {
    entry.omnibarOpen = false;
    entry.omnibarOverlay.hide();
    sendPopoutInputSync(entry, { omnibarOpen: false });
  }
}

function renderPopoutOmnibar(entry: PopoutEntry): void {
  if (entry.win.isDestroyed() || !entry.omnibarItems.length || !entry.omnibarRect) {
    closePopoutOmnibar(entry);
    return;
  }
  const palette = resolvePopoutPalette(entry.isForbidden);
  entry.omnibarOpen = true;
  sendPopoutInputSync(entry, { omnibarOpen: true });
  renderOmnibarPopupOn(entry.omnibarOverlay, {
    open: true,
    items: entry.omnibarItems.slice(0, 8),
    activeIndex: entry.omnibarActiveIndex,
    query: entry.omnibarQuery,
    rect: entry.omnibarRect,
    accent: palette.accent,
    accentSoft: palette.accentSoft,
  });
}

function resolvePopoutInputToUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "about:blank";
  if (/^(about|data|file):/i.test(trimmed) || isLikelyUrl(trimmed)) {
    return normalizeUrl(trimmed);
  }
  const cfg = loadConfig();
  const engines = cfg.search_engines || [];
  const activeId = cfg.active_search_engine || "google";
  const engine =
    engines.find((e) => e.id === activeId) ||
    engines[0] || {
      query_url: "https://www.google.com/search?q=",
    };
  const encoded = encodeURIComponent(trimmed);
  const searchUrl = /%s|\{searchTerms\}/i.test(engine.query_url)
    ? engine.query_url.replace(/%s|\{searchTerms\}/gi, encoded)
    : `${engine.query_url}${encoded}`;
  return normalizeUrl(searchUrl);
}

function commitPopoutOmnibarItem(entry: PopoutEntry, item: OmnibarPopupItem): void {
  if (item.kind === "calculator") {
    clipboard.writeText(item.value);
    entry.omnibarQuery = item.value;
    closePopoutOmnibar(entry);
    sendPopoutInputSync(entry, {
      value: item.value,
      selectFrom: item.value.length,
      selectTo: item.value.length,
    });
    return;
  }
  closePopoutOmnibar(entry);
  sendPopoutInputSync(entry, { value: item.value, blur: true });
  if (!entry.contentView.webContents.isDestroyed()) {
    void entry.contentView.webContents.loadURL(resolvePopoutInputToUrl(item.value));
    entry.contentView.webContents.focus();
  }
}

function updatePopoutOmnibarQuery(
  entry: PopoutEntry,
  rawQuery: string,
  rect: { x: number; y: number; width: number },
  allowInline: boolean
): void {
  entry.omnibarQuery = rawQuery;
  entry.omnibarRect = rect;
  clearPopoutOmnibarTimer(entry);

  const trimmed = rawQuery.trim();
  if (!trimmed) {
    closePopoutOmnibar(entry);
    return;
  }

  const local = getPopoutLocalSuggestions(trimmed, 5);
  entry.omnibarItems = local;
  entry.omnibarActiveIndex = -1;

  if (allowInline) {
    const completed = getPopoutInlineCompletion(rawQuery, local);
    if (completed) {
      sendPopoutInputSync(entry, {
        value: completed,
        selectFrom: rawQuery.length,
        selectTo: completed.length,
      });
    }
  }

  if (local.length > 0) {
    renderPopoutOmnibar(entry);
  } else if (entry.omnibarOpen) {
    entry.omnibarOpen = false;
    entry.omnibarOverlay.hide();
    sendPopoutInputSync(entry, { omnibarOpen: false });
  }

  const isMath = Boolean(evaluatePopoutMath(trimmed));
  if (trimmed.length >= 2 && !isLikelyUrl(trimmed) && !isMath) {
    const seq = ++entry.omnibarRemoteSeq;
    const engineId = loadConfig().active_search_engine || "google";
    entry.omnibarRemoteTimer = setTimeout(() => {
      entry.omnibarRemoteTimer = null;
      void getSearchSuggestions(trimmed, engineId).then((remoteStrings) => {
        if (seq !== entry.omnibarRemoteSeq || entry.win.isDestroyed()) return;
        if (entry.omnibarQuery.trim() !== trimmed) return;

        const seen = new Set(local.map((i) => i.title.toLowerCase()));
        const seenValues = new Set(local.map((i) => i.value.toLowerCase()));
        const remoteItems: OmnibarPopupItem[] = [];
        for (const s of remoteStrings) {
          const lower = s.toLowerCase();
          if (seen.has(lower) || seenValues.has(lower)) continue;
          seen.add(lower);
          remoteItems.push({
            id: `search:${s}`,
            value: s,
            title: s,
            kind: "search",
          });
        }

        const prevSelectedId =
          entry.omnibarActiveIndex >= 0 && entry.omnibarItems[entry.omnibarActiveIndex]
            ? entry.omnibarItems[entry.omnibarActiveIndex].id
            : null;
        entry.omnibarItems = [...local, ...remoteItems].slice(0, 8);
        entry.omnibarActiveIndex = prevSelectedId
          ? entry.omnibarItems.findIndex((i) => i.id === prevSelectedId)
          : -1;

        if (entry.omnibarItems.length > 0) {
          renderPopoutOmnibar(entry);
        }
      });
    }, 150);
  }
}

export function handlePopoutOmnibarAction(
  senderId: number,
  payload: { type: "select" | "remove" | "hover"; index: number }
): boolean {
  for (const entry of popoutWindows.values()) {
    if (entry.win.isDestroyed()) continue;
    if (entry.omnibarOverlay.getWebContentsId() === senderId) {
      const { type, index } = payload || ({} as { type?: string; index?: number });
      if (typeof index !== "number" || index < 0 || index >= entry.omnibarItems.length) {
        return true;
      }
      if (type === "hover") {
        entry.omnibarActiveIndex = index;
      } else if (type === "select") {
        commitPopoutOmnibarItem(entry, entry.omnibarItems[index]);
      }
      return true;
    }
  }
  return false;
}

function buildDockOverlayHtml(): string {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%; height: 100%; overflow: hidden;
    background: transparent;
    font-family: system-ui, -apple-system, sans-serif;
    user-select: none;
    pointer-events: none;
  }
  .frame {
    position: fixed;
    inset: 10px;
    border-radius: 18px;
    border: 2px dashed var(--accent, #f85e2a);
    background: var(--tint, rgba(248, 94, 42, 0.10));
    box-shadow: inset 0 0 40px var(--glow, rgba(248, 94, 42, 0.18));
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding-top: 28px;
  }
  .badge {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    padding: 10px 18px;
    border-radius: 999px;
    background: rgba(16, 16, 20, 0.94);
    border: 1px solid var(--accent-soft, rgba(248, 94, 42, 0.55));
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.55), 0 0 24px var(--glow, rgba(248, 94, 42, 0.25));
    color: #f4f2f0;
    max-width: min(460px, 85vw);
  }
  .icon-box {
    width: 28px;
    height: 28px;
    border-radius: 999px;
    background: var(--pill-bg, rgba(248, 94, 42, 0.2));
    color: var(--accent-light, #ffb59e);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .text-col {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .headline {
    font-size: 13px;
    font-weight: 600;
    letter-spacing: 0.01em;
    color: #f4f2f0;
  }
  .sub {
    font-size: 11px;
    color: #a8a29e;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style>
</head>
<body>
  <div id="frame" class="frame">
    <div class="badge">
      <div class="icon-box">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <rect x="3" y="3" width="18" height="18" rx="3" />
          <path d="M9 3v18" />
          <path d="M16 12H11" />
          <path d="M13.5 9.5L11 12l2.5 2.5" />
        </svg>
      </div>
      <div class="text-col">
        <span class="headline">Release to dock back into YoonSpace</span>
        <span id="sub" class="sub">Returning tab without reloading</span>
      </div>
    </div>
  </div>
  <script>
    window.__setDockOverlay = (title, accent, accentRgb, accentSoft) => {
      const root = document.documentElement;
      root.style.setProperty("--accent", accent || "#f85e2a");
      root.style.setProperty("--accent-soft", "rgba(" + (accentRgb || "248, 94, 42") + ", 0.55)");
      root.style.setProperty("--accent-light", accentSoft || "#ffb59e");
      root.style.setProperty("--tint", "rgba(" + (accentRgb || "248, 94, 42") + ", 0.10)");
      root.style.setProperty("--glow", "rgba(" + (accentRgb || "248, 94, 42") + ", 0.25)");
      root.style.setProperty("--pill-bg", "rgba(" + (accentRgb || "248, 94, 42") + ", 0.20)");
      const sub = document.getElementById("sub");
      if (sub) {
        sub.textContent = title ? title : "Returning tab without reloading";
      }
    };
  </script>
</body>
</html>`;
}

function getDockOverlay(): OverlayView {
  if (!dockOverlay) {
    dockOverlay = new OverlayView({
      html: buildDockOverlayHtml(),
      backgroundColor: "#00000000",
    });
  }
  return dockOverlay;
}

function showDockOverlayFor(entry: PopoutEntry): void {
  const mainWin = getMainWindow();
  if (!mainWin || mainWin.isDestroyed()) return;
  const b = mainWin.getContentBounds();
  const title = !entry.contentView.webContents.isDestroyed()
    ? entry.contentView.webContents.getTitle() || entry.contentView.webContents.getURL() || ""
    : "";
  const palette = resolvePopoutPalette(entry.isForbidden);
  dockOverlayOwnerWinId = entry.win.id;
  getDockOverlay().show(
    { x: 0, y: 0, width: b.width, height: b.height },
    `window.__setDockOverlay && window.__setDockOverlay(${JSON.stringify(title)}, ${JSON.stringify(palette.accent)}, ${JSON.stringify(palette.accentRgb)}, ${JSON.stringify(palette.accentSoft)});`
  );
}

function hideDockOverlayFor(winId: number): void {
  if (dockOverlayOwnerWinId === winId) {
    dockOverlayOwnerWinId = null;
    dockOverlay?.hide();
  }
}

function hasLiveMainWindow(): boolean {
  const mainWin = getMainWindow();
  return Boolean(mainWin && !mainWin.isDestroyed());
}

function hasMainWindowForDock(entry: PopoutEntry): boolean {
  if (!hasLiveMainWindow()) return false;
  // Keep Forbidden (ephemeral) and Normal sessions isolated
  if (entry.isForbidden !== mainForbiddenMode) return false;
  return true;
}

function canDockIntoMain(entry: PopoutEntry): boolean {
  const mainWin = getMainWindow();
  if (!hasMainWindowForDock(entry)) return false;
  if (!mainWin || !mainWin.isVisible() || mainWin.isMinimized()) return false;
  return true;
}

function isPointInMainWindow(point: { x: number; y: number }, mode: "any" | "dock-strip"): boolean {
  const mainWin = getMainWindow();
  if (!mainWin || mainWin.isDestroyed() || !mainWin.isVisible() || mainWin.isMinimized()) {
    return false;
  }
  const mb = mainWin.getBounds();
  const inside =
    point.x >= mb.x &&
    point.x <= mb.x + mb.width &&
    point.y >= mb.y &&
    point.y <= mb.y + mb.height;
  if (!inside) return false;
  if (mode === "any") return true;
  // For whole-window native drags, trigger when cursor is over YoonSpace's top bar or left dock
  return point.y <= mb.y + NATIVE_DOCK_TOP_ZONE || point.x <= mb.x + NATIVE_DOCK_LEFT_ZONE;
}

function setDockHoverState(entry: PopoutEntry, hovering: boolean): void {
  if (entry.isHoveringDock === hovering) return;
  entry.isHoveringDock = hovering;
  if (hovering) {
    showDockOverlayFor(entry);
    try {
      entry.win.setOpacity(0.84);
    } catch {}
  } else {
    hideDockOverlayFor(entry.win.id);
    try {
      entry.win.setOpacity(1);
    } catch {}
  }
  entry.pushState();
}

function clearNativeDockTimer(entry: PopoutEntry): void {
  if (entry.nativeDockSettleTimer) {
    clearTimeout(entry.nativeDockSettleTimer);
    entry.nativeDockSettleTimer = null;
  }
}

function reattachPopoutToMain(entry: PopoutEntry): void {
  if (entry.reattaching || entry.win.isDestroyed()) return;
  const mainWin = getMainWindow();
  if (!mainWin || mainWin.isDestroyed()) return;
  if (entry.isForbidden !== mainForbiddenMode) return;

  entry.reattaching = true;
  clearNativeDockTimer(entry);
  closePopoutOmnibar(entry);
  hideDockOverlayFor(entry.win.id);
  try {
    entry.win.setOpacity(1);
  } catch {}

  const wc = entry.contentView.webContents;
  if (wc.isDestroyed()) {
    entry.win.close();
    return;
  }

  const currentUrl = wc.getURL() || "about:blank";
  const currentTitle = wc.getTitle() || currentUrl;
  const newTabId = `tab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  entry.detachContentListeners();

  try {
    entry.win.contentView.removeChildView(entry.contentView);
  } catch {}

  const res = reattachViewFromPopout(entry.contentView, newTabId, entry.isForbidden);
  if (!res.ok) {
    entry.reattaching = false;
    return;
  }

  if (!entry.win.isDestroyed()) {
    entry.win.close();
  }

  if (mainWin.isMinimized()) mainWin.restore();
  mainWin.show();
  mainWin.focus();

  emitToUI("popout-reattach-tab", {
    tabId: newTabId,
    url: currentUrl,
    title: currentTitle,
    isForbidden: entry.isForbidden,
    favicon: res.faviconUrl || entry.favicon || undefined,
    zoom: res.zoom,
  });
}

function buildHeaderHtml(isForbidden: boolean): string {
  const palette = resolvePopoutPalette(isForbidden);
  const topBg = isForbidden ? "#12071e" : "#0e0e0e";
  const navBg = isForbidden ? "#1b0d2b" : "#18181b";
  const border = isForbidden ? "rgba(168,85,247,0.28)" : "#232328";
  const subtleBorder = isForbidden ? "rgba(168,85,247,0.16)" : "rgba(255,255,255,0.06)";
  const inputBg = isForbidden ? "#241338" : "#222226";
  const forbiddenBadge = isForbidden
    ? `<span class="forbidden-badge">Forbidden</span>`
    : "";

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  :root {
    --accent: ${palette.accent};
    --accent-rgb: ${palette.accentRgb};
    --accent-soft: ${palette.accentSoft};
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%; height: 100%; overflow: hidden;
    background: ${topBg}; color: #e5e2e1;
    font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    user-select: none;
  }
  .header {
    width: 100%;
    height: ${HEADER_HEIGHT}px;
    display: flex;
    flex-direction: column;
    border-bottom: 1px solid ${border};
    position: relative;
  }
  .header.dock-hover {
    border-bottom-color: var(--accent);
  }
  .no-drag { -webkit-app-region: no-drag; }

  /* Row 1: Spacious Top Drag Strip + Dock Action + Window Controls */
  .title-row {
    height: 32px;
    padding: 0 8px;
    display: flex;
    align-items: center;
    gap: 8px;
    background: ${topBg};
    -webkit-app-region: drag;
  }

  .dock-btn {
    height: 22px;
    padding: 0 9px 0 7px;
    border-radius: 6px;
    border: 1px solid ${subtleBorder};
    background: rgba(255, 255, 255, 0.05);
    color: #d4d1cf;
    font-size: 11px;
    font-weight: 500;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    cursor: pointer;
    flex-shrink: 0;
    transition: background 0.15s, color 0.15s, border-color 0.15s, box-shadow 0.15s, transform 0.1s;
  }
  .dock-btn:hover {
    background: rgba(var(--accent-rgb), 0.18);
    border-color: var(--accent);
    color: var(--accent-soft);
  }
  .dock-btn:active { transform: scale(0.96); }
  .dock-btn.dragging {
    cursor: grabbing;
    background: rgba(var(--accent-rgb), 0.22);
    border-color: var(--accent);
    color: var(--accent-soft);
    box-shadow: 0 0 12px rgba(var(--accent-rgb), 0.25);
  }
  .dock-btn.hidden { display: none; }

  .forbidden-badge {
    padding: 2px 7px;
    border-radius: 999px;
    background: rgba(168,85,247,0.2);
    border: 1px solid rgba(168,85,247,0.45);
    color: #d8b4fe;
    font-size: 9.5px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    flex-shrink: 0;
    pointer-events: none;
  }

  /* Generous unobstructed drag area with subtle non-blocking page title */
  .drag-spacer {
    flex: 1;
    min-width: 48px;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    position: relative;
    overflow: hidden;
    -webkit-app-region: drag;
  }
  .page-title {
    font-size: 11.5px;
    font-weight: 500;
    color: #8e8a88;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 75%;
    pointer-events: none;
    transition: opacity 0.14s ease;
  }
  .header.dock-hover .page-title {
    opacity: 0;
  }
  .dock-hint {
    position: absolute;
    opacity: 0;
    transform: translateY(-2px) scale(0.97);
    transition: opacity 0.14s ease, transform 0.14s ease;
    pointer-events: none;
    padding: 2px 10px;
    border-radius: 999px;
    background: rgba(var(--accent-rgb), 0.18);
    border: 1px solid var(--accent);
    color: var(--accent-soft);
    font-size: 10.5px;
    font-weight: 600;
    letter-spacing: 0.02em;
    white-space: nowrap;
  }
  .header.dock-hover .dock-hint {
    opacity: 1;
    transform: translateY(0) scale(1);
  }

  .win-actions {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }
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

  /* Row 2: Compact Navigation + Centered Omnibar with Draggable Flanks */
  .nav-row {
    height: 38px;
    padding: 0 10px;
    display: flex;
    align-items: center;
    gap: 10px;
    background: ${navBg};
    border-top: 1px solid ${subtleBorder};
    -webkit-app-region: drag;
    position: relative;
  }
  .nav-btns {
    display: flex;
    align-items: center;
    gap: 2px;
    flex-shrink: 0;
  }
  .btn {
    width: 26px; height: 26px; border: 0; border-radius: 7px;
    background: transparent; color: #9c9a98; cursor: pointer;
    display: inline-flex; align-items: center; justify-content: center;
    transition: background 0.15s, color 0.15s, transform 0.1s;
  }
  .btn:hover:not(:disabled) { background: rgba(255,255,255,0.08); color: #e5e2e1; }
  .btn:active:not(:disabled) { transform: scale(0.94); }
  .btn:disabled { opacity: 0.28; cursor: default; }

  .url-slot {
    flex: 1;
    display: flex;
    justify-content: center;
    min-width: 0;
    -webkit-app-region: drag;
  }
  .url-form {
    width: 100%;
    max-width: 520px;
    height: 26px;
    padding: 0 10px;
    border-radius: 8px;
    background: ${inputBg};
    border: 1px solid rgba(var(--accent-rgb), 0.26);
    box-shadow: inset 0 1px 2px rgba(0,0,0,0.45);
    display: flex;
    align-items: center;
    gap: 7px;
    transition: border-color 0.15s, box-shadow 0.15s, background 0.15s;
  }
  .url-form:hover {
    background: ${isForbidden ? "#2a1742" : "#27272c"};
    border-color: rgba(var(--accent-rgb), 0.48);
  }
  .url-form:focus-within {
    border-color: var(--accent);
    box-shadow: 0 0 0 1px var(--accent), 0 0 12px rgba(var(--accent-rgb), 0.22);
    background: ${inputBg};
  }
  .url-icon {
    color: #8e8a88;
    display: inline-flex;
    align-items: center;
    flex-shrink: 0;
  }
  .url-icon.secure { color: var(--accent-soft); opacity: 0.9; }
  .url-input {
    flex: 1; min-width: 0; border: 0; outline: 0;
    background: transparent; color: #e5e2e1; font-size: 12px;
    caret-color: var(--accent);
  }
  .url-input::placeholder { color: #71717a; }

  /* Balances the left nav buttons so URL bar stays optically centered and adds right drag room */
  .nav-spacer {
    width: 82px;
    flex-shrink: 0;
    -webkit-app-region: drag;
  }

  .load-bar {
    position: absolute;
    left: 0;
    bottom: 0;
    height: 2px;
    width: 0%;
    background: linear-gradient(90deg, var(--accent), var(--accent-soft));
    box-shadow: 0 0 8px var(--accent);
    opacity: 0;
    transition: width 0.25s ease, opacity 0.2s ease;
    pointer-events: none;
  }
  .load-bar.active {
    opacity: 1;
    width: 72%;
  }

  @media (max-width: 720px) {
    .nav-spacer { display: none; }
  }
</style>
</head>
<body>
  <div id="header" class="header">
    <!-- Top Row: Dock Action (Click or Drag) + Wide Window Drag Area + Window Controls -->
    <div class="title-row">
      <button id="btn-dock" class="dock-btn no-drag" type="button" title="Click or drag back to YoonSpace to dock" aria-label="Dock back to YoonSpace">
        <svg id="icon-dock" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="3"/>
          <path d="M9 3v18"/>
          <path d="M16 12h-5"/>
          <path d="M13.5 9.5L11 12l2.5 2.5"/>
        </svg>
        <svg id="icon-respawn" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display:none;">
          <path d="M21 12a9 9 0 1 1-2.64-6.36"/>
          <path d="M21 3v6h-6"/>
        </svg>
        <span id="dock-label" class="dock-label">Dock</span>
      </button>
      ${forbiddenBadge}

      <div class="drag-spacer">
        <span id="page-title" class="page-title">YoonSpace</span>
        <span id="dock-hint" class="dock-hint">Release to dock into YoonSpace</span>
      </div>

      <div class="win-actions no-drag">
        <button id="btn-min" class="win-btn" type="button" title="Minimize" aria-label="Minimize">
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
            <path d="M1.5 5H8.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>
          </svg>
        </button>
        <button id="btn-max" class="win-btn" type="button" title="Maximize" aria-label="Maximize">
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
            <rect x="1.75" y="1.75" width="6.5" height="6.5" rx="1.2" stroke="currentColor" stroke-width="1.2"/>
          </svg>
        </button>
        <button id="btn-cls" class="win-btn win-btn-close" type="button" title="Close" aria-label="Close">
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
            <path d="M2.2 2.2L7.8 7.8M7.8 2.2L2.2 7.8" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>
          </svg>
        </button>
      </div>
    </div>

    <!-- Bottom Row: Navigation + Centered Omnibar -->
    <div class="nav-row">
      <div class="nav-btns no-drag">
        <button id="btn-back" class="btn" type="button" title="Back" aria-label="Back">
          <svg width="16" height="16" viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true">
            <path d="m313-440 224 224-57 56-320-320 320-320 57 56-224 224h487v80H313Z"/>
          </svg>
        </button>
        <button id="btn-fwd" class="btn" type="button" title="Forward" aria-label="Forward">
          <svg width="16" height="16" viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true">
            <path d="M647-440H160v-80h487L423-744l57-56 320 320-320 320-57-56 224-224Z"/>
          </svg>
        </button>
        <button id="btn-rel" class="btn" type="button" title="Reload" aria-label="Reload">
          <svg id="icon-rel" width="16" height="16" viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true">
            <path d="M480-160q-134 0-227-93t-93-227q0-134 93-227t227-93q69 0 132 28.5T720-690v-110h80v280H520v-80h168q-32-56-87.5-88T480-720q-100 0-170 70t-70 170q0 100 70 170t170 70q77 0 139-44t87-116h84q-28 106-114 173t-196 67Z"/>
          </svg>
          <svg id="icon-stop" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" style="display:none;" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18"/>
          </svg>
        </button>
      </div>

      <div class="url-slot">
        <form id="url-form" class="url-form no-drag">
          <span id="url-icon" class="url-icon" aria-hidden="true">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="5" y="11" width="14" height="10" rx="2"/>
              <path d="M8 11V7a4 4 0 0 1 8 0v4"/>
            </svg>
          </span>
          <input id="url-input" class="url-input" type="text" autocomplete="off" spellcheck="false" placeholder="Search or enter URL..." />
        </form>
      </div>

      <div class="nav-spacer"></div>
    </div>

    <div id="load-bar" class="load-bar"></div>
  </div>

  <script>
    const b = window.popoutBridge;
    const header = document.getElementById("header");
    const pageTitle = document.getElementById("page-title");
    const btnDock = document.getElementById("btn-dock");
    const btnDockLabel = document.getElementById("dock-label");
    const iconDock = document.getElementById("icon-dock");
    const iconRespawn = document.getElementById("icon-respawn");
    const btnBack = document.getElementById("btn-back");
    const btnFwd = document.getElementById("btn-fwd");
    const btnRel = document.getElementById("btn-rel");
    const iconRel = document.getElementById("icon-rel");
    const iconStop = document.getElementById("icon-stop");
    const btnMin = document.getElementById("btn-min");
    const btnMax = document.getElementById("btn-max");
    const btnCls = document.getElementById("btn-cls");
    const form = document.getElementById("url-form");
    const input = document.getElementById("url-input");
    const urlIcon = document.getElementById("url-icon");
    const loadBar = document.getElementById("load-bar");

    let currentUrl = "";
    let isLoading = false;
    let lastKeyWasDelete = false;
    let isApplyingSync = false;
    let omnibarOpen = false;
    let blurTimer = null;

    function getFormRect() {
      const r = form.getBoundingClientRect();
      return { x: r.left, y: r.bottom, width: r.width };
    }

    btnBack.addEventListener("click", () => b.sendAction("back"));
    btnFwd.addEventListener("click", () => b.sendAction("forward"));
    btnRel.addEventListener("click", () => b.sendAction(isLoading ? "stop" : "reload"));
    btnMin.addEventListener("click", () => b.sendAction("minimize"));
    btnMax.addEventListener("click", () => b.sendAction("maximize"));
    btnCls.addEventListener("click", () => b.sendAction("close"));

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const val = input.value.trim();
      if (val) {
        b.sendAction("omnibar-submit", val);
      }
    });

    input.addEventListener("focus", () => {
      if (blurTimer) {
        clearTimeout(blurTimer);
        blurTimer = null;
      }
      input.select();
      b.sendAction("omnibar-query", {
        query: input.value,
        rect: getFormRect(),
        allowInline: false,
      });
    });

    input.addEventListener("input", () => {
      if (isApplyingSync) return;
      const allowInline =
        !lastKeyWasDelete &&
        input.selectionStart === input.value.length &&
        input.selectionEnd === input.value.length;
      b.sendAction("omnibar-query", {
        query: input.value,
        rect: getFormRect(),
        allowInline,
      });
    });

    input.addEventListener("keydown", (e) => {
      lastKeyWasDelete = e.key === "Backspace" || e.key === "Delete";
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (omnibarOpen) {
          e.preventDefault();
          b.sendAction("omnibar-key", { key: e.key, rect: getFormRect() });
        }
      } else if (e.key === "Tab") {
        if (omnibarOpen) {
          e.preventDefault();
          b.sendAction("omnibar-key", { key: "Tab", rect: getFormRect() });
        }
      } else if (e.key === "Escape") {
        e.preventDefault();
        if (omnibarOpen) {
          b.sendAction("omnibar-close", { restore: true });
        } else {
          input.value = currentUrl;
          input.blur();
        }
      }
    });

    input.addEventListener("blur", () => {
      if (blurTimer) clearTimeout(blurTimer);
      blurTimer = setTimeout(() => {
        blurTimer = null;
        if (document.activeElement !== input) {
          b.sendAction("omnibar-close", { restore: false });
        }
      }, 150);
    });

    b.onInputSync((data) => {
      if (typeof data.omnibarOpen === "boolean") {
        omnibarOpen = data.omnibarOpen;
      }
      if (typeof data.value === "string") {
        isApplyingSync = true;
        input.value = data.value;
        if (typeof data.selectFrom === "number" && typeof data.selectTo === "number") {
          input.setSelectionRange(data.selectFrom, data.selectTo);
        }
        isApplyingSync = false;
      }
      if (data.focus) {
        input.focus();
        input.select();
      }
      if (data.blur) {
        if (blurTimer) {
          clearTimeout(blurTimer);
          blurTimer = null;
        }
        input.blur();
      }
    });

    // Dock button: click to dock immediately, or drag onto YoonSpace to dock.
    // When the main window is closed, the same button becomes Respawn.
    let dockDown = false;
    let dockDragging = false;
    let respawnMode = false;
    let startClientX = 0;
    let startClientY = 0;
    let grabOffsetX = 0;
    let grabOffsetY = 0;

    btnDock.addEventListener("click", () => {
      if (respawnMode) b.sendAction("respawn");
    });

    btnDock.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || respawnMode) return;
      dockDown = true;
      dockDragging = false;
      startClientX = e.clientX;
      startClientY = e.clientY;
      grabOffsetX = e.clientX;
      grabOffsetY = e.clientY;
      try { btnDock.setPointerCapture(e.pointerId); } catch {}
    });

    btnDock.addEventListener("pointermove", (e) => {
      if (!dockDown) return;
      if (!dockDragging) {
        const dx = e.clientX - startClientX;
        const dy = e.clientY - startClientY;
        if (Math.hypot(dx, dy) < 6) return;
        dockDragging = true;
        btnDock.classList.add("dragging");
        b.sendAction("dock-drag-start", { offsetX: grabOffsetX, offsetY: grabOffsetY });
      }
      b.sendAction("dock-drag-move", { screenX: e.screenX, screenY: e.screenY });
    });

    const finishDockPointer = (e, cancelled) => {
      if (!dockDown) return;
      dockDown = false;
      try {
        if (btnDock.hasPointerCapture(e.pointerId)) {
          btnDock.releasePointerCapture(e.pointerId);
        }
      } catch {}
      if (dockDragging) {
        dockDragging = false;
        btnDock.classList.remove("dragging");
        if (cancelled) {
          b.sendAction("dock-drag-cancel");
        } else {
          b.sendAction("dock-drag-end", { screenX: e.screenX, screenY: e.screenY });
        }
      } else if (!cancelled) {
        b.sendAction("dock");
      }
    };

    btnDock.addEventListener("pointerup", (e) => finishDockPointer(e, false));
    btnDock.addEventListener("pointercancel", (e) => finishDockPointer(e, true));

    b.onState((s) => {
      btnBack.disabled = !s.canGoBack;
      btnFwd.disabled = !s.canGoForward;
      isLoading = Boolean(s.isLoading);
      iconRel.style.display = isLoading ? "none" : "block";
      iconStop.style.display = isLoading ? "block" : "none";
      btnRel.title = isLoading ? "Stop" : "Reload";
      loadBar.classList.toggle("active", isLoading);

      if (s.url) {
        currentUrl = s.url;
        if (document.activeElement !== input) {
          input.value = s.url;
        }
        urlIcon.classList.toggle("secure", /^https:/i.test(s.url));
      }

      if (s.title) {
        pageTitle.textContent = s.title;
      }

      const canRespawn = Boolean(s.canRespawn);
      const canDock = !canRespawn && s.canDock !== false;
      respawnMode = canRespawn;
      btnDock.classList.toggle("hidden", !canDock && !canRespawn);
      btnDock.classList.toggle("respawn-btn", canRespawn);
      if (btnDockLabel) {
        btnDockLabel.textContent = canRespawn ? "Respawn" : "Dock";
      }
      if (iconDock && iconRespawn) {
        iconDock.style.display = canRespawn ? "none" : "block";
        iconRespawn.style.display = canRespawn ? "block" : "none";
      }
      btnDock.title = canRespawn
        ? "Start YoonSpace main window"
        : "Click or drag back to YoonSpace to dock";
      btnDock.setAttribute(
        "aria-label",
        canRespawn ? "Respawn YoonSpace main window" : "Dock back to YoonSpace"
      );
      if (!canDock) {
        dockDown = false;
        dockDragging = false;
        btnDock.classList.remove("dragging");
      }
      header.classList.toggle("dock-hover", canDock && Boolean(s.dockHover));
      btnMax.title = s.isMaximized ? "Restore" : "Maximize";
      if (s.accent) {
        document.documentElement.style.setProperty("--accent", s.accent);
        document.documentElement.style.setProperty("--accent-rgb", s.accentRgb);
        document.documentElement.style.setProperty("--accent-soft", s.accentSoft);
      }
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
      case "stop":
        wc.stop();
        break;
      case "navigate":
        closePopoutOmnibar(found);
        if (typeof payload === "string" && payload.trim()) {
          void wc.loadURL(resolvePopoutInputToUrl(payload));
        }
        break;
      case "omnibar-query": {
        const p = payload as
          | { query?: string; rect?: { x: number; y: number; width: number }; allowInline?: boolean }
          | undefined;
        if (p && typeof p.query === "string" && p.rect) {
          updatePopoutOmnibarQuery(found, p.query, p.rect, Boolean(p.allowInline));
        }
        break;
      }
      case "omnibar-key": {
        const p = payload as
          | { key?: string; rect?: { x: number; y: number; width: number } }
          | undefined;
        if (!p || !found.omnibarOpen || !found.omnibarItems.length) break;
        if (p.rect) found.omnibarRect = p.rect;
        if (p.key === "ArrowDown") {
          found.omnibarActiveIndex =
            found.omnibarActiveIndex >= found.omnibarItems.length - 1
              ? -1
              : found.omnibarActiveIndex + 1;
          const nextVal =
            found.omnibarActiveIndex >= 0
              ? found.omnibarItems[found.omnibarActiveIndex].value
              : found.omnibarQuery;
          sendPopoutInputSync(found, {
            value: nextVal,
            selectFrom: nextVal.length,
            selectTo: nextVal.length,
          });
          renderPopoutOmnibar(found);
        } else if (p.key === "ArrowUp") {
          found.omnibarActiveIndex =
            found.omnibarActiveIndex <= -1
              ? found.omnibarItems.length - 1
              : found.omnibarActiveIndex - 1;
          const nextVal =
            found.omnibarActiveIndex >= 0
              ? found.omnibarItems[found.omnibarActiveIndex].value
              : found.omnibarQuery;
          sendPopoutInputSync(found, {
            value: nextVal,
            selectFrom: nextVal.length,
            selectTo: nextVal.length,
          });
          renderPopoutOmnibar(found);
        } else if (p.key === "Tab") {
          const target =
            found.omnibarItems[found.omnibarActiveIndex >= 0 ? found.omnibarActiveIndex : 0];
          if (target && found.omnibarRect) {
            sendPopoutInputSync(found, {
              value: target.value,
              selectFrom: target.value.length,
              selectTo: target.value.length,
            });
            updatePopoutOmnibarQuery(found, target.value, found.omnibarRect, false);
          }
        }
        break;
      }
      case "omnibar-close": {
        const p = payload as { restore?: boolean } | undefined;
        const prevQuery = found.omnibarQuery;
        closePopoutOmnibar(found);
        if (p?.restore) {
          sendPopoutInputSync(found, {
            value: prevQuery,
            selectFrom: prevQuery.length,
            selectTo: prevQuery.length,
          });
        }
        break;
      }
      case "omnibar-submit": {
        if (
          found.omnibarOpen &&
          found.omnibarActiveIndex >= 0 &&
          found.omnibarItems[found.omnibarActiveIndex]
        ) {
          commitPopoutOmnibarItem(found, found.omnibarItems[found.omnibarActiveIndex]);
          break;
        }
        closePopoutOmnibar(found);
        sendPopoutInputSync(found, { blur: true });
        if (typeof payload === "string" && payload.trim()) {
          void wc.loadURL(resolvePopoutInputToUrl(payload));
          wc.focus();
        }
        break;
      }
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
      case "dock":
        if (canDockIntoMain(found)) {
          reattachPopoutToMain(found);
        }
        break;
      case "respawn": {
        const existing = getMainWindow();
        if (existing && !existing.isDestroyed()) {
          if (existing.isMinimized()) existing.restore();
          existing.show();
          existing.focus();
        } else {
          respawnMainWindowHandler?.();
        }
        for (const entry of popoutWindows.values()) {
          if (!entry.win.isDestroyed()) entry.pushState();
        }
        break;
      }
      case "dock-drag-start": {
        clearNativeDockTimer(found);
        found.isTabPillDragging = true;
        const p = payload as { offsetX?: number; offsetY?: number } | undefined;
        found.tabDragOffsetX = Math.max(20, Math.round(p?.offsetX ?? 80));
        found.tabDragOffsetY = Math.max(8, Math.round(p?.offsetY ?? 16));
        if (win.isMaximized()) {
          win.unmaximize();
        }
        break;
      }
      case "dock-drag-move": {
        if (!found.isTabPillDragging) break;
        const cursor = screen.getCursorScreenPoint();
        try {
          win.setPosition(
            Math.round(cursor.x - found.tabDragOffsetX),
            Math.round(cursor.y - found.tabDragOffsetY),
            false
          );
        } catch {}
        const hovering = canDockIntoMain(found) && isPointInMainWindow(cursor, "any");
        setDockHoverState(found, hovering);
        break;
      }
      case "dock-drag-end": {
        if (!found.isTabPillDragging) break;
        found.isTabPillDragging = false;
        const cursor = screen.getCursorScreenPoint();
        const shouldDock = canDockIntoMain(found) && isPointInMainWindow(cursor, "any");
        setDockHoverState(found, false);
        if (shouldDock) {
          reattachPopoutToMain(found);
        }
        break;
      }
      case "dock-drag-cancel": {
        found.isTabPillDragging = false;
        setDockHoverState(found, false);
        break;
      }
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

  const wayland = isWaylandSession();
  const dropPoint = wayland
    ? {
        x: Math.round(opts.screenX || 0),
        y: Math.round(opts.screenY || 0),
      }
    : screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(dropPoint);
  const wa = display.workArea;
  const width = Math.min(1120, Math.max(560, wa.width - 32));
  const height = Math.min(740, Math.max(400, wa.height - 32));
  const x = Math.max(wa.x, Math.min(wa.x + wa.width - width, Math.round(dropPoint.x - width / 2)));
  const y = Math.max(wa.y, Math.min(wa.y + wa.height - height, Math.round(dropPoint.y - 24)));

  const iconPath = getResourcePath("icons", "icon.png");
  const win = new BaseWindow({
    title: initialTitle,
    width,
    height,
    x,
    y,
    minWidth: 560,
    minHeight: 400,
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
  let isWindowFullscreen = false;

  const syncBounds = () => {
    if (win.isDestroyed()) return;
    const b = win.getContentBounds();
    if (isHtmlFullscreen || isWindowFullscreen || win.isFullScreen()) {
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

  const wc = contentView.webContents;

  const entry: PopoutEntry = {
    win,
    headerView,
    contentView,
    omnibarOverlay: createOmnibarOverlay(() => win),
    omnibarItems: [],
    omnibarActiveIndex: -1,
    omnibarQuery: "",
    omnibarOpen: false,
    omnibarRect: null,
    omnibarRemoteTimer: null,
    omnibarRemoteSeq: 0,
    isForbidden,
    favicon: "",
    isLoading: wc.isLoading(),
    reattaching: false,
    isTabPillDragging: false,
    tabDragOffsetX: 80,
    tabDragOffsetY: 16,
    isHoveringDock: false,
    nativeDockArmedAt: Date.now() + NATIVE_DOCK_ARM_DELAY_MS,
    nativeDockSettleTimer: null,
    pushState: () => {},
    detachContentListeners: () => {},
  };

  const pushState = () => {
    if (
      win.isDestroyed() ||
      headerView.webContents.isDestroyed() ||
      contentView.webContents.isDestroyed()
    ) {
      return;
    }
    const currentUrl = wc.getURL() || targetUrl;
    const currentTitle = wc.getTitle() || initialTitle;
    const palette = resolvePopoutPalette(isForbidden);
    win.setTitle(currentTitle);
    headerView.webContents.send("yoonspace:popout-state", {
      url: currentUrl,
      title: currentTitle,
      favicon: entry.favicon,
      isLoading: entry.isLoading,
      canGoBack: wc.navigationHistory.canGoBack(),
      canGoForward: wc.navigationHistory.canGoForward(),
      isMaximized: win.isMaximized(),
      isForbidden,
      canDock: hasMainWindowForDock(entry),
      canRespawn: !hasLiveMainWindow(),
      dockHover: entry.isHoveringDock,
      accent: palette.accent,
      accentRgb: palette.accentRgb,
      accentSoft: palette.accentSoft,
    });
  };
  entry.pushState = pushState;

  const onEnterFs = () => {
    if (win.isDestroyed()) return;
    isHtmlFullscreen = true;
    syncBounds();
  };
  const onLeaveFs = () => {
    if (win.isDestroyed()) return;
    isHtmlFullscreen = false;
    syncBounds();
  };
  const onStartLoading = () => {
    entry.isLoading = true;
    pushState();
  };
  const onStopLoading = () => {
    entry.isLoading = false;
    pushState();
  };
  const onFaviconUpdated = (_ev: Electron.Event, favicons: string[]) => {
    if (Array.isArray(favicons) && favicons[0]) {
      entry.favicon = favicons[0];
      pushState();
    }
  };
  const onContentFocus = () => {
    closePopoutOmnibar(entry);
    sendPopoutInputSync(entry, { blur: true });
  };

  entry.detachContentListeners = () => {
    try {
      if (!wc.isDestroyed()) {
        wc.removeListener("did-navigate", pushState);
        wc.removeListener("did-navigate-in-page", pushState);
        wc.removeListener("page-title-updated", pushState);
        wc.removeListener("page-favicon-updated", onFaviconUpdated);
        wc.removeListener("did-start-loading", onStartLoading);
        wc.removeListener("did-stop-loading", onStopLoading);
        wc.removeListener("enter-html-full-screen", onEnterFs);
        wc.removeListener("leave-html-full-screen", onLeaveFs);
        wc.removeListener("focus", onContentFocus);
      }
    } catch {}
  };

  wc.on("did-navigate", pushState);
  wc.on("did-navigate-in-page", pushState);
  wc.on("page-title-updated", pushState);
  wc.on("page-favicon-updated", onFaviconUpdated);
  wc.on("did-start-loading", onStartLoading);
  wc.on("did-stop-loading", onStopLoading);
  wc.on("enter-html-full-screen", onEnterFs);
  wc.on("leave-html-full-screen", onLeaveFs);
  wc.on("focus", onContentFocus);

  // Native window drag-to-dock detection (dragging popout onto YoonSpace's top bar or left dock)
  // Disabled on Wayland where global window/cursor coordinates are unavailable and maximized
  // mainWin bounds (0,0) cause newly popped-out windows to falsely match the dock strip.
  win.on("move", () => {
    if (
      wayland ||
      entry.isTabPillDragging ||
      entry.reattaching ||
      win.isDestroyed() ||
      win.isMaximized() ||
      win.isFullScreen() ||
      Date.now() < entry.nativeDockArmedAt
    ) {
      return;
    }
    const cursor = screen.getCursorScreenPoint();
    const hovering = canDockIntoMain(entry) && isPointInMainWindow(cursor, "dock-strip");
    setDockHoverState(entry, hovering);
    clearNativeDockTimer(entry);
    if (hovering) {
      // Linux does not emit 'moved' on release; dock cleanly once the window settles in the dock strip
      entry.nativeDockSettleTimer = setTimeout(() => {
        entry.nativeDockSettleTimer = null;
        if (
          entry.isTabPillDragging ||
          entry.reattaching ||
          win.isDestroyed() ||
          win.isMaximized() ||
          win.isFullScreen()
        ) {
          return;
        }
        const c = screen.getCursorScreenPoint();
        if (canDockIntoMain(entry) && isPointInMainWindow(c, "dock-strip")) {
          reattachPopoutToMain(entry);
        } else {
          setDockHoverState(entry, false);
        }
      }, LINUX_SETTLE_DOCK_MS);
    }
  });

  win.on("moved", () => {
    if (
      wayland ||
      entry.isTabPillDragging ||
      entry.reattaching ||
      win.isDestroyed() ||
      Date.now() < entry.nativeDockArmedAt
    ) {
      return;
    }
    clearNativeDockTimer(entry);
    if (entry.isHoveringDock && canDockIntoMain(entry)) {
      reattachPopoutToMain(entry);
    } else {
      setDockHoverState(entry, false);
    }
  });

  win.on("resize", () => {
    closePopoutOmnibar(entry);
    syncBounds();
  });
  win.on("blur", () => {
    closePopoutOmnibar(entry);
  });
  win.on("maximize", () => {
    closePopoutOmnibar(entry);
    syncBounds();
    pushState();
  });
  win.on("unmaximize", () => {
    closePopoutOmnibar(entry);
    syncBounds();
    pushState();
  });
  win.on("enter-full-screen", () => {
    isWindowFullscreen = true;
    closePopoutOmnibar(entry);
    syncBounds();
  });
  win.on("leave-full-screen", () => {
    isWindowFullscreen = false;
    isHtmlFullscreen = false;
    syncBounds();
  });

  const winId = win.id;
  popoutWindows.set(winId, entry);

  win.on("closed", () => {
    clearNativeDockTimer(entry);
    closePopoutOmnibar(entry);
    entry.omnibarOverlay.destroy();
    hideDockOverlayFor(winId);
    popoutWindows.delete(winId);
    entry.detachContentListeners();
    if (!entry.reattaching) {
      try {
        if (!wc.isDestroyed()) {
          wc.close({ waitForBeforeUnload: false });
        }
      } catch {}
    }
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
