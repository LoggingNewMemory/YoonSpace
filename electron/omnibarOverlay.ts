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

import type { BaseWindow } from "electron";
import * as path from "path";
import { OverlayView } from "./overlayView";
import { closeSitePermissionsPopover } from "./permissions";

export interface OmnibarPopupItem {
  id: string;
  value: string;
  title: string;
  subtitle?: string;
  kind: "history" | "bookmark" | "tab" | "search" | "calculator";
  removable?: boolean;
}

export interface OmnibarPopupPayload {
  open: boolean;
  items?: OmnibarPopupItem[];
  activeIndex?: number;
  query?: string;
  rect?: { x: number; y: number; width: number };
  accent?: string;
  accentSoft?: string;
}

// Omnibar dropdown overlay instance (reuses OverlayView)

const POPUP_HTML = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%;
    background: transparent;
    color: #e5e2e1;
    font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    overflow: hidden;
    user-select: none;
  }
  .frame {
    margin: 0;
    border-radius: 12px;
    background: #1b1b1f;
    border: 1px solid #3a3a44;
    padding: 6px 0;
  }
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    height: 34px;
    padding: 0 12px;
    border-left: 2px solid transparent;
    cursor: pointer;
    color: #d9d5d4;
    font-size: 12px;
  }
  .row:hover {
    background: #24242a;
    color: #ffffff;
  }
  .row.active {
    background: #2f2f38;
    color: #ffffff;
    border-left-color: var(--accent, #f85e2a);
  }
  .left {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    flex: 1;
  }
  .icon {
    width: 16px;
    height: 16px;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .texts {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    flex: 1;
  }
  .title {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .match {
    color: var(--accent-soft, #ffb59e);
    font-weight: 600;
  }
  .sub {
    font-size: 11px;
    color: #8e8a88;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .right {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }
  .badge-tab {
    padding: 2px 6px;
    border-radius: 4px;
    font-size: 10px;
    font-family: ui-monospace, monospace;
    background: rgba(122, 36, 114, 0.35);
    color: #ffabee;
    border: 1px solid rgba(255, 171, 238, 0.2);
  }
  .badge-bm {
    padding: 2px 6px;
    border-radius: 4px;
    font-size: 10px;
    font-family: ui-monospace, monospace;
    background: rgba(248, 94, 42, 0.15);
    color: #ffb59e;
    border: 1px solid rgba(248, 94, 42, 0.25);
  }
  .badge-calc {
    padding: 2px 6px;
    border-radius: 4px;
    font-size: 10px;
    font-family: ui-monospace, monospace;
    background: #14291e;
    color: #4ade80;
    border: 1px solid #235338;
  }
  .rm {
    width: 20px;
    height: 20px;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: #7a7674;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 13px;
  }
  .rm:hover {
    color: #ffb4ab;
    background: #3a2424;
  }
</style>
</head>
<body>
<div id="frame" class="frame"></div>
<script>
const ICONS = {
  bookmark: '<svg width="15" height="15" viewBox="0 0 24 24" fill="#f85e2a"><path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>',
  tab: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#ffabee" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/></svg>',
  history: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#ffb59e" stroke-width="2" stroke-linecap="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg>',
  calculator: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#4ade80" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2" width="16" height="20" rx="2"/><line x1="8" y1="6" x2="16" y2="6"/><line x1="8" y1="11" x2="8" y2="11.01"/><line x1="12" y1="11" x2="12" y2="11.01"/><line x1="16" y1="11" x2="16" y2="11.01"/><line x1="8" y1="15" x2="8" y2="15.01"/><line x1="12" y1="15" x2="12" y2="15.01"/><line x1="16" y1="15" x2="16" y2="19"/></svg>',
  search: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#9c9a98" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>'
};
function esc(s) {
  return String(s || "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}
function hl(text, q) {
  const qt = (q || "").trim();
  if (!qt) return esc(text);
  const idx = text.toLowerCase().indexOf(qt.toLowerCase());
  if (idx < 0) return esc(text);
  return esc(text.slice(0, idx)) + '<span class="match">' + esc(text.slice(idx, idx + qt.length)) + '</span>' + esc(text.slice(idx + qt.length));
}
window.__RENDER_OMNIBAR__ = function(data) {
  if (data.accent) {
    document.documentElement.style.setProperty("--accent", data.accent);
  }
  if (data.accentSoft) {
    document.documentElement.style.setProperty("--accent-soft", data.accentSoft);
  }
  const frame = document.getElementById("frame");
  const items = data.items || [];
  const activeIdx = typeof data.activeIndex === "number" ? data.activeIndex : -1;
  const query = data.query || "";
  frame.innerHTML = items.map((item, idx) => {
    const badge = item.kind === "tab"
      ? '<span class="badge-tab">Switch to tab</span>'
      : item.kind === "bookmark"
      ? '<span class="badge-bm">Bookmark</span>'
      : item.kind === "calculator"
      ? '<span class="badge-calc">Copy</span>'
      : "";
    const rm = item.removable
      ? '<button type="button" class="rm" data-rm="' + idx + '" title="Remove from history">&#10005;</button>'
      : "";
    const sub = item.subtitle && item.subtitle !== item.title
      ? '<span class="sub">— ' + esc(item.subtitle) + '</span>'
      : "";
    return '<div class="row' + (idx === activeIdx ? ' active' : '') + '" data-idx="' + idx + '">' +
      '<div class="left">' +
        '<span class="icon">' + (ICONS[item.kind] || ICONS.search) + '</span>' +
        '<div class="texts"><span class="title">' + hl(item.title, query) + '</span>' + sub + '</div>' +
      '</div>' +
      '<div class="right">' + badge + rm + '</div>' +
    '</div>';
  }).join("");
};

(() => {
  const frame = document.getElementById("frame");
  let lastHoverIdx = -1;
  frame.addEventListener("mousemove", (e) => {
    const el = e.target.closest(".row");
    if (!el) return;
    const idx = Number(el.getAttribute("data-idx"));
    if (Number.isNaN(idx) || idx === lastHoverIdx) return;
    lastHoverIdx = idx;
    frame.querySelectorAll(".row").forEach((r) => {
      r.classList.toggle("active", Number(r.getAttribute("data-idx")) === idx);
    });
    window.omnibarBridge?.sendAction({ type: "hover", index: idx });
  });
  frame.addEventListener("mouseleave", () => {
    lastHoverIdx = -1;
  });
  frame.addEventListener("mousedown", (e) => {
    const el = e.target.closest(".row");
    if (!el) return;
    e.preventDefault();
    const rmBtn = e.target.closest("[data-rm]");
    if (rmBtn) {
      window.omnibarBridge?.sendAction({ type: "remove", index: Number(rmBtn.getAttribute("data-rm")) });
      return;
    }
    window.omnibarBridge?.sendAction({ type: "select", index: Number(el.getAttribute("data-idx")) });
  });
})();
</script>
</body>
</html>`;

export function createOmnibarOverlay(getWindow?: () => BaseWindow | null): OverlayView {
  return new OverlayView({
    html: POPUP_HTML,
    preload: path.join(__dirname, "omnibarPreload.js"),
    getWindow,
  });
}

const omnibarOverlay = createOmnibarOverlay();

export function hideOmnibarPopup(): void {
  omnibarOverlay.hide();
}

export function renderOmnibarPopupOn(overlay: OverlayView, payload: OmnibarPopupPayload): void {
  if (!payload.open || !payload.items?.length || !payload.rect) {
    overlay.hide();
    return;
  }

  const rowCount = Math.min(8, payload.items.length);
  const height = rowCount * 34 + 22;
  const dataJson = JSON.stringify({
    items: payload.items,
    activeIndex: payload.activeIndex ?? -1,
    query: payload.query ?? "",
    accent: payload.accent,
    accentSoft: payload.accentSoft,
  });

  overlay.show(
    {
      x: Math.max(0, Math.round(payload.rect.x) - 2),
      y: Math.max(0, Math.round(payload.rect.y) + 6),
      width: Math.max(200, Math.round(payload.rect.width) + 4),
      height,
    },
    `window.__RENDER_OMNIBAR__ && window.__RENDER_OMNIBAR__(${dataJson})`
  );
}

export function updateOmnibarPopup(payload: OmnibarPopupPayload): void {
  if (!payload.open || !payload.items?.length || !payload.rect) {
    omnibarOverlay.hide();
    return;
  }

  closeSitePermissionsPopover();
  renderOmnibarPopupOn(omnibarOverlay, payload);
}
