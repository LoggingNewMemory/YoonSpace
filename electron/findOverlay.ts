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

import * as path from "path";
import { hideOmnibarPopup } from "./omnibarOverlay";
import { OverlayView } from "./overlayView";
import { closeSitePermissionsPopover } from "./permissions";
import { getMainWindow } from "./state";

export interface FindOverlayAnchorRect {
  x: number;
  y: number;
  width: number;
}

const OVERLAY_WIDTH = 336;
const OVERLAY_HEIGHT = 38;

const FIND_OVERLAY_HTML = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%;
    height: 100%;
    background: transparent;
    color: #e5e2e1;
    font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    overflow: hidden;
    user-select: none;
  }
  .wrap {
    width: 100%;
    height: 100%;
    padding: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .bar {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 0 8px 0 10px;
    border-radius: 12px;
    background: #171718;
    border: 1px solid #2e2e30;
  }
  .bar:focus-within {
    border-color: var(--accent, #f85e2a);
  }
  .icon-search {
    width: 15px;
    height: 15px;
    color: #9c9a98;
    flex-shrink: 0;
  }
  input {
    flex: 1;
    min-width: 0;
    height: 100%;
    background: transparent;
    border: none;
    outline: none;
    color: #e5e2e1;
    font-size: 12px;
    font-family: inherit;
    user-select: text;
  }
  input::placeholder {
    color: #6b6967;
  }
  .count {
    min-width: 38px;
    text-align: right;
    font-size: 11px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    color: #9c9a98;
    flex-shrink: 0;
  }
  .count.empty {
    color: var(--accent, #f85e2a);
  }
  .count.found {
    color: #e5e2e1;
  }
  .divider {
    width: 1px;
    height: 16px;
    background: #2e2e30;
    margin: 0 2px;
    flex-shrink: 0;
  }
  button {
    width: 24px;
    height: 24px;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: #9c9a98;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    flex-shrink: 0;
    transition: background 0.12s ease, color 0.12s ease, transform 0.08s ease;
  }
  button:hover {
    background: #28282b;
    color: #e5e2e1;
  }
  button:active {
    transform: scale(0.94);
  }
  button svg {
    width: 15px;
    height: 15px;
  }
</style>
</head>
<body>
  <div class="wrap">
    <div class="bar">
      <svg class="icon-search" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="11" cy="11" r="7"></circle>
        <path d="m20 20-3.5-3.5"></path>
      </svg>
      <input
        id="find-input"
        type="text"
        placeholder="Find in page..."
        autocomplete="off"
        spellcheck="false"
      />
      <span id="find-count" class="count">0/0</span>
      <div class="divider"></div>
      <button id="btn-prev" type="button" title="Previous Match (Shift+Enter)" aria-label="Previous Match">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="m18 15-6-6-6 6"></path>
        </svg>
      </button>
      <button id="btn-next" type="button" title="Next Match (Enter)" aria-label="Next Match">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="m6 9 6 6 6-6"></path>
        </svg>
      </button>
      <button id="btn-close" type="button" title="Close (Esc)" aria-label="Close">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M18 6 6 18"></path>
          <path d="m6 6 12 12"></path>
        </svg>
      </button>
    </div>
  </div>
  <script>
    const input = document.getElementById("find-input");
    const countEl = document.getElementById("find-count");
    const btnPrev = document.getElementById("btn-prev");
    const btnNext = document.getElementById("btn-next");
    const btnClose = document.getElementById("btn-close");

    function updateCount(activeMatchOrdinal, matches) {
      if (!input.value) {
        countEl.textContent = "0/0";
        countEl.className = "count";
        return;
      }
      countEl.textContent = activeMatchOrdinal + "/" + matches;
      countEl.className = matches === 0 ? "count empty" : "count found";
    }

    window.__FIND_OPEN__ = function(data) {
      if (data && data.accent) {
        document.documentElement.style.setProperty("--accent", data.accent);
      }
      requestAnimationFrame(() => {
        input.focus();
        input.select();
      });
      if (input.value) {
        window.findBridge?.find(input.value, { forward: true, findNext: false });
      } else {
        updateCount(0, 0);
      }
    };

    window.__FIND_RESULT__ = function(activeMatchOrdinal, matches) {
      updateCount(activeMatchOrdinal, matches);
    };

    input.addEventListener("input", () => {
      const q = input.value;
      if (!q) {
        updateCount(0, 0);
        window.findBridge?.find("", { forward: true, findNext: false });
      } else {
        window.findBridge?.find(q, { forward: true, findNext: false });
      }
    });

    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        if (input.value) {
          window.findBridge?.find(input.value, { forward: !e.shiftKey, findNext: true });
        }
      } else if (e.key === "Escape") {
        e.preventDefault();
        window.findBridge?.close();
      }
    });

    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        window.findBridge?.close();
      }
    });

    btnPrev.addEventListener("click", () => {
      if (input.value) {
        window.findBridge?.find(input.value, { forward: false, findNext: true });
      }
      input.focus();
    });

    btnNext.addEventListener("click", () => {
      if (input.value) {
        window.findBridge?.find(input.value, { forward: true, findNext: true });
      }
      input.focus();
    });

    btnClose.addEventListener("click", () => {
      window.findBridge?.close();
    });
  </script>
