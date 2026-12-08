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
import type { SitePermissionsMap } from "../types";
import { escapeHtml } from "../utils/html";
import { initShieldUI, type ShieldController } from "./shield";
import { initDownloadsUI, type DownloadController } from "./downloads";
import {
  attachSearchAutocomplete,
  type AutocompleteContext,
} from "./search_autocomplete";

export interface TitlebarElement extends HTMLElement {
  shieldController?: ShieldController;
  downloadController?: DownloadController;
  focusOmnibar?: () => void;
  setOmnibarValue?: (val: string) => void;
  openFindPopover?: () => void;
  closeFindPopover?: () => void;
  toggleFindPopover?: () => void;
  setFindResult?: (activeMatchOrdinal: number, matches: number) => void;
  setForbiddenMode?: (enabled: boolean) => void;
  setLoading?: (loading: boolean) => void;
}

export function createTitlebar(
  onNavigate: (url: string) => void,
  onBack?: () => void,
  onForward?: () => void,
  onReload?: () => void,
  onShieldToggle?: (isOpen: boolean) => void,
  onDownloadToggle?: (isOpen: boolean) => void,
  onOpenSettings?: () => void,
  autocompleteContext?: AutocompleteContext,
  onFind?: (text: string, options?: { forward?: boolean; findNext?: boolean }) => void,
  onFindClose?: () => void,
  onForbiddenToggle?: () => void,
  onStop?: () => void
) {
  const container = document.createElement("header");
  container.className =
    "fixed top-0 left-0 right-0 z-50 flex flex-col bg-[#0e0e0e]/95 backdrop-blur-xl border-b border-[#202020] shadow-[0_1px_8px_rgba(0,0,0,0.4)]";

  container.innerHTML = `
    <!-- Window Drag Title Row -->
    <div id="titlebar-drag-strip" class="h-8 pl-3 pr-1.5 flex items-center justify-between select-none cursor-default drag-region">
      <div class="flex items-center gap-2 pointer-events-none">
        <span class="flex items-center gap-2 text-xs text-[#e2bfb4]">
          <img src="./logo.png" alt="YoonSpace" class="w-4 h-4 object-contain bg-transparent" />
          <span class="font-semibold text-[#e5e2e1] tracking-wide">YoonSpace</span>
        </span>
        <div class="h-3 w-px bg-[#353535] mx-1"></div>
        <span id="telemetry-badge" class="pointer-events-auto inline-flex items-center px-2 py-0.5 rounded bg-[#202020] text-[11px] font-medium text-[#ffb59e] border border-[#353535]/50 transition-colors">
          <span id="telemetry-ram">-- MB RAM</span>
        </span>
      </div>

      <div class="flex-1 h-full drag-region"></div>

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
    <div class="h-12 px-2.5 flex items-center justify-between gap-2.5 bg-[#1b1b1c]/95 border-t border-[#202020]/60 relative">
      <!-- Left Edge: Navigation Controls (Back, Forward, Reload) -->
      <div class="flex items-center gap-0.5 shrink-0 z-10">
        <button
          id="nav-btn-back"
          type="button"
          title="Back (Alt+Left)"
          aria-label="Back"
          class="w-7 h-7 rounded-lg flex items-center justify-center text-[#9c9a98] hover:text-[#e5e2e1] hover:bg-[#28282b] active:scale-95 transition-all cursor-pointer shrink-0"
        >
          <span class="material-symbols-outlined text-[18px]">arrow_back</span>
        </button>
        <button
          id="nav-btn-forward"
          type="button"
          title="Forward (Alt+Right)"
          aria-label="Forward"
          class="w-7 h-7 rounded-lg flex items-center justify-center text-[#9c9a98] hover:text-[#e5e2e1] hover:bg-[#28282b] active:scale-95 transition-all cursor-pointer shrink-0"
        >
          <span class="material-symbols-outlined text-[18px]">arrow_forward</span>
        </button>
        <button
          id="nav-btn-reload"
          type="button"
          title="Reload (Ctrl+R / F5)"
          aria-label="Reload"
          class="w-7 h-7 rounded-lg flex items-center justify-center text-[#9c9a98] hover:text-[#e5e2e1] hover:bg-[#28282b] active:scale-95 transition-all cursor-pointer shrink-0"
        >
          <span class="material-symbols-outlined text-[18px]">refresh</span>
        </button>
      </div>

      <!-- Centered Address / Omnibar Form (shrinks cleanly when window is tiled/narrow) -->
      <form id="global-omnibar-form" class="flex-1 min-w-0 max-w-2xl mx-auto flex items-center">
        <div id="global-omnibar-box" class="w-full min-w-0 h-8 px-3 bg-[#202020] rounded-lg flex items-center shadow-[inset_0_1px_2px_rgba(0,0,0,0.6)] border border-transparent focus-within:border-[#f85e2a] focus-within:ring-1 focus-within:ring-[#f85e2a] transition-all cursor-text group">
          <button
            id="omnibar-site-info-btn"
            type="button"
            title="Site permissions"
            aria-label="Site permissions"
            class="relative w-6 h-6 -ml-1.5 mr-1.5 rounded-md flex items-center justify-center text-[#9c9a98] hover:text-[#e5e2e1] hover:bg-[#2c2c32] transition-colors cursor-pointer shrink-0 hidden"
          >
            <span class="material-symbols-outlined text-[15px] pointer-events-none">tune</span>
          </button>
          <input
            id="global-omnibar-input"
            class="min-w-0 flex-1 bg-transparent border-0 outline-none text-xs text-[#e5e2e1] placeholder-[#ADABAA] focus:ring-0 selection:bg-[#f85e2a] selection:text-white"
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

      <!-- Right Edge: Quick Actions (Extensions, Downloads, Find, Shields & Forbidden) -->
      <div class="flex items-center gap-1.5 shrink-0 z-10 no-drag">
        <!-- Installed Extensions Tray -->
        <div id="titlebar-extensions-tray" class="flex items-center gap-1 no-drag shrink-0"></div>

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

        <!-- Find in Page Button -->
        <button
          id="omnibar-find-btn"
          type="button"
          aria-label="Find in Page"
          title="Find in Page (Ctrl+F)"
          class="w-7 h-7 rounded-lg flex items-center justify-center text-[#9c9a98] hover:text-[#e5e2e1] hover:bg-[#28282b] active:scale-95 transition-all cursor-pointer select-none no-drag shrink-0 relative"
        >
          <span id="find-icon" class="material-symbols-outlined text-[18px]">search</span>
        </button>

        <!-- Shield Button -->
        <button
          id="omnibar-shield-btn"
          type="button"
          title="YoonShield (Brave adblock-rust) - Shields UP"
          class="min-w-7 h-7 px-1 rounded-lg flex items-center justify-center gap-1 text-[#f85e2a] hover:text-[#ff7e4f] hover:bg-[#28282b] active:scale-95 transition-all cursor-pointer select-none no-drag shrink-0"
        >
          <span id="shield-icon" class="material-symbols-outlined text-[18px]">shield</span>
          <span id="shield-count-badge" class="text-[10px] font-mono font-semibold text-[#f85e2a] leading-none hidden">0</span>
        </button>

        <!-- Forbidden Mode Button (Private / Incognito) -->
        <button
          id="omnibar-forbidden-btn"
          type="button"
          aria-label="Forbidden Mode"
          title="Forbidden Mode - Private browsing (no history, no tracking)"
          class="w-7 h-7 rounded-lg flex items-center justify-center text-[#9c9a98] hover:text-[#c084fc] hover:bg-[#28282b] active:scale-95 transition-all cursor-pointer select-none no-drag shrink-0"
        >
          <span id="forbidden-icon" class="material-symbols-outlined text-[18px]">visibility_off</span>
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
          <div class="flex items-center gap-2">
            <h2 class="font-label-code-md text-sm font-semibold text-white tracking-tight">YoonShield</h2>
            <span id="shield-status-badge" class="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-[#e95420]/20 text-[#e95420] border border-[#e95420]/30">SHIELDS UP</span>
          </div>
        </div>
        <button
          id="btn-close-shields"
          type="button"
          aria-label="Close YoonShield"
          title="Close YoonShield"
          class="w-7 h-7 rounded-lg flex items-center justify-center text-[#9c9a98] hover:text-[#e5e2e1] hover:bg-[#28282b] active:scale-95 transition-all cursor-pointer select-none"
        >
          <span class="material-symbols-outlined text-[18px]">close</span>
        </button>
      </div>

      <!-- Body / Scrollable Content -->
      <div class="flex-1 overflow-y-auto px-4 py-3 space-y-3 custom-scrollbar" style="scrollbar-width: none;">
        <!-- Toggle Card -->
        <div class="p-3.5 rounded-xl bg-[#202022] border border-[#2e2e32] shadow-sm">
          <label class="flex items-center justify-between cursor-pointer select-none group">
            <span class="text-xs font-semibold text-neutral-200 font-mono group-hover:text-white transition-colors">Enable YoonShield</span>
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
              <p class="text-[10px] text-neutral-400 mt-0.5 leading-tight">ads, trackers, cryptominers</p>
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

        <!-- Filter Database Sync & Sources Card -->
        <div class="p-3.5 rounded-xl bg-[#202022] border border-[#2e2e32] shadow-sm space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <div class="min-w-0">
              <div class="text-xs font-semibold text-neutral-200">Filter Database</div>
              <div class="text-[10px] text-neutral-400 mt-0.5 truncate">
                Last updated: <span id="shield-last-updated" class="font-mono text-neutral-300">Bundled</span>
              </div>
            </div>
            <button
              type="button"
              id="btn-shield-sync"
              title="Sync all Brave, EasyList, uBlock & privacy databases"
              class="px-3 py-1.5 rounded-lg bg-[#28282c] hover:bg-[#323238] border border-[#3a3a42] hover:border-[#f85e2a]/50 text-xs font-semibold text-[#e5e2e1] flex items-center gap-1.5 cursor-pointer transition-all shrink-0 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <span id="shield-sync-icon" class="material-symbols-outlined text-[15px] text-[#f85e2a]">sync</span>
              <span id="shield-sync-label">Sync All</span>
            </button>
          </div>

          <div id="shield-sync-status" class="hidden text-[10px] font-mono"></div>

          <!-- Collapsible Sources Dropdown Toggle -->
          <div class="pt-2 border-t border-[#2a2a2e]">
            <button
              type="button"
              id="btn-shield-sources-toggle"
              aria-expanded="false"
              class="w-full flex items-center justify-between py-1 px-1.5 rounded-lg hover:bg-[#27272b] transition-colors cursor-pointer text-left group"
            >
              <div class="flex items-center gap-2 min-w-0">
                <span class="text-[11px] font-medium text-neutral-300 group-hover:text-white transition-colors">Filter Sources</span>
                <span id="shield-sources-count" class="px-1.5 py-0.5 rounded bg-[#2a2a2f] border border-[#36363c] text-[9px] font-mono text-neutral-300">0/0</span>
              </div>
              <span id="shield-sources-chevron" class="material-symbols-outlined text-[16px] text-neutral-400 transition-transform duration-150 shrink-0">keyboard_arrow_down</span>
            </button>

            <div
              id="shield-sources-dropdown"
              class="hidden mt-2 rounded-lg bg-[#171719] border border-[#2a2a2e] max-h-[200px] overflow-y-auto divide-y divide-[#252529] custom-scrollbar"
            ></div>
          </div>
        </div>

        <!-- Engine Attribution Card -->
        <div class="p-3 rounded-xl bg-[#1c1c1e] border border-[#2a2a2e] flex items-center justify-center text-center">
          <div class="text-xs font-semibold text-neutral-200 font-mono">Powered by: Brave Rust Adblock</div>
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
        ipc.toggleMaximizeWindow();
      }
    }
  });

  // Attach button event handlers
  container.querySelector("#btn-win-min")?.addEventListener("click", () => ipc.minimizeWindow());
  container.querySelector("#btn-win-max")?.addEventListener("click", () => ipc.toggleMaximizeWindow());
  container.querySelector("#btn-win-close")?.addEventListener("click", () => ipc.closeWindow());

  // Navigation controls handlers
  container.querySelector("#nav-btn-back")?.addEventListener("click", () => {
    onBack?.();
  });
  container.querySelector("#nav-btn-forward")?.addEventListener("click", () => {
    onForward?.();
  });
  const reloadBtn = container.querySelector("#nav-btn-reload") as HTMLButtonElement | null;
  const reloadIcon = reloadBtn?.querySelector(".material-symbols-outlined") as HTMLElement | null;
  let isPageLoading = false;

  reloadBtn?.addEventListener("click", () => {
    if (isPageLoading) {
      onStop?.();
    } else {
      onReload?.();
    }
  });

  const form = container.querySelector("#global-omnibar-form") as HTMLFormElement;
  const input = container.querySelector("#global-omnibar-input") as HTMLInputElement;
  const box = container.querySelector("#global-omnibar-box") as HTMLElement | null;
  const clearBtn = container.querySelector("#global-omnibar-clear") as HTMLButtonElement | null;
  const siteInfoBtn = container.querySelector("#omnibar-site-info-btn") as HTMLButtonElement | null;

  let currentOrigin: string | null = null;
  let sitePermissionsMap: SitePermissionsMap = {};

  const parseOriginFromUrl = (rawUrl: string): string | null => {
    const trimmed = rawUrl.trim();
    if (!trimmed) return null;
    try {
      const u = new URL(trimmed);
      if (u.protocol === "http:" || u.protocol === "https:") return u.origin;
      if (u.protocol === "file:") return "file://";
      return null;
    } catch {
      return null;
    }
  };

  const updateSiteInfoButton = () => {
    if (!siteInfoBtn) return;
    if (!currentOrigin) {
      siteInfoBtn.classList.add("hidden");
      return;
    }
    siteInfoBtn.classList.remove("hidden");
    const perms = sitePermissionsMap[currentOrigin];
    const hasCustom = Boolean(perms && Object.keys(perms).length > 0);
    siteInfoBtn.title = hasCustom
      ? `Site permissions (${currentOrigin}) - Custom rules active`
      : `Site permissions (${currentOrigin}) - Default: Ask`;
  };

  void ipc
    .getSitePermissions()
    .then((map) => {
      sitePermissionsMap = map || {};
      updateSiteInfoButton();
    })
    .catch(() => {});

  void ipc.listen<SitePermissionsMap>("site-permissions-changed", (ev) => {
    sitePermissionsMap = ev.payload || {};
    updateSiteInfoButton();
  });

  siteInfoBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    if (!currentOrigin) return;
    autocomplete.close();
    const rect = (box || siteInfoBtn).getBoundingClientRect();
    void ipc.openSitePermissionsPopover(currentOrigin, {
      x: Math.round(rect.left),
      y: Math.round(rect.bottom + 6),
      width: Math.round(rect.width),
    });
  });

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
    const target = e.target as Node;
    if (
      target !== clearBtn &&
      !clearBtn?.contains(target) &&
      target !== siteInfoBtn &&
      !siteInfoBtn?.contains(target)
    ) {
      input.focus();
    }
  });

  // Auto-select text on focus so typing immediately replaces current query/URL
  input.addEventListener("focus", () => {
    void ipc.closeSitePermissionsPopover().catch(() => {});
    input.select();
    updateClearButton();
  });

  input.addEventListener("input", () => {
    void ipc.closeSitePermissionsPopover().catch(() => {});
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
    const nextOrigin = parseOriginFromUrl(val);
    if (nextOrigin !== currentOrigin) {
      currentOrigin = nextOrigin;
      void ipc.closeSitePermissionsPopover().catch(() => {});
    }
    updateSiteInfoButton();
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

  // Initialize Installed Extensions Tray (next to Downloads & Shields)
  const extensionsTray = container.querySelector("#titlebar-extensions-tray") as HTMLElement | null;
  const renderExtensionsTray = async () => {
    if (!extensionsTray) return;
    const items = await ipc.listExtensions();
    const visible = items.filter((ext) => ext.enabled && ext.pinned && (ext.has_popup || ext.has_options));
    extensionsTray.innerHTML = visible
      .map((ext) => {
        const safeName = escapeHtml(ext.name);
        const iconHtml = ext.icon_data_url
          ? `<img src="${ext.icon_data_url}" alt="${safeName}" class="w-4 h-4 rounded-sm object-contain pointer-events-none" />`
          : `<span class="material-symbols-outlined text-[18px] pointer-events-none">extension</span>`;
        return `<button
          type="button"
          data-titlebar-ext-id="${ext.id}"
          title="${safeName}"
          aria-label="${safeName}"
          class="w-7 h-7 rounded-lg flex items-center justify-center text-[#9c9a98] hover:text-[#e5e2e1] hover:bg-[#28282b] active:scale-95 transition-all cursor-pointer select-none no-drag shrink-0"
        >${iconHtml}</button>`;
      })
      .join("");

    extensionsTray.querySelectorAll("[data-titlebar-ext-id]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const id = btn.getAttribute("data-titlebar-ext-id");
        if (id) void ipc.openExtensionPopup(id, "popup");
      });
    });
  };

  void renderExtensionsTray();
  void ipc.listen("extensions-changed", () => {
    void renderExtensionsTray();
  });

  // Find in Page Popover (Generic Browser Style, between Downloads & Shields, Shortcut: Ctrl+F)
  const findBtn = container.querySelector("#omnibar-find-btn") as HTMLButtonElement | null;
  const findPopover = document.createElement("div");
  findPopover.id = "yoonspace-find-popover";
  findPopover.className =
    "hidden fixed top-[78px] right-10 z-50 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#171718] border border-[#2e2e30] text-[#e5e2e1] shadow-2xl select-none";
  findPopover.innerHTML = `
    <span class="material-symbols-outlined text-[16px] text-[#9c9a98] shrink-0">search</span>
    <input
      id="find-popover-input"
      type="text"
      placeholder="Find in page..."
      autocomplete="off"
      spellcheck="false"
      class="w-44 bg-transparent text-xs text-[#e5e2e1] placeholder-[#6b6967] focus:outline-none"
    />
    <span id="find-popover-count" class="min-w-[38px] text-right text-[11px] font-mono text-[#9c9a98] shrink-0">0/0</span>
    <div class="w-px h-4 bg-[#2e2e30] mx-0.5"></div>
    <button
      id="btn-find-prev"
      type="button"
      title="Previous Match (Shift+Enter)"
      class="w-6 h-6 rounded-md flex items-center justify-center text-[#9c9a98] hover:text-[#e5e2e1] hover:bg-[#28282b] active:scale-95 transition-all cursor-pointer"
    >
      <span class="material-symbols-outlined text-[16px]">keyboard_arrow_up</span>
    </button>
    <button
      id="btn-find-next"
      type="button"
      title="Next Match (Enter)"
      class="w-6 h-6 rounded-md flex items-center justify-center text-[#9c9a98] hover:text-[#e5e2e1] hover:bg-[#28282b] active:scale-95 transition-all cursor-pointer"
    >
      <span class="material-symbols-outlined text-[16px]">keyboard_arrow_down</span>
    </button>
    <button
      id="btn-find-close"
      type="button"
      title="Close (Esc)"
      class="w-6 h-6 rounded-md flex items-center justify-center text-[#9c9a98] hover:text-[#e5e2e1] hover:bg-[#28282b] active:scale-95 transition-all cursor-pointer"
    >
      <span class="material-symbols-outlined text-[16px]">close</span>
    </button>
  `;
  document.body.appendChild(findPopover);

  const findInput = findPopover.querySelector("#find-popover-input") as HTMLInputElement | null;
  const findCount = findPopover.querySelector("#find-popover-count") as HTMLElement | null;
  const btnFindPrev = findPopover.querySelector("#btn-find-prev") as HTMLButtonElement | null;
  const btnFindNext = findPopover.querySelector("#btn-find-next") as HTMLButtonElement | null;
  const btnFindClose = findPopover.querySelector("#btn-find-close") as HTMLButtonElement | null;

  const setFindResult = (activeMatchOrdinal: number, matches: number) => {
    if (!findCount) return;
    if (!findInput?.value) {
      findCount.textContent = "0/0";
      findCount.className = "min-w-[38px] text-right text-[11px] font-mono text-[#9c9a98] shrink-0";
      return;
    }
    findCount.textContent = `${activeMatchOrdinal}/${matches}`;
    findCount.className =
      matches === 0
        ? "min-w-[38px] text-right text-[11px] font-mono text-[#f85e2a] shrink-0"
        : "min-w-[38px] text-right text-[11px] font-mono text-[#e5e2e1] shrink-0";
  };

  const openFindPopover = () => {
    findPopover.classList.remove("hidden");
    requestAnimationFrame(() => {
      findInput?.focus();
      findInput?.select();
    });
    if (findInput?.value) {
      onFind?.(findInput.value, { forward: true, findNext: false });
    }
  };

  const closeFindPopover = () => {
    if (!findPopover.classList.contains("hidden")) {
      findPopover.classList.add("hidden");
      onFindClose?.();
    }
  };

  const toggleFindPopover = () => {
    if (findPopover.classList.contains("hidden")) {
      openFindPopover();
    } else {
      closeFindPopover();
    }
  };

  findBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleFindPopover();
  });

  findInput?.addEventListener("input", () => {
    const q = findInput.value;
    if (!q) {
      setFindResult(0, 0);
      onFindClose?.();
    } else {
      onFind?.(q, { forward: true, findNext: false });
    }
  });

  findInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (findInput.value) {
        onFind?.(findInput.value, { forward: !e.shiftKey, findNext: true });
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      closeFindPopover();
    }
  });

  btnFindPrev?.addEventListener("click", (e) => {
    e.stopPropagation();
    if (findInput?.value) {
      onFind?.(findInput.value, { forward: false, findNext: true });
    }
  });

  btnFindNext?.addEventListener("click", (e) => {
    e.stopPropagation();
    if (findInput?.value) {
      onFind?.(findInput.value, { forward: true, findNext: true });
    }
  });

  btnFindClose?.addEventListener("click", (e) => {
    e.stopPropagation();
    closeFindPopover();
  });

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !findPopover.classList.contains("hidden")) {
      closeFindPopover();
    }
  });

  const el = container as TitlebarElement;
  el.setLoading = (loading: boolean) => {
    isPageLoading = loading;
    if (!reloadBtn || !reloadIcon) return;
    if (loading) {
      reloadIcon.textContent = "close";
      reloadBtn.title = "Stop loading (Esc)";
      reloadBtn.setAttribute("aria-label", "Stop loading");
    } else {
      reloadIcon.textContent = "refresh";
      reloadBtn.title = "Reload (Ctrl+R / F5)";
      reloadBtn.setAttribute("aria-label", "Reload");
    }
  };
  el.openFindPopover = openFindPopover;
  el.closeFindPopover = closeFindPopover;
  el.toggleFindPopover = toggleFindPopover;
  el.setFindResult = setFindResult;

  const forbiddenBtn = container.querySelector("#omnibar-forbidden-btn") as HTMLButtonElement | null;

  forbiddenBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    onForbiddenToggle?.();
  });

  el.setForbiddenMode = (enabled: boolean) => {
    if (forbiddenBtn) {
      if (enabled) {
        forbiddenBtn.classList.remove("text-[#9c9a98]", "hover:text-[#c084fc]", "hover:bg-[#28282b]");
        forbiddenBtn.classList.add(
          "text-[#d8b4fe]",
          "bg-[#a855f7]/25",
          "ring-1",
          "ring-[#a855f7]/50",
          "hover:bg-[#a855f7]/35",
          "hover:text-white"
        );
        forbiddenBtn.title = "Forbidden Mode (Active) — Click to exit and wipe session";
      } else {
        forbiddenBtn.classList.remove(
          "text-[#d8b4fe]",
          "bg-[#a855f7]/25",
          "ring-1",
          "ring-[#a855f7]/50",
          "hover:bg-[#a855f7]/35",
          "hover:text-white"
        );
        forbiddenBtn.classList.add("text-[#9c9a98]", "hover:text-[#c084fc]", "hover:bg-[#28282b]");
        forbiddenBtn.title = "Forbidden Mode - Private browsing (no history, no tracking)";
      }
    }

    if (box) {
      if (enabled) {
        box.classList.remove("border-transparent", "focus-within:border-[#f85e2a]", "focus-within:ring-[#f85e2a]");
        box.classList.add(
          "border-[#a855f7]/35",
          "bg-[#1c1326]",
          "focus-within:border-[#c084fc]",
          "focus-within:ring-[#a855f7]"
        );
      } else {
        box.classList.remove(
          "border-[#a855f7]/35",
          "bg-[#1c1326]",
          "focus-within:border-[#c084fc]",
          "focus-within:ring-[#a855f7]"
        );
        box.classList.add("border-transparent", "focus-within:border-[#f85e2a]", "focus-within:ring-[#f85e2a]");
      }
    }

    if (input) {
      input.placeholder = enabled
        ? "Forbidden Mode — Search or enter URL..."
        : "Search or enter address...";
      if (enabled) {
        input.classList.remove("selection:bg-[#f85e2a]");
        input.classList.add("selection:bg-[#a855f7]");
      } else {
        input.classList.remove("selection:bg-[#a855f7]");
        input.classList.add("selection:bg-[#f85e2a]");
      }
    }
  };

  return el;
}
