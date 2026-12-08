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

import type { MinimizedTab } from "../types";
import { getCachedFaviconSync, getFaviconUrl, getFallbackIcon, markFaviconFailed } from "../utils/favicon";
import { escapeHtml } from "../utils/html";

export interface DockController {
  element: HTMLElement;
  getWidth: () => number;
  isExpanded: () => boolean;
  toggleExpanded: () => void;
  setExpanded: (expanded: boolean) => void;
  addTab: (tab: MinimizedTab) => void;
  removeTab: (tabId: string) => void;
  updateTabTitle: (tabId: string, title: string, leftTitle?: string, rightTitle?: string) => void;
  updateTabUrl: (tabId: string, url: string, pane?: "left" | "right") => void;
  updateTabIcon: (tabId: string) => void;
  setTabIcon: (tabId: string, dataUrl: string, pane?: "left" | "right") => void;
  setActiveTabId: (activeTabId: string | null) => void;
  getActiveTabId: () => string | null;
  getTabs: () => MinimizedTab[];
  getTab: (tabId: string) => MinimizedTab | undefined;
  replaceTabs: (tabs: MinimizedTab[], activeId?: string | null) => void;
  setMediaActive: (active: boolean) => void;
  setMediaPlaying: (playing: boolean) => void;
  setBookmarkActive: (active: boolean) => void;
  setPerformanceActive: (active: boolean) => void;
  setPerformancePreset: (preset: "battery" | "balanced" | "performance") => void;
  refreshIcons: () => void;
}

