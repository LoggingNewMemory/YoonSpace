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
import type { AppConfig, ForbiddenAnimationStyle } from "../types";
import { playForbiddenTransition } from "./forbidden_transition";
import { playNekoparaTransition } from "./nekopara_transition";

export interface ForbiddenAnimationsPageController {
  element: HTMLElement;
  show: () => void;
  hide: (onDone?: () => void, immediate?: boolean) => void;
  isOpen: () => boolean;
  setLeftOffset: (offset: number) => void;
  destroy: () => void;
}

interface AnimationOption {
  id: ForbiddenAnimationStyle;
  name: string;
  tag: string;
  description: string;
  accentHex: string;
  previewHtml: string;
}

const ANIMATION_OPTIONS: AnimationOption[] = [
  {
    id: "default",
    name: "Default",
    tag: "Judgement Cut",
    description:
      "Sakuga katana slash barrage, tapered Black Flash lightning, and reality cleave.",
    accentHex: "#a855f7",
    previewHtml: `
      <div class="relative w-full h-32 rounded-xl overflow-hidden bg-[#0a0414] border border-[#a855f7]/30 flex items-center justify-center">
        <div class="absolute inset-0" style="background: radial-gradient(circle at 50% 50%, rgba(168,85,247,0.34) 0%, rgba(59,7,100,0.18) 52%, rgba(8,3,15,0.95) 100%);"></div>
        <div class="w-20 h-20 rounded-full border border-[#c084fc]/60 flex items-center justify-center shadow-[0_0_24px_rgba(168,85,247,0.5)]">
          <span class="text-3xl font-black text-[#faf5ff] select-none" style="text-shadow: 0 0 14px rgba(192,132,252,0.9);">禁</span>
        </div>
        <div class="absolute w-[140%] h-[2px] bg-gradient-to-r from-transparent via-[#ffffff] to-transparent shadow-[0_0_12px_#c084fc] -rotate-12"></div>
      </div>
    `,
  },
  {
    id: "nekopara",
    name: "Nekopara",
    tag: "Patisserie",
    description:
      "Cats are cute, the developer love cats very much. So maybe you do",
    accentHex: "#f472b6",
    previewHtml: `
      <div class="relative w-full h-32 rounded-xl overflow-hidden bg-[#241136] border border-[#f472b6]/35 flex items-center justify-center">
        <div class="absolute inset-0 opacity-20" style="background: repeating-linear-gradient(-35deg, transparent 0 14px, rgba(255,214,232,0.25) 14px 28px);"></div>
        <div class="relative w-20 h-20 rounded-full bg-[#26123a] border-2 border-[#ffd6e8] flex flex-col items-center justify-center shadow-[0_0_24px_rgba(244,114,182,0.45)]">
          <span class="text-sm font-bold text-[#ffd6e8] tracking-widest leading-none">^ ω ^</span>
          <span class="mt-1 text-[10px] font-mono text-[#f472b6]">♡ NYA~</span>
        </div>
      </div>
    `,
  },
];

