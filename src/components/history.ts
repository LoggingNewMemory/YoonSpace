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
  getFallbackIcon,
  onFaviconCached,
} from "../utils/favicon";
import { escapeHtml } from "./dock_context_menu";

export interface HistoryPageController {
  element: HTMLElement;
  show: () => void;
  hide: (onHidden?: () => void, immediate?: boolean) => void;
  isOpen: () => boolean;
  refresh: () => Promise<void>;
  destroy: () => void;
}

export type HistoryController = HistoryPageController;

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
  sizeClass = "w-8 h-8",
  iconSize = "18px"
): string {
  const src = dataUrl || getCachedFaviconSync(url);
  const fallback = getFallbackIcon(url);
  return `
    <div class="${sizeClass} rounded-xl bg-[#222227] border border-[#32323a] flex items-center justify-center overflow-hidden shrink-0 select-none">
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

export function createHistoryPage(
  onBack: () => void,
  onOpenUrl: (url: string, title?: string) => void,
  onOpenSplitUrl?: (url: string, title?: string) => void
): HistoryPageController {
  const container = document.createElement("div");
  container.id = "history-page";
  container.className =
    "hidden w-full max-w-4xl mx-auto flex-1 flex flex-col py-8 px-6 text-[#e5e2e1] gap-6 select-none transition-opacity duration-200 ease-in-out opacity-0";

  let isVisibleState = false;
  let hideTimer: number | null = null;
  let historyItems: HistoryItem[] = [];
  let searchQuery = "";
  let activeFilter: "all" | "today" | "yesterday" | "week" = "all";
  let selectedIds = new Set<string>();
  let isSelectionMode = false;

  container.innerHTML = `
    <!-- Page Header -->
    <div class="flex items-center justify-between pb-5 border-b border-[#26262b]">
      <div class="flex items-center gap-4">
        <button
          type="button"
          id="btn-history-back"
          class="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1c1c20] hover:bg-[#28282e] text-[#e2bfb4] hover:text-[#e5e2e1] border border-[#2e2e34] hover:border-[#42424b] text-xs font-semibold transition-all cursor-pointer shadow-sm group"
          title="Back to Settings"
        >
          <span class="material-symbols-outlined text-base group-hover:-translate-x-0.5 transition-transform">arrow_back</span>
          <span>Back</span>
        </button>

        <div class="h-6 w-px bg-[#26262b]"></div>

        <div class="flex items-center gap-2.5">
          <div class="w-8 h-8 rounded-lg bg-[#f85e2a]/15 text-[#f85e2a] flex items-center justify-center">
            <span class="material-symbols-outlined text-lg">history</span>
          </div>
          <h1 class="text-2xl font-bold tracking-tight text-[#e5e2e1]">
            <span class="text-[#f85e2a]">Browsing</span> History
          </h1>
        </div>
      </div>

      <div class="flex items-center gap-3">
        <button
          type="button"
          id="btn-history-clear-modal"
          class="px-3.5 py-1.5 rounded-xl bg-[#25252b] hover:bg-[#93000a]/50 text-[#ffb4ab] border border-[#383842] hover:border-[#ff5449] text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
          title="Clear Browsing Data"
        >
          <span class="material-symbols-outlined text-sm">delete_sweep</span>
          <span>Clear History</span>
        </button>
      </div>
    </div>

    <!-- Clear Range Popover Card -->
    <div
      id="history-clear-popover"
      class="hidden bg-[#1c1c22] border border-[#383842] rounded-2xl p-4 flex flex-col gap-3 shadow-xl"
    >
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-2">
          <span class="material-symbols-outlined text-sm text-[#ff5449]">warning</span>
          <span class="text-xs font-semibold text-white">Clear Browsing Data</span>
        </div>
        <button type="button" id="btn-close-clear-popover" class="text-neutral-400 hover:text-white cursor-pointer">
          <span class="material-symbols-outlined text-sm">close</span>
        </button>
      </div>
      <p class="text-xs text-[#a09e9d]">Choose a time range to remove history entries from disk:</p>
      <div class="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1">
        <button type="button" data-clear-range="hour" class="btn-clear-range px-3 py-2 rounded-xl bg-[#25252b] hover:bg-[#32323a] text-xs text-center font-medium text-[#e5e2e1] cursor-pointer transition-colors">Last hour</button>
        <button type="button" data-clear-range="day" class="btn-clear-range px-3 py-2 rounded-xl bg-[#25252b] hover:bg-[#32323a] text-xs text-center font-medium text-[#e5e2e1] cursor-pointer transition-colors">Last 24 hours</button>
        <button type="button" data-clear-range="week" class="btn-clear-range px-3 py-2 rounded-xl bg-[#25252b] hover:bg-[#32323a] text-xs text-center font-medium text-[#e5e2e1] cursor-pointer transition-colors">Last 7 days</button>
        <button type="button" data-clear-range="month" class="btn-clear-range px-3 py-2 rounded-xl bg-[#25252b] hover:bg-[#32323a] text-xs text-center font-medium text-[#e5e2e1] cursor-pointer transition-colors">Last 4 weeks</button>
        <button type="button" data-clear-range="all" class="btn-clear-range px-3 py-2 rounded-xl bg-[#93000a]/40 hover:bg-[#93000a] text-xs text-center font-semibold text-[#ffb4ab] hover:text-white cursor-pointer transition-colors">All time</button>
      </div>
    </div>

    <!-- Search & Filter Bar Card -->
    <div class="bg-[#18181b] border border-[#28282e] rounded-2xl p-4 flex flex-col gap-3.5 shadow-sm">
      <!-- Search Input -->
      <div class="relative flex items-center">
        <span class="material-symbols-outlined absolute left-3.5 text-base text-[#76757a] pointer-events-none">search</span>
        <input
          type="text"
          id="history-search-input"
          placeholder="Search history by page title, domain, or URL..."
          autocomplete="off"
          spellcheck="false"
          class="w-full pl-10 pr-9 py-2.5 rounded-xl bg-[#202025] border border-[#2e2e36] focus:border-[#f85e2a] outline-none text-xs text-white placeholder-[#76757a] transition-colors selection:bg-[#f85e2a] selection:text-white"
        />
        <button
          type="button"
          id="btn-history-search-clear"
          class="hidden absolute right-3 w-5 h-5 rounded flex items-center justify-center text-neutral-400 hover:text-white cursor-pointer"
        >
          <span class="material-symbols-outlined text-sm">close</span>
        </button>
      </div>

      <!-- Filter Buttons & Selection Toggle -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            data-filter="all"
            class="history-filter-btn px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer bg-[#f85e2a] text-black"
          >
            All
          </button>
          <button
            type="button"
            data-filter="today"
            class="history-filter-btn px-3 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer bg-[#222227] text-[#a09e9d] hover:text-[#e5e2e1] hover:bg-[#2e2e36]"
          >
            Today
          </button>
          <button
            type="button"
            data-filter="yesterday"
            class="history-filter-btn px-3 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer bg-[#222227] text-[#a09e9d] hover:text-[#e5e2e1] hover:bg-[#2e2e36]"
          >
            Yesterday
          </button>
          <button
            type="button"
            data-filter="week"
            class="history-filter-btn px-3 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer bg-[#222227] text-[#a09e9d] hover:text-[#e5e2e1] hover:bg-[#2e2e36]"
          >
            Last 7 Days
          </button>
        </div>

        <div class="flex items-center gap-2">
          <button
            type="button"
            id="btn-history-toggle-select"
            class="px-3 py-1.5 rounded-xl text-xs font-medium text-[#e5e2e1] bg-[#222227] hover:bg-[#2e2e36] border border-[#32323a] transition-all cursor-pointer flex items-center gap-1.5"
          >
            <span class="material-symbols-outlined text-sm">checklist</span>
            <span id="btn-history-select-label">Select</span>
          </button>
        </div>
      </div>

      <!-- Batch Toolbar -->
      <div
        id="history-batch-toolbar"
        class="hidden flex items-center justify-between pt-3 border-t border-[#25252a]"
      >
        <div class="flex items-center gap-3">
          <button
            type="button"
            id="btn-history-select-all"
            class="px-2.5 py-1 rounded-lg text-xs text-[#a09e9d] hover:text-white bg-[#222227] hover:bg-[#2e2e36] cursor-pointer transition-colors"
          >
            Select All
          </button>
          <span id="history-selected-count" class="text-xs font-mono font-semibold text-[#f85e2a]">0 selected</span>
        </div>

        <button
          type="button"
          id="btn-history-delete-selected"
          disabled
          class="px-3 py-1.5 rounded-xl bg-[#93000a]/40 hover:bg-[#93000a] text-[#ffb4ab] hover:text-white disabled:opacity-40 text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5"
        >
          <span class="material-symbols-outlined text-sm">delete</span>
          <span>Delete Selected</span>
        </button>
      </div>
    </div>

    <!-- History Items Container -->
    <div id="history-items-container" class="flex flex-col gap-6 pb-16">
      <!-- Populated dynamically -->
    </div>
  `;

  const backBtn = container.querySelector("#btn-history-back") as HTMLButtonElement;
  const searchInput = container.querySelector("#history-search-input") as HTMLInputElement;
  const clearSearchBtn = container.querySelector("#btn-history-search-clear") as HTMLButtonElement;
  const itemsContainer = container.querySelector("#history-items-container") as HTMLElement;
  const filterBtns = container.querySelectorAll(".history-filter-btn");
  const toggleSelectBtn = container.querySelector("#btn-history-toggle-select") as HTMLButtonElement;
  const selectLabel = container.querySelector("#btn-history-select-label") as HTMLElement;
  const batchToolbar = container.querySelector("#history-batch-toolbar") as HTMLElement;
  const selectedCountText = container.querySelector("#history-selected-count") as HTMLElement;
  const deleteSelectedBtn = container.querySelector("#btn-history-delete-selected") as HTMLButtonElement;
  const selectAllBtn = container.querySelector("#btn-history-select-all") as HTMLButtonElement;
  const clearModalBtn = container.querySelector("#btn-history-clear-modal") as HTMLButtonElement;
  const clearPopover = container.querySelector("#history-clear-popover") as HTMLElement;
  const closeClearPopoverBtn = container.querySelector("#btn-close-clear-popover") as HTMLButtonElement;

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

    if (filtered.length === 0) {
      if (searchQuery.trim()) {
        itemsContainer.innerHTML = `
          <div class="bg-[#18181b] border border-[#28282e] rounded-2xl py-16 px-6 flex flex-col items-center justify-center text-center gap-3 text-neutral-400 select-none shadow-sm">
            <span class="material-symbols-outlined text-4xl text-neutral-600">search_off</span>
            <div class="text-sm font-semibold text-[#e5e2e1]">No matching history found</div>
            <div class="text-xs text-neutral-500">No visited sites match "${escapeHtml(searchQuery)}"</div>
          </div>
        `;
      } else {
        itemsContainer.innerHTML = `
          <div class="bg-[#18181b] border border-[#28282e] rounded-2xl py-16 px-6 flex flex-col items-center justify-center text-center gap-3 text-neutral-400 select-none shadow-sm">
            <div class="w-14 h-14 rounded-2xl bg-[#222227] flex items-center justify-center text-neutral-500">
              <span class="material-symbols-outlined text-3xl">history</span>
            </div>
            <div class="text-sm font-semibold text-[#e5e2e1]">No browsing history yet</div>
            <div class="text-xs text-neutral-500 max-w-sm">Websites and documentation pages you visit will appear here in chronological order.</div>
          </div>
        `;
      }
      return;
    }

    const groups = groupHistoryByDate(filtered);
    let html = "";

    groups.forEach((itemsInGroup, header) => {
      html += `
        <div class="history-group flex flex-col gap-2">
          <div class="flex items-center justify-between px-1">
            <h3 class="text-xs font-bold text-[#a09e9d] uppercase tracking-wider">${escapeHtml(header)}</h3>
            <span class="text-xs font-mono text-[#76757a]">${itemsInGroup.length} items</span>
          </div>

          <div class="bg-[#18181b] border border-[#28282e] rounded-2xl divide-y divide-[#232328] overflow-hidden shadow-sm">
      `;

      for (const item of itemsInGroup) {
        const timeStr = formatTime(item.visited_at);
        const isSelected = selectedIds.has(item.id);

        html += `
          <div
            data-history-id="${escapeHtml(item.id)}"
            data-history-url="${escapeHtml(item.url)}"
            data-history-title="${escapeHtml(item.title)}"
            class="history-row group relative flex items-center gap-3.5 px-4 py-3 hover:bg-[#222227] transition-all cursor-pointer ${
              isSelected ? "bg-[#f85e2a]/10" : ""
            }"
          >
            ${
              isSelectionMode
                ? `<input type="checkbox" class="history-item-checkbox accent-[#f85e2a] w-4 h-4 rounded cursor-pointer shrink-0" ${
                    isSelected ? "checked" : ""
                  } />`
                : ""
            }

            <!-- Favicon Box -->
            ${renderSiteLogoHtml(item.url, item.icon_data_url, "w-8 h-8", "18px")}

            <!-- Title & Domain / URL -->
            <div class="min-w-0 flex-1 flex flex-col justify-center gap-0.5">
              <div class="text-xs font-semibold text-[#e5e2e1] group-hover:text-[#ffb59e] truncate transition-colors" title="${escapeHtml(item.title)}">
                ${escapeHtml(item.title)}
              </div>
              <div class="flex items-center gap-2 text-[11px] text-[#8e8d91] font-mono truncate">
                <span class="truncate">${escapeHtml(item.url)}</span>
              </div>
            </div>

            <!-- Time and Quick Actions -->
            <div class="flex items-center gap-2 shrink-0">
              <span class="text-xs font-mono text-[#76757a] whitespace-nowrap">${timeStr}</span>

              <div class="history-actions opacity-0 group-hover:opacity-100 flex items-center gap-1 transition-opacity">
                ${
                  onOpenSplitUrl
                    ? `
                  <button
                    type="button"
                    data-action="split"
                    title="Open in split view"
                    class="w-7 h-7 rounded-lg flex items-center justify-center text-neutral-400 hover:text-white hover:bg-[#2e2e36] transition-colors cursor-pointer"
                  >
                    <span class="material-symbols-outlined text-[16px]">vertical_split</span>
                  </button>
                `
                    : ""
                }
                <button
                  type="button"
                  data-action="copy"
                  title="Copy URL"
                  class="w-7 h-7 rounded-lg flex items-center justify-center text-neutral-400 hover:text-white hover:bg-[#2e2e36] transition-colors cursor-pointer"
                >
                  <span class="material-symbols-outlined text-[16px]">content_copy</span>
                </button>
                <button
                  type="button"
                  data-action="delete"
                  title="Delete from history"
                  class="w-7 h-7 rounded-lg flex items-center justify-center text-neutral-400 hover:text-[#ffb4ab] hover:bg-[#93000a]/30 transition-colors cursor-pointer"
                >
                  <span class="material-symbols-outlined text-[16px]">delete</span>
                </button>
              </div>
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

      // Click row to open URL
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
          onOpenUrl(url, title);
        }
      });

      // Split action button
      row.querySelector("[data-action='split']")?.addEventListener("click", (e) => {
        e.stopPropagation();
        if (url && onOpenSplitUrl) {
          onOpenSplitUrl(url, title);
        }
      });

      // Copy action button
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

  // Back button
  backBtn.addEventListener("click", () => {
    onBack();
  });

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
          "history-filter-btn px-3 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer bg-[#222227] text-[#a09e9d] hover:text-[#e5e2e1] hover:bg-[#2e2e36]";
      });
      btn.className =
        "history-filter-btn px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer bg-[#f85e2a] text-black";
      renderList();
    });
  });

  // Selection mode toggle
  toggleSelectBtn.addEventListener("click", () => {
    isSelectionMode = !isSelectionMode;
    batchToolbar.classList.toggle("hidden", !isSelectionMode);
    selectLabel.textContent = isSelectionMode ? "Cancel" : "Select";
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
  container.querySelectorAll(".btn-clear-range").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const range = btn.getAttribute("data-clear-range") as HistoryTimeRange;
      await tauriIpc.clearHistory(range);
      clearPopover.classList.add("hidden");
      await refresh();
    });
  });

  // Listen for favicon cached events to update icons in real time
  const unsubscribeFavicon = onFaviconCached((origin, dataUrl) => {
    if (!isVisibleState) return;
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

  function cancelTimers() {
    if (hideTimer !== null) {
      window.clearTimeout(hideTimer);
      hideTimer = null;
    }
  }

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
    cancelTimers();
    isVisibleState = true;
    clearPopover.classList.add("hidden");

    container.classList.remove("hidden", "pointer-events-none", "opacity-100");
    container.classList.add("opacity-0");
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (!isVisibleState) return;
        container.classList.remove("opacity-0");
        container.classList.add("opacity-100");
      });
    });

    void refresh().then(() => {
      searchInput.focus();
    });
  }

  function hide(onHidden?: () => void, immediate = false): void {
    cancelTimers();
    isVisibleState = false;
    clearPopover.classList.add("hidden");

    if (isSelectionMode) {
      isSelectionMode = false;
      batchToolbar.classList.add("hidden");
      selectLabel.textContent = "Select";
      selectedIds.clear();
    }

    if (immediate || container.classList.contains("hidden")) {
      container.classList.add("hidden", "opacity-0");
      container.classList.remove("opacity-100", "pointer-events-none");
      onHidden?.();
      return;
    }

    container.classList.remove("opacity-100");
    container.classList.add("opacity-0", "pointer-events-none");
    hideTimer = window.setTimeout(() => {
      hideTimer = null;
      if (isVisibleState) return;
      container.classList.add("hidden");
      container.classList.remove("pointer-events-none");
      onHidden?.();
    }, 200);
  }

  return {
    element: container,
    show,
    hide,
    isOpen: () => isVisibleState,
    refresh,
    destroy: () => {
      unsubscribeFavicon();
      container.remove();
    },
  };
}

export const createHistoryController = createHistoryPage;