</body>
</html>`;

const findOverlay = new OverlayView({
  html: FIND_OVERLAY_HTML,
  preload: path.join(__dirname, "findPreload.js"),
  backgroundColor: "#00000000",
});

let lastRightOffset = 24;
let lastTopY = 78;
let lastAccent: string | undefined;

function computeFindBounds(rect?: FindOverlayAnchorRect) {
  const win = getMainWindow();
  const winBounds =
    win && !win.isDestroyed() ? win.getContentBounds() : { width: 1280, height: 840 };

  if (rect) {
    const rawX = rect.x + rect.width - OVERLAY_WIDTH + 48;
    lastRightOffset = Math.max(12, Math.round(winBounds.width - (rawX + OVERLAY_WIDTH)));
    lastTopY = Math.round(rect.y + 4);
  }

  const rawX = winBounds.width - lastRightOffset - OVERLAY_WIDTH;
  const x = Math.max(12, Math.min(Math.round(rawX), Math.max(12, winBounds.width - OVERLAY_WIDTH - 12)));
  const y = Math.max(8, Math.min(lastTopY, Math.max(8, winBounds.height - OVERLAY_HEIGHT - 8)));

  return { x, y, width: OVERLAY_WIDTH, height: OVERLAY_HEIGHT };
}

export function isFindOverlayOpen(): boolean {
  return findOverlay.isVisible();
}

export function openFindOverlay(rect?: FindOverlayAnchorRect, accent?: string): void {
  if (accent) lastAccent = accent;

  hideOmnibarPopup();
  closeSitePermissionsPopover();

  const bounds = computeFindBounds(rect);
  const payload = JSON.stringify({ accent: lastAccent });
  findOverlay.show(bounds, `window.__FIND_OPEN__ && window.__FIND_OPEN__(${payload})`, true);
}

export function closeFindOverlay(): void {
  findOverlay.hide();
}

export function toggleFindOverlay(rect?: FindOverlayAnchorRect, accent?: string): boolean {
  if (findOverlay.isVisible()) {
    closeFindOverlay();
    return false;
  }
  openFindOverlay(rect, accent);
  return true;
}

export function updateFindOverlayResult(activeMatchOrdinal: number, matches: number): void {
  if (!findOverlay.isVisible()) return;
  findOverlay.executeScript(
    `window.__FIND_RESULT__ && window.__FIND_RESULT__(${Number(activeMatchOrdinal) || 0}, ${Number(matches) || 0})`
  );
}

export function repositionFindOverlay(): void {
  if (!findOverlay.isVisible()) return;
  const bounds = computeFindBounds();
  findOverlay.show(bounds, undefined, false);
}