function renderSingleIcon(tab: MinimizedTab, liveIcon?: string): string {
  const favicon = liveIcon || getFaviconUrl(tab.url);
  const fallback = tab.icon || getFallbackIcon(tab.url, tab.title);
  return `
    <div class="site-icon-box pointer-events-none w-6 h-6 rounded-md flex items-center justify-center overflow-hidden shrink-0 bg-[#252528]/80 select-none" data-favicon-url="${escapeHtml(tab.url || "")}" data-tab-icon-key="${escapeHtml(tab.id)}" data-icon-size="w-[18px] h-[18px] object-contain rounded-sm">
      ${
        favicon
          ? `<img src="${favicon}" alt="" draggable="false" class="site-favicon-img pointer-events-none w-[18px] h-[18px] object-contain rounded-sm select-none" onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='flex';" />`
          : ""
      }
      <span class="material-symbols-outlined site-fallback-icon pointer-events-none text-[17px] text-[#ffb59e] select-none ${
        favicon ? "hidden" : "flex"
      } items-center justify-center" style="${favicon ? "display: none;" : "display: flex;"}">
        ${fallback}
      </span>
    </div>
  `;
}

function renderSplitIcons(tab: MinimizedTab, leftLiveIcon?: string, rightLiveIcon?: string): string {
  const leftFavicon = leftLiveIcon || getFaviconUrl(tab.leftUrl);
  const rightFavicon = rightLiveIcon || getFaviconUrl(tab.rightUrl);
  const leftFallback = tab.leftIcon || getFallbackIcon(tab.leftUrl, tab.leftTitle || tab.title);
  const rightFallback = tab.rightIcon || getFallbackIcon(tab.rightUrl, tab.rightTitle || tab.title);

  return `
    <div class="flex items-center justify-center gap-1 shrink-0 h-6 pointer-events-none select-none">
      <!-- Left Site Icon -->
      <div class="site-icon-box w-4 h-4 rounded-sm flex items-center justify-center overflow-hidden shrink-0 bg-[#252528]/80 pointer-events-none select-none" data-favicon-url="${escapeHtml(tab.leftUrl || "")}" data-tab-icon-key="${escapeHtml(`${tab.id}_left`)}" data-icon-size="w-3.5 h-3.5 object-contain">
        ${
          leftFavicon
            ? `<img src="${leftFavicon}" alt="" draggable="false" class="site-favicon-img w-3.5 h-3.5 object-contain pointer-events-none select-none" onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='flex';" />`
            : ""
        }
        <span class="material-symbols-outlined site-fallback-icon pointer-events-none select-none text-[12px] text-[#ffb59e] ${
          leftFavicon ? "hidden" : "flex"
        } items-center justify-center" style="${leftFavicon ? "display: none;" : "display: flex;"}">
          ${leftFallback}
        </span>
      </div>

      <!-- Vertical Divider | between the two site icons -->
      <div class="w-px h-3.5 bg-[#454545] shrink-0 pointer-events-none"></div>

      <!-- Right Site Icon -->
      <div class="site-icon-box w-4 h-4 rounded-sm flex items-center justify-center overflow-hidden shrink-0 bg-[#252528]/80 pointer-events-none select-none" data-favicon-url="${escapeHtml(tab.rightUrl || "")}" data-tab-icon-key="${escapeHtml(`${tab.id}_right`)}" data-icon-size="w-3.5 h-3.5 object-contain">
        ${
          rightFavicon
            ? `<img src="${rightFavicon}" alt="" draggable="false" class="site-favicon-img w-3.5 h-3.5 object-contain pointer-events-none select-none" onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='flex';" />`
            : ""
        }
        <span class="material-symbols-outlined site-fallback-icon pointer-events-none select-none text-[12px] text-[#ffb59e] ${
          rightFavicon ? "hidden" : "flex"
        } items-center justify-center" style="${rightFavicon ? "display: none;" : "display: flex;"}">
          ${rightFallback}
        </span>
      </div>
    </div>
  `;
}

export function createDock(
  onSelectTab: (tabId: "workspaces" | "bookmarks" | "history" | "settings" | "home") => void,
  onActivateTab?: (tab: MinimizedTab) => void,
  onCloseTab?: (tabId: string) => void,
  onNewTab?: () => void,
  onToggleExpanded?: (expanded: boolean) => void,
  onTabDragStart?: (tab: MinimizedTab) => void,
  onTabDragEnd?: (
    tab: MinimizedTab,
    x: number,
    y: number,
    screenX?: number,
    screenY?: number
  ) => void,
  onTabDragMove?: (tab: MinimizedTab, x: number, y: number) => void,
  onTabDragCancel?: () => void,
  onToggleMedia?: () => void,
  onTogglePerformance?: () => void
): DockController {
  const aside = document.createElement("aside");
  aside.id = "app-dock";

  const tabsMap = new Map<string, MinimizedTab>();
  const liveTabFavicons = new Map<string, string>();
  let currentActiveTabId: string | null = null;
  let isExpanded = false;
  let isMediaActiveState = false;
  let isMediaPlayingState = false;
  let isBookmarkActiveState = false;
  let isPerformanceActiveState = false;
  let currentPerformancePreset: "battery" | "balanced" | "performance" = "balanced";

  const updatePerformanceButtonUI = () => {
    const perfBtn = aside.querySelector("#dock-btn-performance") as HTMLElement | null;
    const icon = aside.querySelector("#dock-performance-icon") as HTMLElement | null;
    const badge = aside.querySelector("#dock-performance-badge") as HTMLElement | null;

    let accentColor = "#38bdf8"; // Balanced (cyan/blue)
    let iconName = "speed";
    let label = "Balanced";

    if (currentPerformancePreset === "battery") {
      accentColor = "#4ade80"; // Green
      iconName = "battery_saver";
      label = "Battery";
    } else if (currentPerformancePreset === "performance") {
      accentColor = "#f85e2a"; // Orange
      iconName = "speed";
      label = "Performance";
    }

    if (perfBtn) {
      if (isPerformanceActiveState) {
        perfBtn.classList.add("bg-[#222224]", "shadow-sm");
        perfBtn.style.color = accentColor;
        perfBtn.classList.remove("text-[#e2bfb4]");
      } else {
        perfBtn.classList.remove("bg-[#222224]", "shadow-sm");
        perfBtn.style.color = "";
        perfBtn.classList.add("text-[#e2bfb4]");
      }
    }

    if (icon) {
      icon.textContent = iconName;
      if (isPerformanceActiveState) {
        icon.style.color = accentColor;
      } else {
        icon.style.color = "";
      }
    }

    if (badge) {
      badge.textContent = label;
      if (currentPerformancePreset === "battery") {
        badge.className = "px-1.5 py-0.5 text-[10px] font-semibold rounded-md bg-[#14291e] text-[#4ade80] border border-[#235338]";
      } else if (currentPerformancePreset === "performance") {
        badge.className = "px-1.5 py-0.5 text-[10px] font-semibold rounded-md bg-[#351a14] text-[#f85e2a] border border-[#6b2c1d]";
      } else {
        badge.className = "px-1.5 py-0.5 text-[10px] font-semibold rounded-md bg-[#132838] text-[#38bdf8] border border-[#1e4868]";
      }
    }
  };

  const updateBookmarkButtonUI = () => {
    const addBtn = aside.querySelector("#dock-btn-add");
    if (!addBtn) return;
    if (isBookmarkActiveState) {
      addBtn.classList.add("bg-[#222224]", "text-[#f85e2a]", "shadow-sm");
      addBtn.classList.remove("text-[#e2bfb4]");
    } else {
      addBtn.classList.remove("bg-[#222224]", "text-[#f85e2a]", "shadow-sm");
      addBtn.classList.add("text-[#e2bfb4]");
    }
  };

  const updateMediaButtonUI = () => {
    const mediaBtn = aside.querySelector("#dock-btn-media");
    const icon = aside.querySelector("#dock-media-icon");

    if (mediaBtn) {
      if (isMediaActiveState) {
        mediaBtn.classList.add("bg-[#222224]", "text-[#f85e2a]", "shadow-sm");
        mediaBtn.classList.remove("text-[#e2bfb4]");
      } else {
        mediaBtn.classList.remove("bg-[#222224]", "text-[#f85e2a]", "shadow-sm");
        mediaBtn.classList.add("text-[#e2bfb4]");
      }
    }

    if (icon) {
      icon.textContent = "music_note";
      icon.classList.toggle("text-[#f85e2a]", isMediaPlayingState);
    }
  };

  const updateShell = () => {
    if (!isExpanded) {
      aside.className =
        "fixed left-0 top-20 bottom-0 w-16 bg-[#0e0e0e] z-40 flex flex-col py-3.5 justify-between border-r border-[#202020] shadow-[2px_0_12px_rgba(0,0,0,0.4)] select-none overflow-hidden transition-[width] duration-200 ease-out";

      aside.innerHTML = `
        <!-- Top Navigation & Tabs Section -->
        <div class="flex flex-col items-center w-full px-2 gap-2 flex-1 min-h-0 overflow-y-auto">
          <!-- 2x2 Grid View, Bookmarks & Expand Toggle Buttons -->
          <nav class="flex flex-col items-center gap-2 w-full shrink-0">
            <!-- Workspaces 2x2 Grid Button -->
            <button
              id="dock-btn-workspaces"
              title="YoonSpace"
              class="dock-item relative w-11 h-11 rounded-xl flex items-center justify-center transition-all text-[#FFDBD0] bg-[#222224] hover:bg-[#2c2c30] cursor-pointer shadow-sm shrink-0"
            >
              <span class="material-symbols-outlined text-[22px]">grid_view</span>
            </button>

            <!-- Bookmarks Button -->
            <button
              id="dock-btn-add"
              title="Bookmarks (Ctrl+D)"
              class="dock-item w-11 h-11 rounded-xl flex items-center justify-center text-[#e2bfb4] hover:bg-[#202020] hover:text-[#e5e2e1] transition-all cursor-pointer shrink-0"
            >
              <span class="material-symbols-outlined text-[22px]">bookmarks</span>
            </button>

            <!-- Expand Sidebar Toggle Button -->
            <button
              id="dock-btn-toggle"
              title="Expand Sidebar (Ctrl+B)"
              class="dock-item w-11 h-6 rounded-md flex items-center justify-center text-[#707076] hover:text-[#e5e2e1] hover:bg-[#202022] transition-colors cursor-pointer shrink-0"
            >
              <span class="material-symbols-outlined text-[17px]">dock_to_right</span>
            </button>
          </nav>

          <!-- Divider line below top buttons -->
          <div class="w-11 h-px bg-[#202020] my-0.5 shrink-0"></div>

          <!-- Web Tabs Container -->
          <div id="dock-tabs-list" class="flex flex-col items-center gap-2 w-full"></div>
        </div>

        <!-- Bottom Settings & Media Actions -->
        <div class="flex flex-col items-center w-full px-2 gap-2 pt-2 shrink-0">
          <!-- Yoon Performance Button -->
          <button
            id="dock-btn-performance"
            title="Yoon Performance"
            class="dock-item w-11 h-11 rounded-xl flex items-center justify-center text-[#e2bfb4] hover:bg-[#202020] hover:text-[#e5e2e1] transition-all cursor-pointer shrink-0"
          >
            <span id="dock-performance-icon" class="material-symbols-outlined text-[22px]">speed</span>
          </button>

          <!-- Music / Media Control Button -->
          <button
            id="dock-btn-media"
            title="Music & Media Control"
            class="dock-item relative w-11 h-11 rounded-xl flex items-center justify-center text-[#e2bfb4] hover:bg-[#202020] hover:text-[#e5e2e1] transition-all cursor-pointer shrink-0"
          >
            <span id="dock-media-icon" class="material-symbols-outlined text-[22px]">music_note</span>
          </button>

          <!-- Settings Button -->
          <button
            id="dock-btn-settings"
            title="Browser Settings"
            class="dock-item w-11 h-11 rounded-xl flex items-center justify-center text-[#e2bfb4] hover:bg-[#202020] hover:text-[#e5e2e1] transition-all cursor-pointer shrink-0"
          >
            <span class="material-symbols-outlined text-[22px]">settings</span>
          </button>
        </div>
      `;
    } else {
      aside.className =
        "fixed left-0 top-20 bottom-0 w-[220px] bg-[#0e0e0e] z-40 flex flex-col py-3.5 px-2.5 justify-between border-r border-[#202020] shadow-[2px_0_16px_rgba(0,0,0,0.5)] select-none overflow-hidden transition-[width] duration-200 ease-out";

      aside.innerHTML = `
        <!-- Top Navigation & Tabs Section (Arc / Zen Style) -->
        <div class="flex flex-col items-start w-full gap-2 flex-1 min-h-0 overflow-y-auto">
          <!-- Top Row: Workspaces label + Collapse button -->
          <div class="flex items-center justify-between w-full shrink-0">
            <button
              id="dock-btn-workspaces"
              title="YoonSpace"
              class="flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-[#FFDBD0] bg-[#222224] hover:bg-[#2c2c30] transition-colors cursor-pointer text-xs font-semibold shadow-sm"
            >
              <span class="material-symbols-outlined text-[19px]">grid_view</span>
              <span>YoonSpace</span>
            </button>

            <button
              id="dock-btn-toggle"
              title="Collapse Sidebar (Ctrl+B)"
              class="w-7 h-7 rounded-lg flex items-center justify-center text-[#88888e] hover:text-[#e5e2e1] hover:bg-[#202022] transition-colors cursor-pointer"
            >
              <span class="material-symbols-outlined text-[18px]">dock_to_left</span>
            </button>
          </div>

          <!-- Bookmarks full row button -->
          <button
            id="dock-btn-add"
            title="Bookmarks (Ctrl+D)"
            class="w-full h-8 px-2.5 rounded-xl flex items-center gap-2 text-[#e2bfb4] hover:bg-[#202022] hover:text-[#e5e2e1] border border-[#2b2b2e] hover:border-[#3d3d42] transition-colors cursor-pointer text-xs font-medium shrink-0"
          >
            <span class="material-symbols-outlined text-[17px]">bookmarks</span>
            <span class="truncate">Bookmarks</span>
          </button>

          <!-- Divider line below top buttons -->
          <div class="w-full h-px bg-[#202020] my-0.5 shrink-0"></div>

          <!-- Web Tabs Container -->
          <div id="dock-tabs-list" class="flex flex-col items-start gap-1.5 w-full"></div>
        </div>

        <!-- Bottom Settings & Media Actions -->
        <div class="flex flex-col items-start w-full gap-1.5 pt-2 shrink-0">
          <!-- Yoon Performance Button -->
          <button
            id="dock-btn-performance"
            title="Yoon Performance"
            class="w-full h-9 px-2.5 rounded-xl flex items-center gap-2.5 text-[#e2bfb4] hover:bg-[#202022] hover:text-[#e5e2e1] transition-colors cursor-pointer text-xs font-medium relative"
          >
            <span id="dock-performance-icon" class="material-symbols-outlined text-[18px]">speed</span>
            <span class="flex-1 text-left truncate">Performance</span>
            <span id="dock-performance-badge" class="px-1.5 py-0.5 text-[10px] font-semibold rounded-md bg-[#132838] text-[#38bdf8] border border-[#1e4868]">Balanced</span>
          </button>

          <!-- Music / Media Control Button -->
          <button
            id="dock-btn-media"
            title="Music & Media Control"
            class="w-full h-9 px-2.5 rounded-xl flex items-center gap-2.5 text-[#e2bfb4] hover:bg-[#202022] hover:text-[#e5e2e1] transition-colors cursor-pointer text-xs font-medium relative"
          >
            <span id="dock-media-icon" class="material-symbols-outlined text-[18px]">music_note</span>
            <span class="flex-1 text-left truncate">Music &amp; Media</span>
          </button>

          <!-- Settings Button -->
          <button
            id="dock-btn-settings"
            title="Browser Settings"
            class="w-full h-9 px-2.5 rounded-xl flex items-center gap-2.5 text-[#e2bfb4] hover:bg-[#202022] hover:text-[#e5e2e1] transition-colors cursor-pointer text-xs font-medium"
          >
            <span class="material-symbols-outlined text-[18px]">settings</span>
            <span>Settings</span>
          </button>
        </div>
      `;
    }

    // Attach common navigation button handlers
    aside.querySelector("#dock-btn-workspaces")?.addEventListener("click", () => {
      setActiveTabId(null);
      onSelectTab("workspaces");
    });

    aside.querySelector("#dock-btn-add")?.addEventListener("click", () => {
      if (onNewTab) {
        onNewTab();
      } else {
        onSelectTab("bookmarks");
      }
    });

    aside.querySelector("#dock-btn-toggle")?.addEventListener("click", () => {
      toggleExpanded();
    });

    aside.querySelector("#dock-btn-performance")?.addEventListener("click", () => {
      onTogglePerformance?.();
    });

    aside.querySelector("#dock-btn-media")?.addEventListener("click", () => {
      onToggleMedia?.();
    });

    aside.querySelector("#dock-btn-settings")?.addEventListener("click", () => {
      onSelectTab("settings");
    });

    updatePerformanceButtonUI();
    updateMediaButtonUI();
    updateBookmarkButtonUI();
  };

  const syncTabsOrderFromDom = () => {
    const tabsContainer = aside.querySelector("#dock-tabs-list");
    if (!tabsContainer) return;
    const orderedTabs: MinimizedTab[] = [];
    tabsContainer.querySelectorAll<HTMLElement>(".dock-tab-wrapper").forEach((el) => {
      const id = el.getAttribute("data-tab-id");
      if (id) {
        const tab = tabsMap.get(id);
        if (tab) orderedTabs.push(tab);
      }
    });
    if (orderedTabs.length === tabsMap.size) {
      tabsMap.clear();
      for (const t of orderedTabs) {
        tabsMap.set(t.id, t);
      }
    }
  };

  const createTabElement = (tab: MinimizedTab, isActive: boolean): HTMLElement => {
    const isSplit = Boolean(tab.isSplit && tab.leftUrl && tab.rightUrl);
    const wrapper = document.createElement("div");
    wrapper.setAttribute("data-tab-id", tab.id);
    wrapper.setAttribute("title", tab.title);
    wrapper.ondragstart = (e) => e.preventDefault();

    const iconsHtml = isSplit
      ? renderSplitIcons(tab, liveTabFavicons.get(`${tab.id}_left`), liveTabFavicons.get(`${tab.id}_right`))
      : renderSingleIcon(tab, liveTabFavicons.get(tab.id));

    const attachPointerAndDrag = (p: HTMLElement) => {
      let pointerStartX = 0;
      let pointerStartY = 0;
      let baseOffsetTop = 0;
      let isPointerDown = false;
      let isDragging = false;
      let hasLeftDock = false;
      let didDrag = false;
      const DRAG_THRESHOLD = 6;

      p.ondragstart = (e) => e.preventDefault();

      const isInsideDock = (x: number, y: number) => {
        const dockRect = aside.getBoundingClientRect();
        return x >= dockRect.left && x <= dockRect.right && y >= 0 && y <= window.innerHeight;
      };

      const enterDockReorderVisuals = () => {
        wrapper.style.transition = "none";
        wrapper.style.zIndex = "50";
        wrapper.style.cursor = "grabbing";
        p.style.cursor = "grabbing";
        wrapper.classList.remove("opacity-40", "scale-95");
        wrapper.classList.add("scale-105", "opacity-90");
      };

      const enterExternalDragVisuals = () => {
        wrapper.style.transform = "";
        wrapper.style.zIndex = "";
        wrapper.style.transition = "";
        wrapper.style.cursor = "grabbing";
        p.style.cursor = "grabbing";
        wrapper.classList.remove("scale-105", "opacity-90");
        wrapper.classList.add("opacity-40", "scale-95");
      };

      const clearAllDragVisuals = () => {
        wrapper.style.transform = "";
        wrapper.style.zIndex = "";
        wrapper.style.transition = "";
        wrapper.style.cursor = "";
        p.style.cursor = "";
        wrapper.classList.remove("scale-105", "opacity-90", "opacity-40", "scale-95");
      };

      const onWindowPointerMove = (e: PointerEvent) => {
        if (!isPointerDown) return;

        if (!isDragging) {
          const dist = Math.hypot(e.clientX - pointerStartX, e.clientY - pointerStartY);
          if (dist >= DRAG_THRESHOLD) {
            isDragging = true;
            didDrag = true;
            baseOffsetTop = wrapper.offsetTop;
            try {
              wrapper.setPointerCapture(e.pointerId);
            } catch {}

            if (isInsideDock(e.clientX, e.clientY)) {
              hasLeftDock = false;
              enterDockReorderVisuals();
            } else {
              hasLeftDock = true;
              enterExternalDragVisuals();
              onTabDragStart?.(tab);
            }
          }
        }

        if (isDragging) {
          const insideDock = isInsideDock(e.clientX, e.clientY);

          if (insideDock) {
            if (hasLeftDock) {
              hasLeftDock = false;
              onTabDragCancel?.();
              enterDockReorderVisuals();
            }

            const tabsContainer = aside.querySelector("#dock-tabs-list") as HTMLElement | null;
            if (tabsContainer) {
              const others = Array.from(
                tabsContainer.querySelectorAll<HTMLElement>(".dock-tab-wrapper")
              ).filter((el) => el !== wrapper);

              const targetAfter = others.find((sibling) => {
                const rect = sibling.getBoundingClientRect();
                return e.clientY < rect.top + rect.height / 2;
              });

              if (targetAfter) {
                if (wrapper.nextElementSibling !== targetAfter) {
                  tabsContainer.insertBefore(wrapper, targetAfter);
                }
              } else if (tabsContainer.lastElementChild !== wrapper) {
                tabsContainer.appendChild(wrapper);
              }
            }

            const desiredTop = baseOffsetTop + (e.clientY - pointerStartY);
            const translateY = desiredTop - wrapper.offsetTop;
            wrapper.style.transform = `translateY(${translateY}px)`;
          } else {
            if (!hasLeftDock) {
              hasLeftDock = true;
              syncTabsOrderFromDom();
              enterExternalDragVisuals();
              onTabDragStart?.(tab);
            }
            onTabDragMove?.(tab, e.clientX, e.clientY);
          }
        }
      };

      const cleanupWindowListeners = (pointerId?: number) => {
        if (pointerId !== undefined) {
          try {
            if (wrapper.hasPointerCapture(pointerId)) {
              wrapper.releasePointerCapture(pointerId);
            }
          } catch {}
        }
        window.removeEventListener("pointermove", onWindowPointerMove);
        window.removeEventListener("pointerup", onWindowPointerUp);
        window.removeEventListener("pointercancel", onWindowPointerCancel);
      };

      const onWindowPointerUp = (e: PointerEvent) => {
        cleanupWindowListeners(e.pointerId);
        if (!isPointerDown) return;
        isPointerDown = false;

        if (isDragging) {
          isDragging = false;
          clearAllDragVisuals();
          syncTabsOrderFromDom();

          if (hasLeftDock) {
            hasLeftDock = false;
            onTabDragEnd?.(tab, e.clientX, e.clientY, e.screenX, e.screenY);
          }

          setTimeout(() => {
            didDrag = false;
          }, 0);
        }
      };

      const onWindowPointerCancel = (e: PointerEvent) => {
        cleanupWindowListeners(e.pointerId);
        if (!isPointerDown) return;
        isPointerDown = false;

        if (isDragging) {
          isDragging = false;
          clearAllDragVisuals();
          syncTabsOrderFromDom();
          if (hasLeftDock) {
            hasLeftDock = false;
            onTabDragCancel?.();
          }
          setTimeout(() => {
            didDrag = false;
          }, 0);
        }
      };

      wrapper.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        if ((e.target as HTMLElement).closest(".tab-close-btn")) return;

        isPointerDown = true;
        isDragging = false;
        hasLeftDock = false;
        didDrag = false;
        pointerStartX = e.clientX;
        pointerStartY = e.clientY;

        window.addEventListener("pointermove", onWindowPointerMove);
        window.addEventListener("pointerup", onWindowPointerUp);
        window.addEventListener("pointercancel", onWindowPointerCancel);
      });

      wrapper.addEventListener("contextmenu", (e) => {
        e.preventDefault();
      });

      // Tab activation on click for both wrapper and pill
      const handleTabClick = (e: MouseEvent) => {
        if ((e.target as HTMLElement).closest(".tab-close-btn")) return;
        if (didDrag) {
          didDrag = false;
          e.stopPropagation();
          return;
        }
        e.stopPropagation();
        onActivateTab?.(tab);
      };

      wrapper.addEventListener("click", handleTabClick);
    };

    if (!isExpanded) {
      // COMPACT ICON RAIL (64px)
      wrapper.className = "dock-tab-wrapper relative w-11 h-11 shrink-0 group select-none touch-none cursor-grab active:cursor-grabbing";
      const pill = document.createElement("div");
      pill.id = `dock-tab-${tab.id}`;
      pill.className = `dock-tab-pill relative w-11 h-11 rounded-xl flex items-center justify-center cursor-pointer select-none touch-none transition-all duration-150 overflow-hidden ${
        isActive
          ? "bg-[#f85e2a]/15 border-2 border-[#f85e2a] text-[#e5e2e1] shadow-[0_0_12px_rgba(248,94,42,0.25)]"
          : "bg-[#1a1a1c] border border-[#2b2b2e] text-[#e2bfb4] hover:border-[#3d3d42] hover:bg-[#202022]"
      }`;

      pill.innerHTML = `
        <div class="dock-tab-icon-container flex items-center justify-center shrink-0 w-10 h-10">
          ${iconsHtml}
        </div>
        <button
          type="button"
          class="tab-close-btn absolute top-1 right-1 w-4 h-4 rounded-full bg-[#242428] border border-[#45454a] text-[#aa8a80] hover:text-[#ffb4ab] hover:bg-[#93000a] flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-150 shadow-sm cursor-pointer z-30"
          title="Close tab"
          draggable="false"
        >
          <svg width="7" height="7" viewBox="0 0 10 10" fill="none">
            <path d="M1.5 1.5L8.5 8.5M8.5 1.5L1.5 8.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
          </svg>
        </button>
      `;

      const closeBtn = pill.querySelector(".tab-close-btn") as HTMLElement | null;
      if (closeBtn) {
        closeBtn.draggable = false;
        closeBtn.addEventListener("mousedown", (e) => e.stopPropagation());
        closeBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          onCloseTab?.(tab.id);
        });
      }

      wrapper.addEventListener("auxclick", (e) => {
        if (e.button === 1) {
          e.preventDefault();
          onCloseTab?.(tab.id);
        }
      });

      attachPointerAndDrag(pill);
      wrapper.appendChild(pill);
      return wrapper;
    } else {
      // EXPANDED ARC / ZEN SIDEBAR (220px)
      wrapper.className = "dock-tab-wrapper relative w-full h-10 shrink-0 group select-none touch-none cursor-grab active:cursor-grabbing";
      const pill = document.createElement("div");
      pill.id = `dock-tab-${tab.id}`;
      pill.className = `dock-tab-pill relative w-full h-10 px-2 rounded-xl flex items-center cursor-pointer select-none touch-none transition-all duration-150 overflow-hidden ${
        isActive
          ? "bg-[#f85e2a]/15 border-2 border-[#f85e2a] text-[#e5e2e1] shadow-[0_4px_16px_rgba(248,94,42,0.25)]"
          : "bg-[#161618] border border-[#262629] text-[#c5c2c1] hover:border-[#38383c] hover:bg-[#202022]"
      }`;

      pill.innerHTML = `
        <!-- Left Icon Container -->
        <div class="dock-tab-icon-container flex items-center justify-center shrink-0 ${isSplit ? "w-9" : "w-6"} h-6 mr-1.5">
          ${iconsHtml}
        </div>

        <!-- Vertical Divider -->
        <div class="w-px h-3.5 bg-[#3d3d40] mr-2 shrink-0"></div>

        <!-- Truncated Tab Title -->
        <span class="tab-title-text truncate text-xs font-medium text-[#e5e2e1] flex-1 text-left tracking-tight select-none">
          ${escapeHtml(tab.title)}
        </span>

        <!-- Dedicated Close Button -->
        <button
          type="button"
          class="tab-close-btn w-5 h-5 rounded-md flex items-center justify-center text-[#aa8a80] hover:text-[#ffb4ab] hover:bg-[#93000a]/40 ml-1 shrink-0 opacity-0 group-hover:opacity-100 transition-all cursor-pointer"
          title="Close tab"
          draggable="false"
        >
          <svg width="8" height="8" viewBox="0 0 10 10" fill="none">
            <path d="M1.5 1.5L8.5 8.5M8.5 1.5L1.5 8.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
          </svg>
        </button>
      `;

      const closeBtn = pill.querySelector(".tab-close-btn") as HTMLElement | null;
      if (closeBtn) {
        closeBtn.draggable = false;
        closeBtn.addEventListener("mousedown", (e) => e.stopPropagation());
        closeBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          onCloseTab?.(tab.id);
        });
      }

      wrapper.addEventListener("auxclick", (e) => {
        if (e.button === 1) {
          e.preventDefault();
          onCloseTab?.(tab.id);
        }
      });

      attachPointerAndDrag(pill);
      wrapper.appendChild(pill);
      return wrapper;
    }
  };

  const renderTabs = () => {
    const tabsContainer = aside.querySelector("#dock-tabs-list");
    if (!tabsContainer) return;
    tabsContainer.innerHTML = "";
    tabsMap.forEach((tab) => {
      const isActive = tab.id === currentActiveTabId;
      const el = createTabElement(tab, isActive);
      tabsContainer.appendChild(el);
    });
  };

  const setExpanded = (expanded: boolean) => {
    isExpanded = expanded;
    updateShell();
    renderTabs();
    setActiveTabId(currentActiveTabId);
    onToggleExpanded?.(isExpanded);
  };

  const toggleExpanded = () => {
    setExpanded(!isExpanded);
  };

  // Initial shell render
  updateShell();

  // Record failed favicon loads so re-renders never re-request broken URLs and flicker
  aside.addEventListener(
    "error",
    (e) => {
      const target = e.target;
      if (!(target instanceof HTMLImageElement) || !target.classList.contains("site-favicon-img")) {
        return;
      }
      const box = target.closest<HTMLElement>(".site-icon-box");
      const rawUrl = box?.getAttribute("data-favicon-url") || target.src;
      markFaviconFailed(rawUrl);
      target.style.display = "none";
      const fallback = box?.querySelector<HTMLElement>(".site-fallback-icon");
      if (fallback) fallback.style.display = "flex";
    },
    true
  );

  const addTab = (tab: MinimizedTab) => {
    tabsMap.set(tab.id, tab);
    const tabsContainer = aside.querySelector("#dock-tabs-list");
    if (!tabsContainer || tabsContainer.children.length !== tabsMap.size) {
      renderTabs();
      return;
    }

    if (!tab.isSplit && (liveTabFavicons.has(`${tab.id}_left`) || liveTabFavicons.has(`${tab.id}_right`))) {
      liveTabFavicons.delete(tab.id);
      liveTabFavicons.delete(`${tab.id}_left`);
      liveTabFavicons.delete(`${tab.id}_right`);
    }
    updateTabTitle(tab.id, tab.title, tab.leftTitle, tab.rightTitle);
    updateTabIcon(tab.id);

    const activeClasses = [
      "bg-[#f85e2a]/15",
      "border-2",
      "border-[#f85e2a]",
      "text-[#e5e2e1]",
      "shadow-[0_0_12px_rgba(248,94,42,0.25)]",
    ];
    const inactiveClasses = [
      "bg-[#1a1a1c]",
      "border",
      "border-[#2b2b2e]",
      "text-[#e2bfb4]",
      "hover:border-[#3d3d42]",
      "hover:bg-[#202022]",
    ];

    tabsContainer.querySelectorAll<HTMLElement>(".dock-tab-wrapper").forEach((wrapper) => {
      const tabId = wrapper.getAttribute("data-tab-id");
      const pill = wrapper.querySelector<HTMLElement>(".dock-tab-pill");
      if (!pill) return;
      const isActive = tabId === currentActiveTabId;
      if (isActive) {
        pill.classList.remove(...inactiveClasses);
        pill.classList.add(...activeClasses);
      } else {
        pill.classList.remove(...activeClasses);
        pill.classList.add(...inactiveClasses);
      }
    });
  };

  const removeTab = (tabId: string) => {
    tabsMap.delete(tabId);
    liveTabFavicons.delete(tabId);
    liveTabFavicons.delete(`${tabId}_left`);
    liveTabFavicons.delete(`${tabId}_right`);
    if (currentActiveTabId === tabId) {
      currentActiveTabId = null;
    }
    const tabsContainer = aside.querySelector("#dock-tabs-list");
    if (!tabsContainer || tabsContainer.children.length !== tabsMap.size) {
      renderTabs();
      return;
    }

    const activeClasses = [
      "bg-[#f85e2a]/15",
      "border-2",
      "border-[#f85e2a]",
      "text-[#e5e2e1]",
      "shadow-[0_0_12px_rgba(248,94,42,0.25)]",
    ];
    const inactiveClasses = [
      "bg-[#1a1a1c]",
      "border",
      "border-[#2b2b2e]",
      "text-[#e2bfb4]",
      "hover:border-[#3d3d42]",
      "hover:bg-[#202022]",
    ];

    tabsContainer.querySelectorAll<HTMLElement>(".dock-tab-wrapper").forEach((wrapper) => {
      const tabId = wrapper.getAttribute("data-tab-id");
      const pill = wrapper.querySelector<HTMLElement>(".dock-tab-pill");
      if (!pill) return;
      const isActive = tabId === currentActiveTabId;
      if (isActive) {
        pill.classList.remove(...inactiveClasses);
        pill.classList.add(...activeClasses);
      } else {
        pill.classList.remove(...activeClasses);
        pill.classList.add(...inactiveClasses);
      }
    });
  };

  const updateTabTitle = (tabId: string, title: string, leftTitle?: string, rightTitle?: string) => {
    const tab = tabsMap.get(tabId);
    if (!tab) return;
    tab.title = title;
    if (leftTitle) tab.leftTitle = leftTitle;
    if (rightTitle) tab.rightTitle = rightTitle;
    const wrapper = aside.querySelector(`[data-tab-id="${tabId}"]`);
    wrapper?.setAttribute("title", title);
    const titleEl = wrapper?.querySelector(".tab-title-text");
    if (titleEl) {
      titleEl.textContent = title;
    }
  };

  const updateTabIcon = (tabId: string) => {
    const tab = tabsMap.get(tabId);
    if (!tab) return;
    const wrapper = aside.querySelector(`[data-tab-id="${tabId}"]`);
    if (wrapper) {
      const iconContainer = wrapper.querySelector(".dock-tab-icon-container");
      if (iconContainer) {
        const isSplit = Boolean(tab.isSplit && tab.leftUrl && tab.rightUrl);
        if (isExpanded) {
          iconContainer.classList.toggle("w-9", isSplit);
          iconContainer.classList.toggle("w-6", !isSplit);
        }
        iconContainer.innerHTML = isSplit
          ? renderSplitIcons(tab, liveTabFavicons.get(`${tabId}_left`), liveTabFavicons.get(`${tabId}_right`))
          : renderSingleIcon(tab, liveTabFavicons.get(tabId));
      }
    }
  };

  const setTabIcon = (tabId: string, dataUrl: string, pane?: "left" | "right") => {
    const key = pane ? `${tabId}_${pane}` : tabId;
    liveTabFavicons.set(key, dataUrl);
    updateTabIcon(tabId);
  };

  const updateTabUrl = (tabId: string, url: string, pane?: "left" | "right") => {
    const tab = tabsMap.get(tabId);
    if (!tab) return;

    const oldUrl = pane === "left" ? tab.leftUrl : pane === "right" ? tab.rightUrl : tab.url;
    if (pane === "left") {
      tab.leftUrl = url;
    } else if (pane === "right") {
      tab.rightUrl = url;
    } else {
      tab.url = url;
    }

    if (oldUrl !== url) {
      liveTabFavicons.delete(pane ? `${tabId}_${pane}` : tabId);
      updateTabIcon(tabId);
    }
  };

  const setActiveTabId = (activeId: string | null) => {
    currentActiveTabId = activeId;

    const workspacesBtn = aside.querySelector("#dock-btn-workspaces");
    if (workspacesBtn) {
      if (!activeId) {
        workspacesBtn.classList.add("bg-[#222224]", "text-[#FFDBD0]");
        workspacesBtn.classList.remove("text-[#e2bfb4]", "bg-transparent");
      } else {
        workspacesBtn.classList.remove("bg-[#222224]", "text-[#FFDBD0]");
        workspacesBtn.classList.add("text-[#e2bfb4]", "bg-transparent");
      }
    }

    const settingsBtn = aside.querySelector("#dock-btn-settings");
    if (settingsBtn) {
      if (activeId === "settings") {
        settingsBtn.classList.add("bg-[#222224]", "text-[#f85e2a]", "shadow-sm");
        settingsBtn.classList.remove("text-[#e2bfb4]");
      } else {
        settingsBtn.classList.remove("bg-[#222224]", "text-[#f85e2a]", "shadow-sm");
        settingsBtn.classList.add("text-[#e2bfb4]");
      }
    }

    const tabsContainer = aside.querySelector("#dock-tabs-list");
    if (!tabsContainer || tabsContainer.children.length !== tabsMap.size) {
      renderTabs();
      return;
    }

    const activeClasses = [
      "bg-[#f85e2a]/15",
      "border-2",
      "border-[#f85e2a]",
      "text-[#e5e2e1]",
      "shadow-[0_0_12px_rgba(248,94,42,0.25)]",
    ];
    const inactiveClasses = [
      "bg-[#1a1a1c]",
      "border",
      "border-[#2b2b2e]",
      "text-[#e2bfb4]",
      "hover:border-[#3d3d42]",
      "hover:bg-[#202022]",
    ];

    tabsContainer.querySelectorAll<HTMLElement>(".dock-tab-wrapper").forEach((wrapper) => {
      const tabId = wrapper.getAttribute("data-tab-id");
      const pill = wrapper.querySelector<HTMLElement>(".dock-tab-pill");
      if (!pill) return;
      const isActive = tabId === currentActiveTabId;
      if (isActive) {
        pill.classList.remove(...inactiveClasses);
        pill.classList.add(...activeClasses);
      } else {
        pill.classList.remove(...activeClasses);
        pill.classList.add(...inactiveClasses);
      }
    });
  };

  return {
    element: aside,
    getWidth: () => (isExpanded ? 220 : 64),
    isExpanded: () => isExpanded,
    toggleExpanded,
    setExpanded,
    addTab,
    removeTab,
    updateTabTitle,
    updateTabUrl,
    updateTabIcon,
    setTabIcon,
    setActiveTabId,
    getActiveTabId: () => currentActiveTabId,
    getTabs: () => Array.from(tabsMap.values()),
    getTab: (id) => tabsMap.get(id),
    replaceTabs: (nextTabs: MinimizedTab[], activeId: string | null = null) => {
      tabsMap.clear();
      liveTabFavicons.clear();
      for (const t of nextTabs) {
        tabsMap.set(t.id, t);
      }
      currentActiveTabId = activeId;
      renderTabs();
    },
    setMediaActive: (active: boolean) => {
      isMediaActiveState = active;
      updateMediaButtonUI();
    },
    setMediaPlaying: (playing: boolean) => {
      isMediaPlayingState = playing;
      updateMediaButtonUI();
    },
    setBookmarkActive: (active: boolean) => {
      isBookmarkActiveState = active;
      updateBookmarkButtonUI();
    },
    setPerformanceActive: (active: boolean) => {
      isPerformanceActiveState = active;
      updatePerformanceButtonUI();
    },
    setPerformancePreset: (preset: "battery" | "balanced" | "performance") => {
      currentPerformancePreset = preset;
      updatePerformanceButtonUI();
    },
    refreshIcons: () => {
      // First, ensure all tab icon boxes have up-to-date data-favicon-url from tabsMap
      tabsMap.forEach((tab) => {
        const wrapper = aside.querySelector(`[data-tab-id="${tab.id}"]`);
        if (!wrapper) return;
        if (tab.isSplit) {
          const boxes = wrapper.querySelectorAll<HTMLElement>(".site-icon-box");
          const leftBox = boxes[0];
          const rightBox = boxes[1];
          if (
            (leftBox && leftBox.getAttribute("data-favicon-url") !== (tab.leftUrl || "")) ||
            (rightBox && rightBox.getAttribute("data-favicon-url") !== (tab.rightUrl || ""))
          ) {
            updateTabIcon(tab.id);
          }
        } else {
          const box = wrapper.querySelector<HTMLElement>(".site-icon-box");
          if (box && box.getAttribute("data-favicon-url") !== (tab.url || "")) {
            updateTabIcon(tab.id);
          }
        }
      });

      aside.querySelectorAll<HTMLElement>(".site-icon-box[data-favicon-url]").forEach((box) => {
        const url = box.getAttribute("data-favicon-url");
        if (!url) return;
        const tabIconKey = box.getAttribute("data-tab-icon-key");
        const cached = (tabIconKey && liveTabFavicons.get(tabIconKey)) || getCachedFaviconSync(url);
        if (!cached) return;
        let img = box.querySelector<HTMLImageElement>("img.site-favicon-img");
        const fallback = box.querySelector<HTMLElement>(".site-fallback-icon");
        if (!img) {
          img = document.createElement("img");
          const sizeClasses = box.getAttribute("data-icon-size") || "w-[18px] h-[18px] object-contain rounded-sm";
          img.className = `site-favicon-img pointer-events-none select-none ${sizeClasses}`;
          img.alt = "";
          img.draggable = false;
          img.onerror = () => {
            img!.style.display = "none";
            if (fallback) fallback.style.display = "flex";
          };
          box.insertBefore(img, box.firstChild);
        }
        if (img.getAttribute("src") !== cached || img.style.display === "none") {
          img.src = cached;
          img.style.display = "block";
          if (fallback) fallback.style.display = "none";
        }
      });
    },
  };
}
