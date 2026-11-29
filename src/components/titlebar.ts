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
import { initShieldUI, type ShieldController } from "./shield";
import { initDownloadsUI, type DownloadController } from "./downloads";
import {
  attachSearchAutocomplete,
  type AutocompleteContext,
} from "./search_autocomplete";

export interface TitlebarElement extends HTMLElement {
  shieldController?: ShieldController;
  downloadController?: DownloadController;
  setLoading?: (loading: boolean) => void;
  focusOmnibar?: () => void;
  setOmnibarValue?: (val: string) => void;
  setZoom?: (zoom: number) => void;
  getZoom?: () => number;
  setZoomVisible?: (visible: boolean) => void;
}

export interface TitlebarZoomCallbacks {
  onZoomChange?: (zoom: number) => void;
  onZoomIn?: () => void;
  onZoomOut?: () => void;
  onZoomReset?: () => void;
}

export function createTitlebar(
  onNavigate: (url: string) => void,
  _onHomeClick?: () => void,
  onBack?: () => void,
  onForward?: () => void,
  onReload?: () => void,
  onShieldToggle?: (isOpen: boolean) => void,
  onDownloadToggle?: (isOpen: boolean) => void,
  onOpenSettings?: () => void,
  autocompleteContext?: AutocompleteContext,
  zoomCallbacks?: TitlebarZoomCallbacks
) {
  const container = document.createElement("header");
  container.className =
    "fixed top-0 left-0 right-0 z-50 flex flex-col bg-[#0e0e0e]/95 backdrop-blur-xl border-b border-[#202020] shadow-[0_1px_8px_rgba(0,0,0,0.4)]";

  container.innerHTML = `
    <!-- Window Drag Title Row -->
    <div id="titlebar-drag-strip" data-tauri-drag-region class="h-8 pl-3 pr-1.5 flex items-center justify-between select-none cursor-default drag-region">
      <div class="flex items-center gap-2 pointer-events-none">
        <span class="flex items-center gap-2 text-xs text-[#e2bfb4]">
          <img src="/logo.png" alt="YoonSpace" class="w-4 h-4 object-contain bg-transparent" />
          <span class="font-semibold text-[#e5e2e1] tracking-wide">YoonSpace</span>
        </span>
        <div class="h-3 w-px bg-[#353535] mx-1"></div>
        <span id="telemetry-badge" class="pointer-events-auto inline-flex items-center px-2 py-0.5 rounded bg-[#202020] text-[11px] font-medium text-[#ffb59e] border border-[#353535]/50 hover:border-[#f85e2a]/50 transition-colors cursor-help">
          <span id="telemetry-ram">-- MB RAM</span>
        </span>
      </div>

      <div class="flex-1 h-full drag-region" data-tauri-drag-region></div>

      <!-- Modern Crisp Window Controls (Ubuntu Yaru Ergonomics) -->
      <div class="flex items-center gap-1.5 no-drag">
        <!-- Minimize -->
        <button
          id="btn-win-min"
          aria-label="Minimize"
          title="Minimize"
          class="w-5 h-5 rounded-full bg-[#222222] hover:bg-[#383838] text-[#8e8a88] hover:text-[#e5e2e1] border border-white/5 flex items-center justify-center transition-all cursor-pointer active:scale-95"
          type="button"
        >
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M1.5 5H8.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>
          </svg>
        </button>

        <!-- Maximize -->
        <button
          id="btn-win-max"
          aria-label="Maximize"
          title="Maximize"
          class="w-5 h-5 rounded-full bg-[#222222] hover:bg-[#383838] text-[#8e8a88] hover:text-[#e5e2e1] border border-white/5 flex items-center justify-center transition-all cursor-pointer active:scale-95"
          type="button"
        >
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect x="1.75" y="1.75" width="6.5" height="6.5" rx="1.2" stroke="currentColor" stroke-width="1.2"/>
          </svg>
        </button>

        <!-- Close / Exit -->
        <button
          id="btn-win-close"
          aria-label="Close"
          title="Close"
          class="w-5 h-5 rounded-full bg-[#2d1515] hover:bg-[#e95420] text-[#e06c6c] hover:text-white border border-red-500/10 hover:border-[#e95420] flex items-center justify-center transition-all cursor-pointer shadow-sm active:scale-95"
          type="button"
        >
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M2.2 2.2L7.8 7.8M7.8 2.2L2.2 7.8" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>
          </svg>
        </button>
      </div>
    </div>

    <!-- Navigation / Omnibar Row -->
    <div class="h-12 px-4 flex items-center justify-center bg-[#1b1b1c]/95 border-t border-[#202020]/60 relative">
      <!-- Left Edge: Navigation Controls (Back, Forward, Reload) -->
      <div class="absolute left-2 flex items-center gap-1.5 z-10">
        <div class="flex items-center gap-0.5">
          <button
            id="nav-btn-back"
            type="button"
            title="Back (Alt+Left)"
            aria-label="Back"
            class="w-7 h-7 rounded-lg flex items-center justify-center text-[#9c9a98] hover:text-[#e5e2e1] hover:bg-[#28282b] active:scale-95 transition-all cursor-pointer"
          >
            <span class="material-symbols-outlined text-[18px]">arrow_back</span>
          </button>
          <button
            id="nav-btn-forward"
            type="button"
            title="Forward (Alt+Right)"
            aria-label="Forward"
            class="w-7 h-7 rounded-lg flex items-center justify-center text-[#9c9a98] hover:text-[#e5e2e1] hover:bg-[#28282b] active:scale-95 transition-all cursor-pointer"
          >
            <span class="material-symbols-outlined text-[18px]">arrow_forward</span>
          </button>
          <button
            id="nav-btn-reload"
            type="button"
            title="Reload (Ctrl+R / F5)"
            aria-label="Reload"
            class="w-7 h-7 rounded-lg flex items-center justify-center text-[#9c9a98] hover:text-[#e5e2e1] hover:bg-[#28282b] active:scale-95 transition-all cursor-pointer"
          >
            <span class="material-symbols-outlined text-[18px]">refresh</span>
          </button>
        </div>
      </div>

      <!-- Centered Address / Omnibar Form -->
      <form id="global-omnibar-form" class="w-full max-w-2xl mx-auto flex items-center">
        <div id="global-omnibar-box" class="w-full h-8 px-3 bg-[#202020] rounded-lg flex items-center shadow-[inset_0_1px_2px_rgba(0,0,0,0.6)] border border-transparent focus-within:border-[#f85e2a] focus-within:ring-1 focus-within:ring-[#f85e2a] transition-all cursor-text group">
          <input
            id="global-omnibar-input"
            class="w-full bg-transparent border-0 outline-none text-xs text-[#e5e2e1] placeholder-[#ADABAA] focus:ring-0 selection:bg-[#f85e2a] selection:text-white"
            placeholder="Search or enter address..."
            type="text"
            autocomplete="off"
            spellcheck="false"
          />
          <button
            id="global-omnibar-clear"
            type="button"
            title="Clear search"
            aria-label="Clear"
            class="w-5 h-5 rounded flex items-center justify-center text-[#8e8a88] hover:text-[#e5e2e1] hover:bg-[#2e2e32] transition-colors cursor-pointer shrink-0 hidden ml-1"
          >
            <span class="material-symbols-outlined text-[14px]">close</span>
          </button>
        </div>
      </form>

      <!-- Right Edge: Quick Actions (Zoom, Downloads & Shields) -->
      <div class="absolute right-2.5 flex items-center gap-1.5 z-10">
        <!-- Zoom Button -->
        <button
          id="omnibar-zoom-btn"
          type="button"
          aria-label="Zoom Level"
          title="Zoom Level (Click for options, Ctrl +/-)"
          class="h-7 px-2 rounded-lg flex items-center gap-1 text-[#9c9a98] hover:text-[#e5e2e1] hover:bg-[#28282b] active:scale-95 transition-all cursor-pointer select-none no-drag shrink-0 relative"
        >
          <span class="material-symbols-outlined text-[17px]">zoom_in</span>
          <span id="omnibar-zoom-text" class="text-[11px] font-mono font-medium text-[#e5e2e1]">100%</span>
        </button>

        <!-- Downloads Button -->
        <button
          id="omnibar-downloads-btn"
          type="button"
          aria-label="Downloads"
          title="Downloads"
          class="w-7 h-7 rounded-lg flex items-center justify-center text-[#9c9a98] hover:text-[#e5e2e1] hover:bg-[#28282b] active:scale-95 transition-all cursor-pointer select-none no-drag shrink-0 relative"
        >
          <span id="downloads-icon" class="material-symbols-outlined text-[18px]">download</span>
          <span id="downloads-badge" class="absolute -top-1 -right-1 min-w-[15px] h-[15px] px-1 rounded-full bg-[#f85e2a] text-[9px] font-mono font-bold text-black flex items-center justify-center hidden">0</span>
        </button>

        <!-- Shield Button -->
        <button
          id="omnibar-shield-btn"
          type="button"
          title="YoonSpace Shields (Brave adblock-rust) - Shields UP"
          class="w-7 h-7 rounded-lg flex items-center justify-center text-[#f85e2a] hover:text-[#ff7e4f] hover:bg-[#28282b] active:scale-95 transition-all cursor-pointer select-none no-drag shrink-0"
        >
          <span id="shield-icon" class="material-symbols-outlined text-[18px]">shield</span>
          <span id="shield-count-badge" class="text-[10px] font-mono font-semibold text-[#f85e2a] leading-none hidden">0</span>
        </button>
      </div>
    </div>
  `;

  // YoonSpace Shields Sidebar (Stitch Design: YoonSpace - Shields Sidebar)
  // Appended to document.body so it is NEVER constrained by header's backdrop-filter
  const sidebar = document.createElement("aside");
  sidebar.id = "yoonspace-shields-sidebar";
  sidebar.className =
    "hidden fixed right-0 top-[80px] bottom-0 z-40 w-[360px] flex flex-col border-l border-[#2e2e30] bg-[#171718] text-[#e5e2e1] shadow-2xl select-none overflow-hidden transition-all duration-200 ease-out";
  sidebar.style.top = "80px";
  sidebar.innerHTML = `
      <!-- Header -->
      <div class="flex items-center justify-between px-4 py-3 border-b border-[#2e2e30] bg-[#1a1a1c]">
        <div class="flex items-center gap-2.5">
          <div>
            <div class="flex items-center gap-2">
              <h2 class="font-label-code-md text-sm font-semibold text-white tracking-tight">YoonSpace Shields</h2>
              <span id="shield-status-badge" class="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-[#e95420]/20 text-[#e95420] border border-[#e95420]/30">SHIELDS UP</span>
            </div>
            <p id="shield-site-domain" class="text-[11px] text-neutral-400 font-mono flex items-center gap-1 mt-0.5 truncate max-w-[240px]">Current Website</p>
          </div>
        </div>
        <button
          id="btn-close-shields"
          type="button"
          aria-label="Close Shields"
          title="Close Shields"
          class="w-7 h-7 rounded-lg flex items-center justify-center text-[#9c9a98] hover:text-[#e5e2e1] hover:bg-[#28282b] active:scale-95 transition-all cursor-pointer select-none"
        >
          <span class="material-symbols-outlined text-[18px]">close</span>
        </button>
      </div>

      <!-- Body / Scrollable Content -->
      <div class="flex-1 overflow-y-auto px-4 py-4 space-y-4 custom-scrollbar" style="scrollbar-width: none;">
        <!-- Toggle Card -->
        <div class="p-3.5 rounded-xl bg-[#202022] border border-[#2e2e32] shadow-sm">
          <label class="flex items-center justify-between cursor-pointer select-none group">
            <span class="text-xs font-semibold text-neutral-200 font-mono group-hover:text-white transition-colors">Enable YoonSpace Shields</span>
            <div class="relative inline-flex items-center cursor-pointer shrink-0">
              <input id="shield-toggle-input" checked="" class="sr-only peer" type="checkbox">
              <div class="w-11 h-6 bg-[#3a3a3e] peer-checked:bg-[#e95420] rounded-full transition-colors duration-200 ease-in-out"></div>
              <div class="absolute left-0 top-0 w-6 h-6 bg-white rounded-full shadow-sm transition-transform duration-200 ease-in-out translate-x-0 peer-checked:translate-x-5 pointer-events-none"></div>
            </div>
          </label>
        </div>

        <!-- Blocked Counter & Breakdown Card -->
        <div class="p-3.5 rounded-xl bg-[#202022] border border-[#2e2e32] shadow-sm space-y-3">
          <div class="flex items-center justify-between py-1 px-1">
            <div class="flex flex-col justify-center text-left">
              <span class="text-xs text-neutral-300 font-medium leading-tight">Blocked on this page</span>
              <p class="text-[10px] text-neutral-400 mt-0.5 leading-tight">ads, trackers &amp; video interruptions</p>
            </div>
            <span id="shield-stat-count" class="text-3xl font-extrabold text-[#e95420] font-mono leading-none">0</span>
          </div>
          <div class="space-y-2 pt-2 border-t border-[#2e2e32]">
            <div class="flex items-center justify-between text-[11px]">
              <span class="text-neutral-300">Trackers &amp; Fingerprinting</span>
              <span id="shield-stat-trackers" class="font-mono text-white font-medium">0</span>
            </div>
            <div class="flex items-center justify-between text-[11px]">
              <span class="text-neutral-300">Cross-site Ads &amp; Popups</span>
              <span id="shield-stat-ads" class="font-mono text-white font-medium">0</span>
            </div>
            <div class="flex items-center justify-between text-[11px]">
              <span class="text-neutral-300">Cryptominers &amp; Malicious Scripts</span>
              <span id="shield-stat-miners" class="font-mono text-white font-medium">0</span>
            </div>
          </div>
        </div>

        <!-- Privacy Protections Card -->
        <div id="shield-options-container" class="p-3.5 rounded-xl bg-[#202022] border border-[#2e2e32] shadow-sm space-y-3.5 transition-all duration-200">
          <!-- Block Trackers -->
          <label class="flex items-center justify-between text-xs cursor-pointer select-none group">
            <div class="flex flex-col pr-2">
              <span class="text-neutral-200 font-medium group-hover:text-white transition-colors">Block cross-site trackers</span>
              <span class="text-[10px] text-neutral-400 mt-0.5">Prevents analytics, telemetry &amp; 3rd-party cookies</span>
            </div>
            <div class="relative flex items-center justify-center shrink-0">
              <input id="shield-opt-trackers" type="checkbox" checked class="sr-only peer">
              <div class="w-[18px] h-[18px] rounded-[5px] border border-[#3e3e44] bg-[#18181b] peer-checked:bg-[#e95420] peer-checked:border-[#e95420] peer-checked:[&>svg]:opacity-100 flex items-center justify-center transition-all duration-150 shadow-inner group-hover:border-[#5a5a64] shrink-0">
                <svg class="w-3.5 h-3.5 text-white opacity-0 transition-opacity duration-150 block shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M4.5 12L9.5 17L19.5 7"></path>
                </svg>
              </div>
            </div>
          </label>

          <!-- HTTPS Upgrade -->
          <label class="flex items-center justify-between text-xs cursor-pointer select-none group pt-2.5 border-t border-[#2a2a2e]">
            <div class="flex flex-col pr-2">
              <span class="text-neutral-200 font-medium group-hover:text-white transition-colors">Upgrade connections to HTTPS</span>
              <span class="text-[10px] text-neutral-400 mt-0.5">Forces encrypted secure connections across all requests</span>
            </div>
            <div class="relative flex items-center justify-center shrink-0">
              <input id="shield-opt-https" type="checkbox" checked class="sr-only peer">
              <div class="w-[18px] h-[18px] rounded-[5px] border border-[#3e3e44] bg-[#18181b] peer-checked:bg-[#e95420] peer-checked:border-[#e95420] peer-checked:[&>svg]:opacity-100 flex items-center justify-center transition-all duration-150 shadow-inner group-hover:border-[#5a5a64] shrink-0">
                <svg class="w-3.5 h-3.5 text-white opacity-0 transition-opacity duration-150 block shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M4.5 12L9.5 17L19.5 7"></path>
                </svg>
              </div>
            </div>
          </label>

          <!-- Aggressive Sandboxing -->
          <label class="flex items-center justify-between text-xs cursor-pointer select-none group pt-2.5 border-t border-[#2a2a2e]">
            <div class="flex flex-col pr-2">
              <span class="text-neutral-200 font-medium group-hover:text-white transition-colors">Aggressive script sandboxing</span>
              <span class="text-[10px] text-neutral-400 mt-0.5">Mitigates canvas, audio &amp; WebGL fingerprinting</span>
            </div>
            <div class="relative flex items-center justify-center shrink-0">
              <input id="shield-opt-sandbox" type="checkbox" class="sr-only peer">
              <div class="w-[18px] h-[18px] rounded-[5px] border border-[#3e3e44] bg-[#18181b] peer-checked:bg-[#e95420] peer-checked:border-[#e95420] peer-checked:[&>svg]:opacity-100 flex items-center justify-center transition-all duration-150 shadow-inner group-hover:border-[#5a5a64] shrink-0">
                <svg class="w-3.5 h-3.5 text-white opacity-0 transition-opacity duration-150 block shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M4.5 12L9.5 17L19.5 7"></path>
                </svg>
              </div>
            </div>
          </label>
        </div>

        <!-- Engine Attribution Card -->
        <div class="p-3 rounded-xl bg-[#1c1c1e] border border-[#2a2a2e] flex items-center justify-between">
          <div class="flex items-center gap-2">
            <div>
              <div class="text-xs font-semibold text-neutral-200 font-mono">Brave adblock-rust</div>
            </div>
          </div>
          <span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-neutral-800 text-neutral-300 border border-neutral-700">MPL-2.0</span>
        </div>
      </div>
  `;

  // Attach to body immediately or on DOM ready
  if (document.body) {
    document.body.appendChild(sidebar);
  } else {
    window.addEventListener("DOMContentLoaded", () => document.body.appendChild(sidebar));
  }

  // Window drag handling
  const dragStrip = container.querySelector("#titlebar-drag-strip") as HTMLElement;
  dragStrip?.addEventListener("mousedown", (e) => {
    if (e.button === 0) {
      const target = e.target as HTMLElement;
      if (target.closest("button, input, a, .no-drag, #telemetry-badge")) {
        return;
      }
      if (e.detail === 2) {
        tauriIpc.toggleMaximizeWindow();
      } else {
        tauriIpc.startDragging();
      }
    }
  });

  // Attach button event handlers
  container.querySelector("#btn-win-min")?.addEventListener("click", () => tauriIpc.minimizeWindow());
  container.querySelector("#btn-win-max")?.addEventListener("click", () => tauriIpc.toggleMaximizeWindow());
  container.querySelector("#btn-win-close")?.addEventListener("click", () => tauriIpc.closeWindow());

  // Navigation controls handlers
  container.querySelector("#nav-btn-back")?.addEventListener("click", () => {
    onBack?.();
  });
  container.querySelector("#nav-btn-forward")?.addEventListener("click", () => {
    onForward?.();
  });
  const reloadBtn = container.querySelector("#nav-btn-reload") as HTMLButtonElement | null;

  (container as TitlebarElement).setLoading = (loading: boolean) => {
    if (reloadBtn) {
      reloadBtn.setAttribute(
        "title",
        loading ? "Loading... (Reload: Ctrl+R / F5)" : "Reload (Ctrl+R / F5)"
      );
    }
  };

  reloadBtn?.addEventListener("click", () => {
    onReload?.();
  });

  const form = container.querySelector("#global-omnibar-form") as HTMLFormElement;
  const input = container.querySelector("#global-omnibar-input") as HTMLInputElement;
  const box = container.querySelector("#global-omnibar-box") as HTMLElement | null;
  const clearBtn = container.querySelector("#global-omnibar-clear") as HTMLButtonElement | null;

  const updateClearButton = () => {
    if (clearBtn) {
      if (input.value.trim().length > 0) {
        clearBtn.classList.remove("hidden");
      } else {
        clearBtn.classList.add("hidden");
      }
    }
  };

  // Clicking anywhere on the full search bar container focuses and selects the input
  box?.addEventListener("click", (e) => {
    if (e.target !== clearBtn && !clearBtn?.contains(e.target as Node)) {
      input.focus();
    }
  });

  // Auto-select text on focus so typing immediately replaces current query/URL
  input.addEventListener("focus", () => {
    input.select();
    updateClearButton();
  });

  input.addEventListener("input", () => {
    updateClearButton();
  });

  clearBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    input.value = "";
    updateClearButton();
    input.focus();
  });

  (container as TitlebarElement).focusOmnibar = () => {
    input.focus();
    input.select();
  };

  (container as TitlebarElement).setOmnibarValue = (val: string) => {
    input.value = val;
    updateClearButton();
  };

  form?.addEventListener("submit", (e) => {
    e.preventDefault();
    const query = input.value.trim();
    if (query) {
      input.value = query;
      input.setSelectionRange(query.length, query.length);
      autocomplete.close();
      input.blur();
      onNavigate(query);
    }
  });

  const autocomplete = attachSearchAutocomplete({
    input,
    anchor: box || form,
    context: autocompleteContext,
    onSelect: (value) => {
      if (value.trim()) {
        onNavigate(value.trim());
      }
    },
    onSyncClear: updateClearButton,
  });

  // Initialize YoonSpace Shields UI (Powered by Brave adblock-rust)
  const shieldBtn = container.querySelector("#omnibar-shield-btn") as HTMLButtonElement | null;
  const shieldBadge = container.querySelector("#shield-count-badge") as HTMLElement | null;
  const shieldIcon = container.querySelector("#shield-icon") as HTMLElement | null;
  const tray = (document.querySelector("#yoonspace-shields-sidebar") as HTMLElement | null) || sidebar;
  if (shieldBtn && shieldBadge && shieldIcon && tray) {
    const shieldController = initShieldUI(shieldBtn, shieldBadge, shieldIcon, tray, onShieldToggle, onReload);
    (container as TitlebarElement).shieldController = shieldController;
  }

  // Initialize Downloads UI
  const downloadsBtn = container.querySelector("#omnibar-downloads-btn") as HTMLButtonElement | null;
  const downloadsBadge = container.querySelector("#downloads-badge") as HTMLElement | null;
  const downloadsIcon = container.querySelector("#downloads-icon") as HTMLElement | null;
  if (downloadsBtn && downloadsBadge && downloadsIcon) {
    const downloadController = initDownloadsUI(
      downloadsBtn,
      downloadsBadge,
      downloadsIcon,
      onDownloadToggle,
      onOpenSettings
    );
    (container as TitlebarElement).downloadController = downloadController;
  }

  // Initialize Zoom Popover & Controller
  const zoomBtn = container.querySelector("#omnibar-zoom-btn") as HTMLButtonElement | null;
  const zoomText = container.querySelector("#omnibar-zoom-text") as HTMLElement | null;

  const zoomPopover = document.createElement("div");
  zoomPopover.id = "yoonspace-zoom-popover";
  zoomPopover.className =
    "hidden fixed right-24 top-[56px] z-50 w-64 p-3 rounded-xl bg-[#1e1e22]/95 backdrop-blur-xl border border-[#38383e] shadow-[0_12px_36px_rgba(0,0,0,0.6)] text-xs text-[#e5e2e1] select-none flex flex-col gap-3 transition-opacity duration-150 ease-out";
  zoomPopover.innerHTML = `
    <!-- Header -->
    <div class="flex items-center justify-between border-b border-[#2e2e34] pb-2">
      <div class="flex items-center gap-1.5">
        <span class="material-symbols-outlined text-[16px] text-[#f85e2a]">zoom_in</span>
        <span class="font-semibold text-xs text-[#e5e2e1]">Zoom</span>
      </div>
      <button
        id="zoom-popover-reset"
        type="button"
        title="Reset to 100%"
        class="text-[11px] text-[#f85e2a] hover:text-[#ff7e4f] font-medium cursor-pointer transition-colors"
      >
        Reset (100%)
      </button>
    </div>

    <!-- Stepper row: [-] [ 100% ] [+] -->
    <div class="flex items-center justify-between bg-[#141416] p-1.5 rounded-lg border border-[#2a2a2e]">
      <button
        id="zoom-popover-out"
        type="button"
        title="Zoom Out (Ctrl -)"
        class="w-8 h-7 rounded flex items-center justify-center text-[#9c9a98] hover:text-[#e5e2e1] hover:bg-[#28282b] active:scale-95 transition-all cursor-pointer"
      >
        <span class="material-symbols-outlined text-[16px]">remove</span>
      </button>
      <span id="zoom-popover-percent" class="font-mono font-bold text-sm text-white px-2">100%</span>
      <button
        id="zoom-popover-in"
        type="button"
        title="Zoom In (Ctrl +)"
        class="w-8 h-7 rounded flex items-center justify-center text-[#9c9a98] hover:text-[#e5e2e1] hover:bg-[#28282b] active:scale-95 transition-all cursor-pointer"
      >
        <span class="material-symbols-outlined text-[16px]">add</span>
      </button>
    </div>

    <!-- Preset Buttons -->
    <div class="grid grid-cols-4 gap-1.5" id="zoom-popover-presets">
      <button data-zoom="0.5" type="button" class="zoom-preset-btn py-1 px-1 rounded bg-[#252528] hover:bg-[#35353a] hover:text-white text-[11px] font-mono text-center text-[#d1d5db] border border-transparent transition-colors cursor-pointer">50%</button>
      <button data-zoom="0.75" type="button" class="zoom-preset-btn py-1 px-1 rounded bg-[#252528] hover:bg-[#35353a] hover:text-white text-[11px] font-mono text-center text-[#d1d5db] border border-transparent transition-colors cursor-pointer">75%</button>
      <button data-zoom="0.9" type="button" class="zoom-preset-btn py-1 px-1 rounded bg-[#252528] hover:bg-[#35353a] hover:text-white text-[11px] font-mono text-center text-[#d1d5db] border border-transparent transition-colors cursor-pointer">90%</button>
      <button data-zoom="1.0" type="button" class="zoom-preset-btn py-1 px-1 rounded bg-[#f85e2a]/20 text-[#f85e2a] border border-[#f85e2a]/40 font-bold hover:bg-[#f85e2a]/30 text-[11px] font-mono text-center transition-colors cursor-pointer">100%</button>
      <button data-zoom="1.1" type="button" class="zoom-preset-btn py-1 px-1 rounded bg-[#252528] hover:bg-[#35353a] hover:text-white text-[11px] font-mono text-center text-[#d1d5db] border border-transparent transition-colors cursor-pointer">110%</button>
      <button data-zoom="1.25" type="button" class="zoom-preset-btn py-1 px-1 rounded bg-[#252528] hover:bg-[#35353a] hover:text-white text-[11px] font-mono text-center text-[#d1d5db] border border-transparent transition-colors cursor-pointer">125%</button>
      <button data-zoom="1.5" type="button" class="zoom-preset-btn py-1 px-1 rounded bg-[#252528] hover:bg-[#35353a] hover:text-white text-[11px] font-mono text-center text-[#d1d5db] border border-transparent transition-colors cursor-pointer">150%</button>
      <button data-zoom="2.0" type="button" class="zoom-preset-btn py-1 px-1 rounded bg-[#252528] hover:bg-[#35353a] hover:text-white text-[11px] font-mono text-center text-[#d1d5db] border border-transparent transition-colors cursor-pointer">200%</button>
    </div>
  `;
  document.body.appendChild(zoomPopover);

  let currentZoomLevel = 1.0;
  const zoomPercentEl = zoomPopover.querySelector("#zoom-popover-percent") as HTMLElement | null;
  const presetButtons = zoomPopover.querySelectorAll<HTMLButtonElement>(".zoom-preset-btn");

  const updateZoomUI = (zoom: number) => {
    currentZoomLevel = zoom;
    const pct = Math.round(zoom * 100);
    if (zoomText) zoomText.textContent = `${pct}%`;
    if (zoomPercentEl) zoomPercentEl.textContent = `${pct}%`;

    if (zoomBtn) {
      if (Math.abs(zoom - 1.0) > 0.01) {
        zoomBtn.classList.add("text-[#f85e2a]", "border", "border-[#f85e2a]/30", "bg-[#f85e2a]/10");
        zoomBtn.classList.remove("text-[#9c9a98]");
      } else {
        zoomBtn.classList.remove("text-[#f85e2a]", "border", "border-[#f85e2a]/30", "bg-[#f85e2a]/10");
        zoomBtn.classList.add("text-[#9c9a98]");
      }
    }

    presetButtons.forEach((btn) => {
      const btnZoom = parseFloat(btn.getAttribute("data-zoom") || "1.0");
      if (Math.abs(btnZoom - zoom) < 0.02) {
        btn.className =
          "zoom-preset-btn py-1 px-1 rounded bg-[#f85e2a]/20 text-[#f85e2a] border border-[#f85e2a]/40 font-bold hover:bg-[#f85e2a]/30 text-[11px] font-mono text-center transition-colors cursor-pointer";
      } else {
        btn.className =
          "zoom-preset-btn py-1 px-1 rounded bg-[#252528] hover:bg-[#35353a] hover:text-white text-[11px] font-mono text-center text-[#d1d5db] border border-transparent transition-colors cursor-pointer";
      }
    });
  };

  const closeZoomPopover = () => {
    zoomPopover.classList.add("hidden");
    window.removeEventListener("pointerdown", handleOutsideClick);
  };

  const handleOutsideClick = (e: MouseEvent) => {
    if (
      !zoomPopover.contains(e.target as Node) &&
      zoomBtn &&
      !zoomBtn.contains(e.target as Node)
    ) {
      closeZoomPopover();
    }
  };

  zoomBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    const isHidden = zoomPopover.classList.contains("hidden");
    if (isHidden) {
      // Position popover aligned with zoom button
      const rect = zoomBtn.getBoundingClientRect();
      zoomPopover.style.top = `${rect.bottom + 6}px`;
      zoomPopover.style.right = `${window.innerWidth - rect.right}px`;
      zoomPopover.classList.remove("hidden");
      window.addEventListener("pointerdown", handleOutsideClick);
    } else {
      closeZoomPopover();
    }
  });

  zoomPopover.querySelector("#zoom-popover-out")?.addEventListener("click", (e) => {
    e.stopPropagation();
    zoomCallbacks?.onZoomOut?.();
  });

  zoomPopover.querySelector("#zoom-popover-in")?.addEventListener("click", (e) => {
    e.stopPropagation();
    zoomCallbacks?.onZoomIn?.();
  });

  zoomPopover.querySelector("#zoom-popover-reset")?.addEventListener("click", (e) => {
    e.stopPropagation();
    zoomCallbacks?.onZoomReset?.();
  });

  presetButtons.forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const zoom = parseFloat(btn.getAttribute("data-zoom") || "1.0");
      zoomCallbacks?.onZoomChange?.(zoom);
    });
  });

  (container as TitlebarElement).setZoom = (zoom: number) => {
    updateZoomUI(zoom);
  };

  (container as TitlebarElement).getZoom = () => currentZoomLevel;

  (container as TitlebarElement).setZoomVisible = (visible: boolean) => {
    if (zoomBtn) {
      if (visible) {
        zoomBtn.classList.remove("hidden");
      } else {
        zoomBtn.classList.add("hidden");
        closeZoomPopover();
      }
    }
  };

  return container as TitlebarElement;
}
