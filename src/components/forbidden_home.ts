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

import type { AppConfig } from "../types";
import { escapeHtml } from "../utils/html";
import {
  attachSearchAutocomplete,
  type AutocompleteContext,
} from "./search_autocomplete";

export interface ForbiddenHomeElement extends HTMLDivElement {
  refreshEngines: (updatedConfig: AppConfig) => void;
  focusInput: () => void;
  clearInput: () => void;
  animateIn: () => void;
  animateOut: (onDone?: () => void) => void;
  setVisibleInstant: (visible: boolean) => void;
}

export function createForbiddenHome(
  config: AppConfig,
  onSearch: (query: string, engineId: string) => void,
  onSelectEngine: (engineId: string) => void,
  onExitForbidden: () => void,
  autocompleteContext?: AutocompleteContext
): ForbiddenHomeElement {
  const container = document.createElement("div") as ForbiddenHomeElement;
  container.id = "forbidden-home";
  container.className =
    "hidden relative z-10 w-full h-full flex flex-col items-center justify-center transition-opacity duration-300 ease-out opacity-0";

  let currentConfig = config;
  let activeEngine = config.active_search_engine;

  container.innerHTML = `
    <!-- Purple-ish Ambient Backdrop (Living Domain — opaque, no wallpaper) -->
    <div
      class="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#0c0516]"
      style="background-image: radial-gradient(ellipse 70% 55% at 50% 35%, rgba(168, 85, 247, 0.24) 0%, rgba(126, 34, 206, 0.12) 45%, rgba(12, 5, 22, 0.98) 100%);"
      aria-hidden="true"
    >
      <!-- Whisper-subtle drifting ambient motes -->
      <span class="fbd-home-mote" style="left:12%;bottom:-8px;width:3px;height:3px;--d:14s;--delay:-2s;--dx:18px"></span>
      <span class="fbd-home-mote" style="left:24%;bottom:-8px;width:2px;height:2px;--d:18s;--delay:-9s;--dx:-22px"></span>
      <span class="fbd-home-mote" style="left:36%;bottom:-8px;width:3.5px;height:3.5px;--d:16s;--delay:-5s;--dx:14px"></span>
      <span class="fbd-home-mote" style="left:49%;bottom:-8px;width:2px;height:2px;--d:21s;--delay:-13s;--dx:-16px"></span>
      <span class="fbd-home-mote" style="left:62%;bottom:-8px;width:3px;height:3px;--d:15s;--delay:-4s;--dx:24px"></span>
      <span class="fbd-home-mote" style="left:75%;bottom:-8px;width:2.5px;height:2.5px;--d:19s;--delay:-11s;--dx:-18px"></span>
      <span class="fbd-home-mote" style="left:87%;bottom:-8px;width:3px;height:3px;--d:17s;--delay:-7s;--dx:12px"></span>
      <span class="fbd-home-mote" style="left:18%;bottom:-8px;width:2px;height:2px;--d:22s;--delay:-16s;--dx:-12px"></span>
      <span class="fbd-home-mote" style="left:55%;bottom:-8px;width:2.5px;height:2.5px;--d:13s;--delay:-1s;--dx:16px"></span>
      <span class="fbd-home-mote" style="left:81%;bottom:-8px;width:2px;height:2px;--d:20s;--delay:-14s;--dx:-20px"></span>
    </div>

    <div class="relative z-10 w-full max-w-3xl flex flex-col items-center gap-7 mx-auto">
      <!-- Forbidden Hero Section -->
      <section class="w-full flex flex-row items-center justify-start gap-5 text-left select-none">
        <div class="fbd-home-emblem flex-shrink-0 w-14 h-14 rounded-2xl bg-[#a855f7]/15 border border-[#c084fc]/40 flex items-center justify-center relative">
          <span class="material-symbols-outlined text-[32px] text-[#d8b4fe]">visibility_off</span>
        </div>

        <!-- Vertical Divider -->
        <div class="w-px h-12 bg-[#c084fc]/25" aria-hidden="true"></div>

        <!-- Title & Subtitle -->
        <div class="flex flex-col items-start justify-center">
          <div class="flex items-center gap-2.5">
            <h1 class="text-3xl md:text-4xl font-bold tracking-tight text-[#f3e8ff]">
              <span class="text-[#c084fc]">Forbidden</span> Mode
            </h1>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider bg-[#a855f7]/20 text-[#d8b4fe] border border-[#a855f7]/40">
              禁 · Ephemeral
            </span>
          </div>
          <p class="text-sm text-[#d8b4fe]/75 mt-1 tracking-wide">
            No history. No cookies. No tracking. Just... nothing.
          </p>
        </div>
      </section>

      <!-- Forbidden Omni Command Input -->
      <section class="w-full flex flex-col items-center">
        <div class="w-full flex flex-col gap-3">
          <form id="forbidden-search-form" class="w-full">
            <div
              id="forbidden-search-box"
              class="relative w-full rounded-xl bg-[#1b1026]/90 p-1.5 shadow-[0_12px_36px_rgba(88,28,135,0.28)] border border-[#a855f7]/35 focus-within:border-[#c084fc] focus-within:ring-1 focus-within:ring-[#c084fc] transition-all cursor-text group"
            >
              <div class="flex items-center gap-2.5 px-3 py-1.5">
                <span class="flex items-center justify-center text-[#c084fc] text-base font-bold select-none pr-1 pointer-events-none">
                  &gt;
                </span>
                <input
                  id="forbiddenOmniInput"
                  class="flex-1 bg-transparent text-sm text-[#f3e8ff] placeholder-[#a78bfa]/65 outline-none border-none focus:ring-0 selection:bg-[#a855f7] selection:text-white"
                  placeholder="Search or enter URL without a trace..."
                  type="text"
                  autocomplete="off"
                  spellcheck="false"
                />
                <button
                  id="forbiddenOmniClear"
                  type="button"
                  title="Clear input"
                  aria-label="Clear input"
                  class="w-5 h-5 rounded flex items-center justify-center text-[#a78bfa]/70 hover:text-[#f3e8ff] hover:bg-[#3b1d5e] transition-colors cursor-pointer shrink-0 hidden mr-1"
                >
                  <span class="material-symbols-outlined text-[14px]">close</span>
                </button>
              </div>
            </div>
          </form>

          <!-- Search Engine Chips -->
          <div id="forbidden-engine-chips" class="flex items-center justify-center gap-2 flex-wrap pt-1 select-none">
          </div>
        </div>
      </section>

      <!-- Disclaimer -->
      <p class="text-xs text-[#d8b4fe]/75 text-center max-w-xl leading-relaxed select-none">
        Forbidden Mode doesn't track things locally, but your ISPs and Google History Still. So? Careful
      </p>

      <!-- Exit Forbidden Mode Button -->
      <div class="pt-1 select-none">
        <button
          id="btn-exit-forbidden-home"
          type="button"
          class="group px-4 py-2 rounded-xl bg-[#241238] hover:bg-[#2c1528] border border-[#a855f7]/35 hover:border-[#f85e2a]/55 hover:shadow-[0_0_22px_rgba(248,94,42,0.22)] text-xs font-medium text-[#e9d5ff] hover:text-[#ffe4d4] flex items-center gap-2 transition-all duration-200 cursor-pointer active:scale-95"
        >
          <span class="material-symbols-outlined text-[16px] text-[#c084fc] group-hover:text-[#ff9a62] transition-colors">logout</span>
          <span>Exit Forbidden Mode &amp; Wipe Session</span>
        </button>
      </div>
    </div>
  `;

  const chipsContainer = container.querySelector("#forbidden-engine-chips") as HTMLElement;

  const renderSearchEngineChips = () => {
    chipsContainer.innerHTML = currentConfig.search_engines
      .map((engine) => {
        const isActive = engine.id === activeEngine;
        const pillBase = isActive
          ? "bg-[#a855f7] text-[#140524] shadow-sm font-semibold"
          : "bg-[#1b1026] text-[#d8b4fe]/80 hover:text-[#f3e8ff] hover:bg-[#281738] border border-[#a855f7]/25 font-medium";

        return `
          <button
            type="button"
            data-engine-id="${escapeHtml(engine.id)}"
            class="forbidden-engine-chip px-3 py-1 rounded-full text-xs flex items-center transition-all cursor-pointer ${pillBase}"
          >
            <span>${escapeHtml(engine.name)}</span>
          </button>
        `;
      })
      .join("");

    chipsContainer.querySelectorAll(".forbidden-engine-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        const id = chip.getAttribute("data-engine-id");
        if (id && id !== activeEngine) {
          activeEngine = id;
          renderSearchEngineChips();
          onSelectEngine(id);
        }
      });
    });
  };

  renderSearchEngineChips();

  const form = container.querySelector("#forbidden-search-form") as HTMLFormElement;
  const searchBox = container.querySelector("#forbidden-search-box") as HTMLElement;
  const input = container.querySelector("#forbiddenOmniInput") as HTMLInputElement;
  const clearBtn = container.querySelector("#forbiddenOmniClear") as HTMLButtonElement;
  const exitBtn = container.querySelector("#btn-exit-forbidden-home") as HTMLButtonElement;

  const updateClearButton = () => {
    if (input.value.length > 0) {
      clearBtn.classList.remove("hidden");
    } else {
      clearBtn.classList.add("hidden");
    }
  };

  input.addEventListener("input", updateClearButton);

  clearBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    input.value = "";
    updateClearButton();
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.focus();
  });

  searchBox.addEventListener("click", () => {
    input.focus();
  });

  exitBtn.addEventListener("click", () => {
    onExitForbidden();
  });

  const autocomplete = attachSearchAutocomplete({
    input,
    anchor: searchBox,
    context: autocompleteContext,
    onSelect: (value) => {
      if (value.trim()) {
        onSearch(value.trim(), activeEngine);
      }
    },
    onSyncClear: updateClearButton,
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (!q) return;
    autocomplete.close();
    input.blur();
    onSearch(q, activeEngine);
  });

  container.refreshEngines = (updatedConfig: AppConfig) => {
    currentConfig = updatedConfig;
    activeEngine = updatedConfig.active_search_engine;
    renderSearchEngineChips();
  };

  container.focusInput = () => {
    setTimeout(() => input.focus(), 50);
  };

  container.clearInput = () => {
    input.value = "";
    updateClearButton();
  };

  let outTimer: number | null = null;

  container.animateIn = () => {
    if (outTimer !== null) {
      window.clearTimeout(outTimer);
      outTimer = null;
    }
    container.classList.remove("opacity-100");
    container.classList.add("opacity-0");
    container.classList.remove("hidden");
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        container.classList.remove("opacity-0");
        container.classList.add("opacity-100");
      });
    });
  };

  container.animateOut = (onDone?: () => void) => {
    if (outTimer !== null) {
      window.clearTimeout(outTimer);
      outTimer = null;
    }
    container.classList.remove("opacity-100");
    container.classList.add("opacity-0");
    outTimer = window.setTimeout(() => {
      outTimer = null;
      container.classList.add("hidden");
      onDone?.();
    }, 260);
  };

  // Show/hide without the fade (used while the anime transition covers the screen)
  container.setVisibleInstant = (visible: boolean) => {
    if (outTimer !== null) {
      window.clearTimeout(outTimer);
      outTimer = null;
    }
    container.classList.remove("transition-opacity");
    if (visible) {
      container.classList.remove("hidden", "opacity-0");
      container.classList.add("opacity-100");
    } else {
      container.classList.remove("opacity-100");
      container.classList.add("opacity-0", "hidden");
    }
    void container.offsetWidth;
    container.classList.add("transition-opacity");
  };

  return container;
}
