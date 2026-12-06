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

import { ipc } from "../services/ipc";
import type { AppConfig, YoonSpaceTheme } from "../types";
import {
  YOONSPACE_THEMES,
  applyYoonSpaceTheme,
  resolveYoonSpaceTheme,
} from "./themes_registry";

export interface ThemesPageController {
  element: HTMLElement;
  show: () => void;
  hide: (onDone?: () => void, immediate?: boolean) => void;
  isOpen: () => boolean;
  setLeftOffset: (offset: number) => void;
  destroy: () => void;
}

export function createThemesPage(
  config: AppConfig,
  onConfigUpdated: (updated: AppConfig) => void,
  onBackToSettings: () => void
): ThemesPageController {
  const container = document.createElement("div");
  container.id = "yoonspace-themes-page";
  container.className =
    "hidden fixed top-[80px] right-0 bottom-0 z-30 bg-[#0d0d0f] text-[#e5e2e1] overflow-y-auto custom-scrollbar select-none transition-[left,opacity] duration-200 ease-out opacity-0";
  container.style.left = "64px";

  let isVisible = false;
  let hideTimer: number | null = null;
  let searchQuery = "";

  const getSelectedTheme = (): YoonSpaceTheme => resolveYoonSpaceTheme(config.theme);

  container.innerHTML = `
    <div class="max-w-4xl mx-auto px-6 py-8 pb-20 space-y-6">
      <!-- Header -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#242428] pb-5">
        <div class="flex items-center gap-3">
          <button
            type="button"
            id="btn-themes-back"
            title="Back to Settings"
            class="w-9 h-9 rounded-xl bg-[#1a1a1e] hover:bg-[#26262c] border border-[#2c2c34] flex items-center justify-center text-[#c4c2c0] hover:text-white transition-all cursor-pointer shrink-0"
          >
            <span class="material-symbols-outlined text-[20px]">arrow_back</span>
          </button>
          <div>
            <h1 class="text-xl font-bold text-white tracking-tight flex items-center gap-2">
              <span class="material-symbols-outlined text-[#f85e2a] text-[22px]">palette</span>
              <span>YoonSpace Themes</span>
            </h1>
            <p class="text-xs text-[#9c9a98] mt-0.5">
              Customize the colors and atmosphere of YoonSpace's toolbar, sidebar, and home screen.
            </p>
          </div>
        </div>

        <!-- Search Filter -->
        <div class="relative w-full sm:w-60 shrink-0">
          <span class="material-symbols-outlined text-[16px] text-[#78757a] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">search</span>
          <input
            type="text"
            id="yoonspace-theme-search"
            placeholder="Filter themes..."
            autocomplete="off"
            spellcheck="false"
            class="w-full pl-9 pr-3 py-2 rounded-xl bg-[#151519] border border-[#2a2a32] focus:border-[#f85e2a] focus:ring-1 focus:ring-[#f85e2a] text-xs text-[#e5e2e1] placeholder-[#78757a] outline-none transition-colors"
          />
        </div>
      </div>

      <!-- Theme Cards -->
      <div id="yoonspace-theme-grid" class="grid grid-cols-1 md:grid-cols-2 gap-4"></div>
    </div>
  `;

  const backBtn = container.querySelector("#btn-themes-back") as HTMLButtonElement | null;
  const searchInput = container.querySelector("#yoonspace-theme-search") as HTMLInputElement | null;
  const gridEl = container.querySelector("#yoonspace-theme-grid") as HTMLElement | null;

  const selectTheme = async (themeId: YoonSpaceTheme) => {
    const resolved = applyYoonSpaceTheme(themeId);
    config.theme = resolved;
    renderCards();
    await ipc.updateAppConfig(config);
    onConfigUpdated(config);
  };

  const renderCards = () => {
    if (!gridEl) return;
    const selected = getSelectedTheme();
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? YOONSPACE_THEMES.filter(
          (opt) =>
            opt.name.toLowerCase().includes(q) ||
            opt.tag.toLowerCase().includes(q) ||
            opt.description.toLowerCase().includes(q)
        )
      : YOONSPACE_THEMES;

    if (filtered.length === 0) {
      gridEl.innerHTML = `
        <div class="col-span-full py-12 text-center text-xs text-[#8e8a88]">
          No themes match your filter.
        </div>
      `;
      return;
    }

    gridEl.innerHTML = filtered
      .map((opt) => {
        const isSelected = opt.id === selected;
        const borderClass = isSelected ? "" : "border-[#28282e] hover:border-[#3c3c46]";
        const cardStyle = isSelected
          ? `content-visibility: auto; contain-intrinsic-size: 260px; border-color: ${opt.accentHex}; box-shadow: 0 0 24px ${opt.accentHex}30;`
          : "content-visibility: auto; contain-intrinsic-size: 260px;";

        const btnClass = isSelected
          ? "text-[#09090d] font-bold"
          : "bg-[#222228] hover:bg-[#2c2c34] text-[#e5e2e1] font-semibold border border-[#34343f]";
        const btnStyle = isSelected ? `background-color: ${opt.accentHex};` : "";

        return `
          <div
            data-theme-card="${opt.id}"
            style="${cardStyle}"
            class="bg-[#18181b] border ${borderClass} rounded-2xl p-4 flex flex-col gap-3.5 transition-all cursor-pointer"
          >
            ${opt.previewHtml}
            <div class="flex items-start justify-between gap-2">
              <div>
                <div class="flex items-center gap-2">
                  <span class="text-sm font-bold text-[#e5e2e1]">${opt.name}</span>
                  <span class="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-[#222228] text-[#c4c2c0] border border-[#32323c]">
                    ${opt.tag}
                  </span>
                </div>
                <p class="text-xs text-[#9c9a98] mt-1 leading-relaxed">${opt.description}</p>
              </div>
            </div>

            <div class="flex items-center gap-2 pt-1 mt-auto">
              <button
                type="button"
                data-select-theme="${opt.id}"
                style="${btnStyle}"
                class="flex-1 py-2 px-3 rounded-xl text-xs transition-all cursor-pointer flex items-center justify-center gap-1.5 ${btnClass}"
              >
                <span class="material-symbols-outlined text-[16px]">${isSelected ? "check_circle" : "radio_button_unchecked"}</span>
                <span>${isSelected ? "Selected" : "Apply Theme"}</span>
              </button>
            </div>
          </div>
        `;
      })
      .join("");

    gridEl.querySelectorAll("[data-select-theme]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const id = btn.getAttribute("data-select-theme") as YoonSpaceTheme | null;
        if (id) void selectTheme(id);
      });
    });

    gridEl.querySelectorAll("[data-theme-card]").forEach((card) => {
      card.addEventListener("click", () => {
        const id = card.getAttribute("data-theme-card") as YoonSpaceTheme | null;
        if (id) void selectTheme(id);
      });
    });
  };

  backBtn?.addEventListener("click", () => {
    onBackToSettings();
  });

  searchInput?.addEventListener("input", () => {
    searchQuery = searchInput.value;
    renderCards();
  });

  function show() {
    if (hideTimer !== null) {
      window.clearTimeout(hideTimer);
      hideTimer = null;
    }
    isVisible = true;
    searchQuery = "";
    if (searchInput) searchInput.value = "";
    renderCards();
    container.classList.remove("hidden", "pointer-events-none", "opacity-100");
    container.classList.add("opacity-0");
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (!isVisible) return;
        container.classList.remove("opacity-0");
        container.classList.add("opacity-100");
      });
    });
  }

  function hide(onDone?: () => void, immediate = false) {
    if (hideTimer !== null) {
      window.clearTimeout(hideTimer);
      hideTimer = null;
    }
    isVisible = false;
    if (immediate) {
      container.classList.remove("opacity-100");
      container.classList.add("opacity-0", "hidden");
      if (gridEl) gridEl.innerHTML = "";
      onDone?.();
      return;
    }
    container.classList.remove("opacity-100");
    container.classList.add("opacity-0");
    hideTimer = window.setTimeout(() => {
      hideTimer = null;
      if (!isVisible) {
        container.classList.add("hidden");
        if (gridEl) gridEl.innerHTML = "";
        onDone?.();
      }
    }, 200);
  }

  return {
    element: container,
    show,
    hide,
    isOpen: () => isVisible,
    setLeftOffset: (offset: number) => {
      container.style.left = `${offset}px`;
    },
    destroy: () => {
      if (hideTimer !== null) window.clearTimeout(hideTimer);
      if (gridEl) gridEl.innerHTML = "";
      container.remove();
    },
  };
}
