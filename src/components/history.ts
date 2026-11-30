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

import { tauriIpc } from "../services/tauri_ipc";
import type { HistoryItem, HistoryTimeRange } from "../types";
import {
  getCachedFaviconSync,
  getDomain,
  getFallbackIcon,
  onFaviconCached,
} from "../utils/favicon";
import { escapeHtml } from "./dock_context_menu";

export interface HistoryController {
  element: HTMLElement;
  show: () => void;
  hide: () => void;
  toggle: () => void;
  isOpen: () => boolean;
  setLeftOffset: (offset: number) => void;
  refresh: () => Promise<void>;
  destroy: () => void;
}

function formatTime(timestamp: number): string {
  try {
    const d = new Date(timestamp);
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

function formatDateHeader(timestamp: number): string {
  const d = new Date(timestamp);
  const now = new Date();

  const isToday =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();

  if (isToday) {
    return "Today";
  }

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate();

  if (isYesterday) {
    return "Yesterday";
  }

  const diffDays = Math.floor((now.getTime() - d.getTime()) / (24 * 60 * 60 * 1000));
  if (diffDays < 7) {
    return d.toLocaleDateString([], { weekday: "long", month: "short", day: "numeric" });
  }

  return d.toLocaleDateString([], { year: "numeric", month: "short", day: "numeric" });
}

function groupHistoryByDate(items: HistoryItem[]): Map<string, HistoryItem[]> {
  const groups = new Map<string, HistoryItem[]>();
  for (const item of items) {
    const header = formatDateHeader(item.visited_at);
    const existing = groups.get(header) || [];
    existing.push(item);
    groups.set(header, existing);
  }
  return groups;
}

function renderSiteLogoHtml(
  url: string,
  dataUrl?: string,
  sizeClass = "w-7 h-7",
  iconSize = "16px"
): string {
  const src = dataUrl || getCachedFaviconSync(url);
  const fallback = getFallbackIcon(url);
  return `
    <div class="${sizeClass} rounded-lg bg-[#242428] border border-[#323238] flex items-center justify-center overflow-hidden shrink-0 select-none">
      ${
        src
          ? `<img src="${escapeHtml(src)}" alt="" draggable="false" class="w-4/5 h-4/5 object-contain rounded-sm pointer-events-none" onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='flex';" />`
          : ""
      }
      <span class="material-symbols-outlined text-[#ffb59e] items-center justify-center pointer-events-none" style="font-size: ${iconSize}; ${
        src ? "display: none;" : "display: flex;"
      }">
        ${fallback}
      </span>
    </div>
  `;
}

export function createHistoryController(
  onClose?: () => void,
  onOpenUrl?: (url: string, title?: string) => void,
  onOpenSplitUrl?: (url: string, title?: string) => void
): HistoryController {
  const sidebar = document.createElement("aside");
  sidebar.id = "yoonspace-history-sidebar";
  sidebar.className =
    "hidden fixed top-[80px] bottom-0 z-40 w-[380px] flex flex-col border-r border-[#2e2e30] bg-[#161618] text-[#e5e2e1] shadow-2xl select-none overflow-hidden transition-[left] duration-200 ease-out";
  sidebar.style.left = "64px";

  let isDrawerVisible = false;
  let historyItems: HistoryItem[] = [];
  let searchQuery = "";
  let activeFilter: "all" | "today" | "yesterday" | "week" = "all";
  let selectedIds = new Set<string>();
  let isSelectionMode = false;

  sidebar.innerHTML = `
    <!-- Header -->
    <div class="flex items-center justify-between px-4 py-3 border-b border-[#2e2e30] bg-[#1a1a1c] shrink-0">
      <div class="flex items-center gap-2.5">
        <div class="w-7 h-7 rounded-lg bg-[#28282b] flex items-center justify-center text-[#f85e2a]">
          <span class="material-symbols-outlined text-[18px]">history</span>
        </div>
        <div class="flex items-center gap-2">
          <h2 class="text-sm font-semibold text-white tracking-tight">Browsing History</h2>
          <span id="history-header-count" class="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-[#f85e2a]/20 text-[#f85e2a] border border-[#f85e2a]/30">0</span>
        </div>
      </div>

      <div class="flex items-center gap-1.5">
        <!-- Clear History Action -->
        <button
          type="button"
          id="btn-history-clear-modal"
          aria-label="Clear History"
          title="Clear History..."
          class="w-7 h-7 rounded-lg flex items-center justify-center text-[#9c9a98] hover:text-[#ffb4ab] hover:bg-[#93000a]/20 active:scale-95 transition-all cursor-pointer select-none"
        >
          <span class="material-symbols-outlined text-[17px]">delete_sweep</span>
        </button>

        <!-- Close Drawer Button -->
        <button
          type="button"
          id="btn-close-history"
          aria-label="Close History"
          title="Close History (Esc)"
          class="w-7 h-7 rounded-lg flex items-center justify-center text-[#9c9a98] hover:text-[#e5e2e1] hover:bg-[#28282b] active:scale-95 transition-all cursor-pointer select-none"
        >
          <span class="material-symbols-outlined text-[18px]">close</span>
        </button>
      </div>
    </div>

    <!-- Search & Quick Filters -->
    <div class="px-4 pt-3 pb-2.5 border-b border-[#252528] bg-[#141416] shrink-0 flex flex-col gap-2">
      <!-- Search Input Box -->
      <div class="relative flex items-center">
        <span class="material-symbols-outlined absolute left-2.5 text-[16px] text-neutral-400 pointer-events-none">search</span>
        <input
          type="text"
          id="history-search-input"
          placeholder="Search history (title or URL)..."
          autocomplete="off"
          spellcheck="false"
          class="w-full pl-8 pr-7 py-1.5 rounded-xl bg-[#1e1e22] border border-[#2e2e34] focus:border-[#f85e2a] outline-none text-xs text-white placeholder-neutral-500 transition-colors selection:bg-[#f85e2a] selection:text-white"
        />
        <button
          type="button"
          id="btn-history-search-clear"
          class="hidden absolute right-2 w-4 h-4 rounded flex items-center justify-center text-neutral-400 hover:text-white cursor-pointer"
        >
          <span class="material-symbols-outlined text-[14px]">close</span>
        </button>
      </div>

      <!-- Filter Chips & Selection Bar -->
      <div class="flex items-center justify-between gap-1 text-[11px]">
        <div class="flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5">
          <button
            type="button"
            data-filter="all"
            class="history-filter-btn px-2.5 py-1 rounded-lg font-medium transition-all cursor-pointer bg-[#f85e2a] text-black font-semibold"
          >
            All
          </button>
          <button
            type="button"
            data-filter="today"
            class="history-filter-btn px-2.5 py-1 rounded-lg font-medium transition-all cursor-pointer bg-[#202024] text-[#a09e9d] hover:text-[#e5e2e1] hover:bg-[#29292e]"
          >
            Today
          </button>
          <button
            type="button"
            data-filter="yesterday"
            class="history-filter-btn px-2.5 py-1 rounded-lg font-medium transition-all cursor-pointer bg-[#202024] text-[#a09e9d] hover:text-[#e5e2e1] hover:bg-[#29292e]"
          >
            Yesterday
          </button>
          <button
            type="button"
            data-filter="week"
            class="history-filter-btn px-2.5 py-1 rounded-lg font-medium transition-all cursor-pointer bg-[#202024] text-[#a09e9d] hover:text-[#e5e2e1] hover:bg-[#29292e]"
          >
            7 Days
          </button>
        </div>

        <button
          type="button"
          id="btn-history-toggle-select"
          class="px-2 py-1 rounded-lg text-[11px] font-medium text-[#c0bebc] hover:text-white hover:bg-[#242428] transition-colors cursor-pointer shrink-0"
        >
          Select
        </button>
      </div>

      <!-- Batch Actions Bar (Shown when Selection Mode is active) -->
      <div id="history-batch-toolbar" class="hidden flex items-center justify-between pt-1 border-t border-[#2a2a2e]">
        <span id="history-selected-count" class="text-[11px] font-medium text-[#f85e2a]">0 selected</span>
        <div class="flex items-center gap-1.5">
          <button
            type="button"
            id="btn-history-select-all"
            class="text-[11px] text-[#a09e9d] hover:text-white px-2 py-0.5 rounded cursor-pointer"
          >
            Select All
          </button>
          <button
            type="button"
            id="btn-history-delete-selected"
            disabled
            class="px-2.5 py-1 rounded-lg bg-[#93000a]/40 hover:bg-[#93000a] text-[#ffb4ab] hover:text-white disabled:opacity-40 text-[11px] font-medium transition-all cursor-pointer"
          >
            Delete
          </button>
        </div>
      </div>
    </div>

    <!-- Clear Range Dropdown Popover (Inline) -->
    <div id="history-clear-popover" class="hidden px-4 py-3 bg-[#1e1e24] border-b border-[#2e2e34] flex flex-col gap-2 shrink-0 animate-fadeIn">
      <div class="flex items-center justify-between">
        <span class="text-xs font-semibold text-white">Clear Browsing Data</span>
        <button type="button" id="btn-close-clear-popover" class="text-neutral-400 hover:text-white cursor-pointer">
          <span class="material-symbols-outlined text-[15px]">close</span>
        </button>
      </div>
      <p class="text-[11px] text-[#a09e9d]">Choose a time range to remove history entries:</p>
      <div class="grid grid-cols-2 gap-1.5 pt-1">
        <button type="button" data-clear-range="hour" class="btn-clear-range px-2.5 py-1.5 rounded-lg bg-[#28282e] hover:bg-[#34343d] text-xs text-left text-[#e5e2e1] cursor-pointer">Last hour</button>
        <button type="button" data-clear-range="day" class="btn-clear-range px-2.5 py-1.5 rounded-lg bg-[#28282e] hover:bg-[#34343d] text-xs text-left text-[#e5e2e1] cursor-pointer">Last 24 hours</button>
        <button type="button" data-clear-range="week" class="btn-clear-range px-2.5 py-1.5 rounded-lg bg-[#28282e] hover:bg-[#34343d] text-xs text-left text-[#e5e2e1] cursor-pointer">Last 7 days</button>
        <button type="button" data-clear-range="all" class="btn-clear-range px-2.5 py-1.5 rounded-lg bg-[#93000a]/40 hover:bg-[#93000a] text-xs text-left text-[#ffb4ab] hover:text-white font-medium cursor-pointer">All time</button>
      </div>
    </div>

    <!-- Scrollable History List -->
    <div id="history-items-container" class="flex-1 overflow-y-auto px-3 py-3 space-y-4 custom-scrollbar" style="scrollbar-width: thin;">
      <!-- Populated dynamically -->
    </div>
  `;

  document.body.appendChild(sidebar);

  const countBadge = sidebar.querySelector("#history-header-count") as HTMLElement;
  const searchInput = sidebar.querySelector("#history-search-input") as HTMLInputElement;
  const clearSearchBtn = sidebar.querySelector("#btn-history-search-clear") as HTMLButtonElement;
  const itemsContainer = sidebar.querySelector("#history-items-container") as HTMLElement;
  const filterBtns = sidebar.querySelectorAll(".history-filter-btn");
  const toggleSelectBtn = sidebar.querySelector("#btn-history-toggle-select") as HTMLButtonElement;
  const batchToolbar = sidebar.querySelector("#history-batch-toolbar") as HTMLElement;
  const selectedCountText = sidebar.querySelector("#history-selected-count") as HTMLElement;
  const deleteSelectedBtn = sidebar.querySelector("#btn-history-delete-selected") as HTMLButtonElement;
  const selectAllBtn = sidebar.querySelector("#btn-history-select-all") as HTMLButtonElement;
  const clearModalBtn = sidebar.querySelector("#btn-history-clear-modal") as HTMLButtonElement;
  const clearPopover = sidebar.querySelector("#history-clear-popover") as HTMLElement;
  const closeClearPopoverBtn = sidebar.querySelector("#btn-close-clear-popover") as HTMLButtonElement;

  function filterItems(): HistoryItem[] {
    let result = historyItems;

    // 1. Text filter
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      result = result.filter(
        (item) => item.title.toLowerCase().includes(q) || item.url.toLowerCase().includes(q)
      );
    }

    // 2. Date filter
    const now = Date.now();
    if (activeFilter === "today") {
      const cutoff = now - 24 * 60 * 60 * 1000;
      result = result.filter((item) => item.visited_at >= cutoff);
    } else if (activeFilter === "yesterday") {
      const cutoffStart = now - 48 * 60 * 60 * 1000;
      const cutoffEnd = now - 24 * 60 * 60 * 1000;
      result = result.filter((item) => item.visited_at >= cutoffStart && item.visited_at < cutoffEnd);
    } else if (activeFilter === "week") {
      const cutoff = now - 7 * 24 * 60 * 60 * 1000;
      result = result.filter((item) => item.visited_at >= cutoff);
    }

    return result;
  }

  function renderList(): void {
    const filtered = filterItems();
    countBadge.textContent = String(filtered.length);

    if (filtered.length === 0) {
      if (searchQuery.trim()) {
        itemsContainer.innerHTML = `
          <div class="py-12 px-4 flex flex-col items-center justify-center text-center gap-2 text-neutral-400 select-none">
            <span class="material-symbols-outlined text-[36px] text-neutral-600">search_off</span>
            <div class="text-xs font-medium text-[#e5e2e1]">No matching history found</div>
            <div class="text-[11px] text-neutral-500">No visited sites match "${escapeHtml(searchQuery)}"</div>
          </div>
        `;
      } else {
        itemsContainer.innerHTML = `
          <div class="py-12 px-4 flex flex-col items-center justify-center text-center gap-2.5 text-neutral-400 select-none">
            <div class="w-12 h-12 rounded-2xl bg-[#222226] flex items-center justify-center text-neutral-500">
              <span class="material-symbols-outlined text-[26px]">history</span>
            </div>
            <div class="text-xs font-medium text-[#e5e2e1]">No browsing history yet</div>
            <div class="text-[11px] text-neutral-500 max-w-[240px]">Websites and documentation pages you visit will appear here in chronological order.</div>
          </div>
        `;
      }
      return;
    }

    const groups = groupHistoryByDate(filtered);
    let html = "";

    groups.forEach((itemsInGroup, header) => {
      html += `
        <div class="history-group space-y-1.5">
          <div class="flex items-center justify-between px-1 py-1 sticky top-0 bg-[#161618]/95 backdrop-blur-sm z-10">
            <span class="text-[11px] font-semibold text-[#a09e9d] tracking-wide">${escapeHtml(header)}</span>
            <span class="text-[10px] font-mono text-neutral-500">${itemsInGroup.length}</span>
          </div>
          <div class="space-y-1">
      `;

      for (const item of itemsInGroup) {
        const timeStr = formatTime(item.visited_at);
        const domain = getDomain(item.url) || item.url;
        const isSelected = selectedIds.has(item.id);

        html += `
          <div
            data-history-id="${escapeHtml(item.id)}"
            data-history-url="${escapeHtml(item.url)}"
            data-history-title="${escapeHtml(item.title)}"
            class="history-row group relative flex items-center gap-2.5 px-2.5 py-2 rounded-xl bg-[#1c1c20] hover:bg-[#25252b] border border-[#2c2c32]/60 hover:border-[#3d3d46] transition-all cursor-pointer ${
              isSelected ? "border-[#f85e2a] bg-[#221c1a]" : ""
            }"
          >
            ${
              isSelectionMode
                ? `<input type="checkbox" class="history-item-checkbox accent-[#f85e2a] w-3.5 h-3.5 rounded cursor-pointer shrink-0" ${
                    isSelected ? "checked" : ""
                  } />`
                : ""
            }

            <!-- Favicon Box -->
            ${renderSiteLogoHtml(item.url, item.icon_data_url, "w-7 h-7", "16px")}

            <!-- Title & Domain / URL -->
            <div class="min-w-0 flex-1 flex flex-col justify-center">
              <div class="text-xs font-medium text-[#e5e2e1] group-hover:text-white truncate" title="${escapeHtml(item.title)}">
                ${escapeHtml(item.title)}
              </div>
              <div class="flex items-center gap-1.5 text-[10px] text-[#8e8a88] font-mono truncate">
                <span class="truncate">${escapeHtml(domain)}</span>
                <span class="text-neutral-600">•</span>
                <span class="shrink-0 text-neutral-400">${timeStr}</span>
                ${
                  item.visit_count > 1
                    ? `<span class="shrink-0 px-1 rounded bg-[#2b2b30] text-[9px] text-[#ffb59e] font-sans font-medium">${item.visit_count}x</span>`
                    : ""
                }
              </div>
            </div>

            <!-- Hover Action Buttons -->
            <div class="history-actions opacity-0 group-hover:opacity-100 flex items-center gap-0.5 shrink-0 transition-opacity">
              ${
                onOpenSplitUrl
                  ? `
                <button
                  type="button"
                  data-action="split"
                  title="Open in split view"
                  class="w-6 h-6 rounded flex items-center justify-center text-neutral-400 hover:text-white hover:bg-[#34343c] transition-colors cursor-pointer"
                >
                  <span class="material-symbols-outlined text-[15px]">vertical_split</span>
                </button>
              `
                  : ""
              }
              <button
                type="button"
                data-action="copy"
                title="Copy URL"
                class="w-6 h-6 rounded flex items-center justify-center text-neutral-400 hover:text-white hover:bg-[#34343c] transition-colors cursor-pointer"
              >
                <span class="material-symbols-outlined text-[15px]">content_copy</span>
              </button>
              <button
                type="button"
                data-action="delete"
                title="Delete from history"
                class="w-6 h-6 rounded flex items-center justify-center text-neutral-400 hover:text-[#ffb4ab] hover:bg-[#93000a]/30 transition-colors cursor-pointer"
              >
                <span class="material-symbols-outlined text-[15px]">delete</span>
              </button>
            </div>
          </div>
        `;
      }

      html += `
          </div>
        </div>
      `;
    });

    itemsContainer.innerHTML = html;
    attachRowEventListeners();
  }

  function attachRowEventListeners(): void {
    itemsContainer.querySelectorAll(".history-row").forEach((row) => {
      const id = row.getAttribute("data-history-id") || "";
      const url = row.getAttribute("data-history-url") || "";
      const title = row.getAttribute("data-history-title") || "";

      // Click to open URL (unless in selection mode or clicking on action button)
      row.addEventListener("click", (e) => {
        const target = e.target as HTMLElement;
        if (target.closest(".history-actions") || target.closest("input[type='checkbox']")) {
          return;
        }

        if (isSelectionMode) {
          if (selectedIds.has(id)) {
            selectedIds.delete(id);
          } else {
            selectedIds.add(id);
          }
          updateSelectionToolbar();
          renderList();
          return;
        }

        if (url) {
          onOpenUrl?.(url, title);
        }
      });

      // Split button
      row.querySelector("[data-action='split']")?.addEventListener("click", (e) => {
        e.stopPropagation();
        if (url) {
          onOpenSplitUrl?.(url, title);
        }
      });

      // Copy button
      row.querySelector("[data-action='copy']")?.addEventListener("click", async (e) => {
        e.stopPropagation();
        try {
          await navigator.clipboard.writeText(url);
          const icon = (e.currentTarget as HTMLElement).querySelector("span");
          if (icon) {
            icon.textContent = "check";
            setTimeout(() => {
              icon.textContent = "content_copy";
            }, 1200);
          }
        } catch {
          // ignore
        }
      });

      // Delete single item button
      row.querySelector("[data-action='delete']")?.addEventListener("click", async (e) => {
        e.stopPropagation();
        if (!id) return;
        await tauriIpc.deleteHistoryItem(id);
        historyItems = historyItems.filter((i) => i.id !== id);
        selectedIds.delete(id);
        updateSelectionToolbar();
        renderList();
      });

      // Checkbox
      const checkbox = row.querySelector(".history-item-checkbox") as HTMLInputElement | null;
      checkbox?.addEventListener("change", (e) => {
        e.stopPropagation();
        if (checkbox.checked) {
          selectedIds.add(id);
        } else {
          selectedIds.delete(id);
        }
        updateSelectionToolbar();
        renderList();
      });
    });
  }

  function updateSelectionToolbar(): void {
    selectedCountText.textContent = `${selectedIds.size} selected`;
    deleteSelectedBtn.disabled = selectedIds.size === 0;
  }

  // Search input handler
  searchInput.addEventListener("input", () => {
    searchQuery = searchInput.value;
    clearSearchBtn.classList.toggle("hidden", !searchQuery);
    renderList();
  });

  clearSearchBtn.addEventListener("click", () => {
    searchInput.value = "";
    searchQuery = "";
    clearSearchBtn.classList.add("hidden");
    searchInput.focus();
    renderList();
  });

  // Filter chips handler
  filterBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const filter = btn.getAttribute("data-filter") as "all" | "today" | "yesterday" | "week";
      activeFilter = filter;
      filterBtns.forEach((b) => {
        b.className =
          "history-filter-btn px-2.5 py-1 rounded-lg font-medium transition-all cursor-pointer bg-[#202024] text-[#a09e9d] hover:text-[#e5e2e1] hover:bg-[#29292e]";
      });
      btn.className =
        "history-filter-btn px-2.5 py-1 rounded-lg font-medium transition-all cursor-pointer bg-[#f85e2a] text-black font-semibold";
      renderList();
    });
  });

  // Selection mode toggle
  toggleSelectBtn.addEventListener("click", () => {
    isSelectionMode = !isSelectionMode;
    batchToolbar.classList.toggle("hidden", !isSelectionMode);
    toggleSelectBtn.textContent = isSelectionMode ? "Cancel" : "Select";
    if (!isSelectionMode) {
      selectedIds.clear();
      updateSelectionToolbar();
    }
    renderList();
  });

  // Select all visible items
  selectAllBtn.addEventListener("click", () => {
    const visible = filterItems();
    if (selectedIds.size === visible.length) {
      selectedIds.clear();
    } else {
      visible.forEach((i) => selectedIds.add(i.id));
    }
    updateSelectionToolbar();
    renderList();
  });

  // Delete selected items
  deleteSelectedBtn.addEventListener("click", async () => {
    if (selectedIds.size === 0) return;
    const ids = Array.from(selectedIds);
    await tauriIpc.deleteHistoryItems(ids);
    historyItems = historyItems.filter((i) => !selectedIds.has(i.id));
    selectedIds.clear();
    updateSelectionToolbar();
    renderList();
  });

  // Clear modal toggle
  clearModalBtn.addEventListener("click", () => {
    clearPopover.classList.toggle("hidden");
  });

  closeClearPopoverBtn.addEventListener("click", () => {
    clearPopover.classList.add("hidden");
  });

  // Clear range buttons
  sidebar.querySelectorAll(".btn-clear-range").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const range = btn.getAttribute("data-clear-range") as HistoryTimeRange;
      await tauriIpc.clearHistory(range);
      clearPopover.classList.add("hidden");
      await refresh();
    });
  });

  // Close drawer button
  sidebar.querySelector("#btn-close-history")?.addEventListener("click", () => {
    hide();
    onClose?.();
  });

  // Listen for favicon cached events to update icons in real time
  const unsubscribeFavicon = onFaviconCached((origin, dataUrl) => {
    if (!isDrawerVisible) return;
    let anyChanged = false;
    for (const item of historyItems) {
      if (item.url.startsWith(origin)) {
        if (!item.icon_data_url) {
          item.icon_data_url = dataUrl;
          anyChanged = true;
        }
      }
    }
    if (anyChanged) {
      renderList();
    }
  });

  async function refresh(): Promise<void> {
    try {
      const result = await tauriIpc.listHistory(undefined, 500, 0);
      historyItems = result.items || [];
      renderList();
    } catch (e) {
      console.warn("Failed to refresh history:", e);
    }
  }

  function show(): void {
    sidebar.classList.remove("hidden");
    isDrawerVisible = true;
    clearPopover.classList.add("hidden");
    refresh().then(() => {
      searchInput.focus();
    });
  }

  function hide(): void {
    sidebar.classList.add("hidden");
    isDrawerVisible = false;
    clearPopover.classList.add("hidden");
    if (isSelectionMode) {
      isSelectionMode = false;
      batchToolbar.classList.add("hidden");
      toggleSelectBtn.textContent = "Select";
      selectedIds.clear();
    }
  }

  function toggle(): void {
    if (isDrawerVisible) {
      hide();
      onClose?.();
    } else {
      show();
    }
  }

  function setLeftOffset(offset: number): void {
    sidebar.style.left = `${offset}px`;
  }

  return {
    element: sidebar,
    show,
    hide,
    toggle,
    isOpen: () => isDrawerVisible,
    setLeftOffset,
    refresh,
    destroy: () => {
      unsubscribeFavicon();
      sidebar.remove();
    },
  };
}