export function createForbiddenAnimationsPage(
  config: AppConfig,
  onConfigUpdated: (updated: AppConfig) => void,
  onBackToSettings: () => void
): ForbiddenAnimationsPageController {
  const container = document.createElement("div");
  container.id = "yoonspace-forbidden-animations-page";
  container.className =
    "hidden fixed top-[80px] right-0 bottom-0 z-30 bg-[#0d0d0f] text-[#e5e2e1] overflow-y-auto custom-scrollbar select-none transition-[left,opacity] duration-200 ease-out opacity-0";
  container.style.left = "64px";

  let isVisible = false;
  let hideTimer: number | null = null;
  let isPreviewing = false;

  const getSelectedStyle = (): ForbiddenAnimationStyle => {
    if (config.forbidden_animation === "nekopara" || config.nekopara_forbidden_animation) {
      return "nekopara";
    }
    return "default";
  };

  container.innerHTML = `
    <div class="max-w-4xl mx-auto px-6 py-8 pb-20 space-y-6">
      <!-- Header -->
      <div class="flex items-center justify-between gap-4 border-b border-[#242428] pb-5">
        <div class="flex items-center gap-3">
          <button
            type="button"
            id="btn-forbidden-anim-back"
            title="Back to Settings"
            class="w-9 h-9 rounded-xl bg-[#1a1a1e] hover:bg-[#26262c] border border-[#2c2c34] flex items-center justify-center text-[#c4c2c0] hover:text-white transition-all cursor-pointer shrink-0"
          >
            <span class="material-symbols-outlined text-[20px]">arrow_back</span>
          </button>
          <div>
            <h1 class="text-xl font-bold text-white tracking-tight flex items-center gap-2">
              <span class="material-symbols-outlined text-[#c084fc] text-[22px]">auto_awesome</span>
              <span>Forbidden Mode Animations</span>
            </h1>
            <p class="text-xs text-[#9c9a98] mt-0.5">
              Choose the entry &amp; exit animation style when entering or leaving Forbidden Mode.
            </p>
          </div>
        </div>
      </div>

      <!-- Animation Cards -->
      <div id="forbidden-anim-grid" class="grid grid-cols-1 md:grid-cols-2 gap-4"></div>
    </div>
  `;

  const backBtn = container.querySelector("#btn-forbidden-anim-back") as HTMLButtonElement | null;
  const gridEl = container.querySelector("#forbidden-anim-grid") as HTMLElement | null;

  const selectStyle = async (style: ForbiddenAnimationStyle) => {
    config.forbidden_animation = style;
    config.nekopara_forbidden_animation = style === "nekopara";
    renderCards();
    await ipc.updateAppConfig(config);
    onConfigUpdated(config);
  };

  const previewStyle = async (style: ForbiddenAnimationStyle) => {
    if (isPreviewing) return;
    isPreviewing = true;
    try {
      const fn = style === "nekopara" ? playNekoparaTransition : playForbiddenTransition;
      await fn(true, () => {});
    } finally {
      isPreviewing = false;
    }
  };

  const renderCards = () => {
    if (!gridEl) return;
    const selected = getSelectedStyle();
    gridEl.innerHTML = ANIMATION_OPTIONS.map((opt) => {
      const isSelected = opt.id === selected;
      const borderClass = isSelected
        ? opt.id === "nekopara"
          ? "border-[#f472b6] shadow-[0_0_24px_rgba(244,114,182,0.18)]"
          : "border-[#a855f7] shadow-[0_0_24px_rgba(168,85,247,0.18)]"
        : "border-[#28282e] hover:border-[#3c3c46]";

      const selectBtnClass = isSelected
        ? opt.id === "nekopara"
          ? "bg-[#f472b6] text-[#280718] font-bold"
          : "bg-[#a855f7] text-[#140524] font-bold"
        : "bg-[#222228] hover:bg-[#2c2c34] text-[#e5e2e1] font-semibold border border-[#34343f]";

      return `
        <div
          data-anim-card="${opt.id}"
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
              data-select-anim="${opt.id}"
              class="flex-1 py-2 px-3 rounded-xl text-xs transition-all cursor-pointer flex items-center justify-center gap-1.5 ${selectBtnClass}"
            >
              <span class="material-symbols-outlined text-[16px]">${isSelected ? "check_circle" : "radio_button_unchecked"}</span>
              <span>${isSelected ? "Selected" : "Select"}</span>
            </button>
            <button
              type="button"
              data-preview-anim="${opt.id}"
              title="Preview ${opt.name} animation"
              class="py-2 px-3 rounded-xl bg-[#202026] hover:bg-[#2a2a32] border border-[#32323c] text-xs font-medium text-[#d4d2d0] hover:text-white transition-all cursor-pointer flex items-center gap-1 shrink-0"
            >
              <span class="material-symbols-outlined text-[16px]">play_arrow</span>
              <span>Preview</span>
            </button>
          </div>
        </div>
      `;
    }).join("");

    gridEl.querySelectorAll("[data-select-anim]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const id = btn.getAttribute("data-select-anim") as ForbiddenAnimationStyle | null;
        if (id) void selectStyle(id);
      });
    });

    gridEl.querySelectorAll("[data-preview-anim]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const id = btn.getAttribute("data-preview-anim") as ForbiddenAnimationStyle | null;
        if (id) void previewStyle(id);
      });
    });

    gridEl.querySelectorAll("[data-anim-card]").forEach((card) => {
      card.addEventListener("click", () => {
        const id = card.getAttribute("data-anim-card") as ForbiddenAnimationStyle | null;
        if (id) void selectStyle(id);
      });
    });
  };

  backBtn?.addEventListener("click", () => {
    onBackToSettings();
  });

  function show() {
    if (hideTimer !== null) {
      window.clearTimeout(hideTimer);
      hideTimer = null;
    }
    isVisible = true;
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
      onDone?.();
      return;
    }
    container.classList.remove("opacity-100");
    container.classList.add("opacity-0");
    hideTimer = window.setTimeout(() => {
      hideTimer = null;
      if (!isVisible) {
        container.classList.add("hidden");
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
      container.remove();
    },
  };
}
