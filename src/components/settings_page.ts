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
import { escapeHtml } from "../utils/html";
import {
  FORBIDDEN_ANIMATIONS,
  resolveForbiddenAnimationStyle,
} from "./forbidden_animations_registry";
import { getYoonSpaceThemeOption } from "./themes_registry";
import {
  type AppConfig,
  type CacheClearScope,
  type CacheInfo,
  type HistoryTimeRange,
  type SecureDnsProviderId,
  type StorageCategoryInfo,
  type WallpaperOrder,
} from "../types";

export interface SettingsPageController {
  element: HTMLElement;
  show: () => void;
  hide: (onHidden?: () => void, immediate?: boolean) => void;
  isOpen: () => boolean;
  refreshCacheSize: () => Promise<void>;
  refreshVault: () => Promise<void>;
}

export function createSettingsPage(
  config: AppConfig,
  onConfigUpdated: (newConfig: AppConfig) => void,
  onBack: () => void,
  onOpenHistory?: () => void,
  onOpenSitePermissions?: () => void,
  onOpenExtensions?: () => void,
  onOpenForbiddenAnimations?: () => void,
  onOpenThemes?: () => void
): SettingsPageController {
  const container = document.createElement("div");
  container.id = "settings-page";
  container.className =
    "hidden w-full max-w-4xl mx-auto flex-1 flex flex-col py-8 px-6 text-[#e5e2e1] gap-8 select-none transition-opacity duration-200 ease-in-out opacity-0";

  let currentEngineId = config.active_search_engine;

  container.innerHTML = `
    <!-- Page Header -->
    <div class="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#26262b]">
      <div class="flex items-center gap-4">
        <button
          type="button"
          id="btn-settings-back"
          class="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1c1c20] hover:bg-[#28282e] text-[#e2bfb4] hover:text-[#e5e2e1] border border-[#2e2e34] hover:border-[#42424b] text-xs font-semibold transition-all cursor-pointer shadow-sm group"
          title="Go back"
        >
          <span class="material-symbols-outlined text-base group-hover:-translate-x-0.5 transition-transform">arrow_back</span>
          <span>Back</span>
        </button>

        <div class="h-6 w-px bg-[#26262b]"></div>

        <div>
          <h1 class="text-2xl font-bold tracking-tight text-[#e5e2e1] flex items-center gap-2.5">
            <span class="text-[#f85e2a]">Settings</span>
          </h1>
        </div>
      </div>

      <div class="flex items-center gap-3 flex-1 sm:flex-initial justify-end min-w-[220px]">
        <div class="relative flex-1 sm:w-64 md:w-72">
          <input
            type="text"
            id="settings-search-input"
            placeholder="Search settings..."
            autocomplete="off"
            spellcheck="false"
            class="w-full pl-3 pr-8 py-1.5 rounded-xl bg-[#18181b] border border-[#2c2c34] focus:border-[#f85e2a] focus:bg-[#1c1c21] outline-none text-xs text-[#e5e2e1] placeholder-[#76757a] selection:bg-[#f85e2a] transition-all shadow-sm"
          />
          <button
            type="button"
            id="btn-settings-search-clear"
            title="Clear search"
            class="hidden absolute right-2 top-1/2 -translate-y-1/2 w-5 h-5 rounded-md hover:bg-[#2c2c34] text-[#8e8a88] hover:text-[#e5e2e1] flex items-center justify-center transition-colors cursor-pointer"
          >
            <span class="material-symbols-outlined text-[14px]">close</span>
          </button>
        </div>

        <span class="text-xs font-mono text-[#aa8a80] bg-[#1c1c20] border border-[#2e2e34] px-2.5 py-1 rounded-lg shrink-0">v${__APP_VERSION__}</span>
      </div>
    </div>

    <!-- Empty Search State -->
    <div id="settings-search-empty" class="hidden py-14 px-6 rounded-2xl bg-[#18181b] border border-[#28282e] flex flex-col items-center justify-center text-center gap-3">
      <div class="w-11 h-11 rounded-2xl bg-[#242429] border border-[#32323a] flex items-center justify-center text-[#8e8a88]">
        <span class="material-symbols-outlined text-2xl">search_off</span>
      </div>
      <div>
        <div class="text-sm font-semibold text-[#e5e2e1]">No matching settings</div>
        <p id="settings-search-empty-text" class="text-xs text-[#8e8a88] mt-1">Try a different keyword.</p>
      </div>
      <button
        type="button"
        id="btn-settings-search-reset"
        class="mt-1 px-3 py-1.5 rounded-xl bg-[#242429] hover:bg-[#32323a] border border-[#363640] text-xs font-semibold text-[#e5e2e1] transition-colors cursor-pointer"
      >
        Clear search
      </button>
    </div>

    <!-- Main Content Area -->
    <div id="settings-sections-list" class="flex flex-col gap-8 pb-16">
      <!-- Default Browser Banner -->
      <section class="bg-[#18181b] border border-[#28282e] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
        <div>
          <div class="text-sm font-semibold text-[#e5e2e1] flex items-center gap-2">
            <span class="material-symbols-outlined text-base text-[#f85e2a]">public</span>
            <span>Default Browser</span>
          </div>
          <p id="settings-default-browser-status" class="text-xs text-[#a09e9d] mt-1">
            Checking default browser status...
          </p>
        </div>
        <button
          type="button"
          id="btn-settings-set-default-browser"
          class="px-3.5 py-2 rounded-xl bg-[#f85e2a] hover:bg-[#ff7d47] text-[#521300] hover:text-black font-semibold text-xs transition-all flex items-center gap-1.5 cursor-pointer shadow-sm shrink-0"
        >
          <span class="material-symbols-outlined text-base">check_circle</span>
          <span>Make YoonSpace as default browser</span>
        </button>
      </section>

      <!-- UI Scale Section -->
      <section class="flex flex-col gap-3.5" data-search-keywords="zoom appearance color palette">
        <div class="flex items-center gap-2.5">
          <div class="w-8 h-8 rounded-lg bg-[#f85e2a]/15 text-[#f85e2a] flex items-center justify-center">
            <span class="material-symbols-outlined text-lg">zoom_out_map</span>
          </div>
          <div>
            <h2 class="text-sm font-bold text-[#e5e2e1] uppercase tracking-wider">Interface</h2>
          </div>
        </div>

        <div class="bg-[#18181b] border border-[#28282e] rounded-2xl p-5 flex flex-col gap-5 shadow-sm">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div class="max-w-xl">
              <div class="text-sm font-semibold text-[#e5e2e1]">YoonSpace UI Scale</div>
              <p class="text-xs text-[#a09e9d] mt-1">
                Scale the browser toolbar, sidebar, and interface elements (default is 100%).
              </p>
            </div>

            <div class="relative shrink-0" id="settings-ui-scale-dropdown">
              <button
                type="button"
                id="settings-ui-scale-btn"
                aria-haspopup="listbox"
                aria-expanded="false"
                class="min-w-[140px] px-3 py-2 rounded-xl bg-[#222227] hover:bg-[#2a2a30] border border-[#34343d] hover:border-[#464652] text-xs font-semibold text-[#e5e2e1] flex items-center justify-between gap-2 cursor-pointer transition-colors"
              >
                <span id="settings-ui-scale-label">100% (Default)</span>
                <span class="material-symbols-outlined text-base text-[#a09e9d]">expand_more</span>
              </button>
              <div
                id="settings-ui-scale-menu"
                role="listbox"
                class="hidden absolute right-0 mt-1.5 w-44 py-1 rounded-xl bg-[#222227] border border-[#383842] shadow-2xl z-30 overflow-hidden"
              >
                <button type="button" data-scale="75" class="ui-scale-opt w-full px-3 py-2 text-left text-xs text-[#e5e2e1] hover:bg-[#2e2e36] flex items-center justify-between cursor-pointer transition-colors">
                  <span>75%</span>
                </button>
                <button type="button" data-scale="80" class="ui-scale-opt w-full px-3 py-2 text-left text-xs text-[#e5e2e1] hover:bg-[#2e2e36] flex items-center justify-between cursor-pointer transition-colors">
                  <span>80%</span>
                </button>
                <button type="button" data-scale="90" class="ui-scale-opt w-full px-3 py-2 text-left text-xs text-[#e5e2e1] hover:bg-[#2e2e36] flex items-center justify-between cursor-pointer transition-colors">
                  <span>90%</span>
                </button>
                <button type="button" data-scale="100" class="ui-scale-opt w-full px-3 py-2 text-left text-xs text-[#e5e2e1] hover:bg-[#2e2e36] flex items-center justify-between cursor-pointer transition-colors">
                  <span>100% (Default)</span>
                </button>
                <button type="button" data-scale="110" class="ui-scale-opt w-full px-3 py-2 text-left text-xs text-[#e5e2e1] hover:bg-[#2e2e36] flex items-center justify-between cursor-pointer transition-colors">
                  <span>110%</span>
                </button>
                <button type="button" data-scale="125" class="ui-scale-opt w-full px-3 py-2 text-left text-xs text-[#e5e2e1] hover:bg-[#2e2e36] flex items-center justify-between cursor-pointer transition-colors">
                  <span>125%</span>
                </button>
                <button type="button" data-scale="150" class="ui-scale-opt w-full px-3 py-2 text-left text-xs text-[#e5e2e1] hover:bg-[#2e2e36] flex items-center justify-between cursor-pointer transition-colors">
                  <span>150%</span>
                </button>
              </div>
            </div>
          </div>

          <div class="h-px bg-[#26262b] w-full"></div>

          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div class="max-w-xl">
              <div class="text-sm font-semibold text-[#e5e2e1]">YoonSpace Theme</div>
              <p class="text-xs text-[#a09e9d] mt-1 leading-relaxed">
                Choose the color palette and atmosphere for YoonSpace (<span id="settings-theme-label" class="text-[#ffb59e] font-semibold">Default (YoonSpace)</span>).
              </p>
            </div>
            <button
              type="button"
              id="btn-settings-themes"
              class="px-4 py-2 rounded-xl bg-[#222227] hover:bg-[#2a2a32] border border-[#34343d] hover:border-[#f85e2a]/55 text-xs font-semibold text-[#e5e2e1] flex items-center gap-2 cursor-pointer transition-all shrink-0"
            >
              <span class="material-symbols-outlined text-base text-[#f85e2a]">palette</span>
              <span>Select Theme</span>
            </button>
          </div>
        </div>
      </section>

      <!-- Forbidden Mode Section -->
      <section class="flex flex-col gap-3.5" data-search-keywords="incognito private privacy animation">
        <div class="flex items-center gap-2.5">
          <div class="w-8 h-8 rounded-lg bg-[#a855f7]/15 text-[#c084fc] flex items-center justify-center">
            <span class="material-symbols-outlined text-lg">visibility_off</span>
          </div>
          <div>
            <h2 class="text-sm font-bold text-[#e5e2e1] uppercase tracking-wider">Forbidden Mode</h2>
          </div>
        </div>

        <div class="bg-[#18181b] border border-[#28282e] rounded-2xl p-5 flex flex-col gap-5 shadow-sm">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div class="max-w-xl">
              <div class="text-sm font-semibold text-[#e5e2e1]">Disable Forbidden Mode Entry Animation</div>
              <p class="text-xs text-[#a09e9d] mt-1 leading-relaxed">
                Are you kidding me? This is so cool tho
              </p>
            </div>
            <label class="relative inline-flex items-center cursor-pointer shrink-0">
              <input type="checkbox" id="settings-disable-forbidden-anim" class="sr-only peer" />
              <div class="w-11 h-6 bg-[#2a2a30] peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#a855f7]"></div>
            </label>
          </div>

          <div class="h-px bg-[#26262b] w-full"></div>

          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div class="max-w-xl">
              <div class="text-sm font-semibold text-[#e5e2e1]">Animation Selection</div>
              <p class="text-xs text-[#a09e9d] mt-1 leading-relaxed">
                Choose the entry &amp; exit animation style for Forbidden Mode (<span id="settings-forbidden-anim-label" class="text-[#c084fc] font-semibold">Default</span>).
              </p>
            </div>
            <button
              type="button"
              id="btn-settings-forbidden-animations"
              class="px-4 py-2 rounded-xl bg-[#222227] hover:bg-[#2a2a32] border border-[#34343d] hover:border-[#a855f7]/60 text-xs font-semibold text-[#e5e2e1] flex items-center gap-2 cursor-pointer transition-all shrink-0"
            >
              <span class="material-symbols-outlined text-base text-[#c084fc]">auto_awesome</span>
              <span>Select Animation</span>
            </button>
          </div>

          <div class="h-px bg-[#26262b] w-full"></div>

          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div class="max-w-xl">
              <div class="text-sm font-semibold text-[#e5e2e1]">Empty Domain</div>
              <p class="text-xs text-[#a09e9d] mt-1 leading-relaxed">
                You will start without your signed accounts
              </p>
            </div>
            <label class="relative inline-flex items-center cursor-pointer shrink-0">
              <input type="checkbox" id="settings-empty-domain" class="sr-only peer" />
              <div class="w-11 h-6 bg-[#2a2a30] peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#a855f7]"></div>
            </label>
          </div>
        </div>
      </section>

      <!-- Secure DNS (DoH) Section -->
      <section class="flex flex-col gap-3.5" data-search-keywords="doh cloudflare quad9 google nextdns adguard network privacy">
        <div class="flex items-center justify-between gap-2.5">
          <div class="flex items-center gap-2.5">
            <div class="w-8 h-8 rounded-lg bg-[#f85e2a]/15 text-[#f85e2a] flex items-center justify-center">
              <span class="material-symbols-outlined text-lg">dns</span>
            </div>
            <div>
              <h2 class="text-sm font-bold text-[#e5e2e1] uppercase tracking-wider">Secure DNS</h2>
            </div>
          </div>

          <span
            id="settings-dns-badge"
            class="px-2.5 py-1 rounded-lg bg-[#222227] border border-[#34343d] text-[11px] font-mono text-[#ffb59e]"
          >
            Automatic
          </span>
        </div>

        <div class="bg-[#18181b] border border-[#28282e] rounded-2xl p-5 flex flex-col gap-4 shadow-sm">
          <!-- Secure DNS Mode Radios & Provider Controls -->
          <div id="settings-dns-options" class="flex flex-col gap-4">
            <!-- Mode 1: Automatic (OS Default) -->
            <label
              for="settings-dns-mode-auto"
              class="flex items-start gap-3 p-3.5 rounded-xl bg-[#141416] border border-[#28282e] hover:border-[#3c3c46] cursor-pointer transition-colors"
            >
              <input
                type="radio"
                id="settings-dns-mode-auto"
                name="settings-dns-mode"
                value="automatic"
                class="mt-0.5 accent-[#f85e2a] cursor-pointer"
              />
              <div class="flex-1 min-w-0">
                <div class="text-xs font-semibold text-[#e5e2e1]">With your current service provider (OS Default)</div>
                <p class="text-[11px] text-[#9c9a98] mt-0.5 leading-relaxed">
                  Automatically upgrades to DNS-over-HTTPS when your system DNS supports it, falling back to system DNS otherwise.
                </p>
              </div>
            </label>

            <!-- Mode 2: Custom Provider (Strict DoH) -->
            <div class="p-3.5 rounded-xl bg-[#141416] border border-[#28282e] flex flex-col gap-3.5">
              <label for="settings-dns-mode-secure" class="flex items-start gap-3 cursor-pointer">
                <input
                  type="radio"
                  id="settings-dns-mode-secure"
                  name="settings-dns-mode"
                  value="secure"
                  class="mt-0.5 accent-[#f85e2a] cursor-pointer"
                />
                <div class="flex-1 min-w-0">
                  <div class="text-xs font-semibold text-[#e5e2e1]">With custom provider (DoH Only)</div>
                  <p class="text-[11px] text-[#9c9a98] mt-0.5 leading-relaxed">
                    Always encrypt DNS lookups using the chosen provider below and block insecure plaintext DNS fallback.
                  </p>
                </div>
              </label>

              <div id="settings-dns-provider-panel" class="pl-6 flex flex-col gap-3">
                <div class="flex flex-col sm:flex-row sm:items-center gap-2.5">
                  <div class="relative flex-1 max-w-xs" id="settings-dns-provider-dropdown">
                    <button
                      type="button"
                      id="settings-dns-provider-btn"
                      aria-haspopup="listbox"
                      aria-expanded="false"
                      class="w-full px-3 py-2 rounded-xl bg-[#222227] hover:bg-[#2a2a30] border border-[#34343d] hover:border-[#464652] text-xs font-semibold text-[#e5e2e1] flex items-center justify-between gap-2 cursor-pointer transition-colors"
                    >
                      <span id="settings-dns-provider-label">Cloudflare (1.1.1.1)</span>
                      <span class="material-symbols-outlined text-base text-[#a09e9d]">expand_more</span>
                    </button>
                    <div
                      id="settings-dns-provider-menu"
                      role="listbox"
                      class="hidden absolute left-0 mt-1.5 w-full max-h-64 overflow-y-auto custom-scrollbar py-1 rounded-xl bg-[#222227] border border-[#383842] shadow-2xl z-30"
                    >
                      <button type="button" data-dns-provider="cloudflare" class="dns-provider-opt w-full px-3 py-2 text-left text-xs text-[#e5e2e1] hover:bg-[#2e2e36] flex items-center justify-between cursor-pointer transition-colors"><span>Cloudflare (1.1.1.1)</span></button>
                      <button type="button" data-dns-provider="google" class="dns-provider-opt w-full px-3 py-2 text-left text-xs text-[#e5e2e1] hover:bg-[#2e2e36] flex items-center justify-between cursor-pointer transition-colors"><span>Google (Public DNS)</span></button>
                      <button type="button" data-dns-provider="nextdns" class="dns-provider-opt w-full px-3 py-2 text-left text-xs text-[#e5e2e1] hover:bg-[#2e2e36] flex items-center justify-between cursor-pointer transition-colors"><span>NextDNS</span></button>
                      <button type="button" data-dns-provider="opendns" class="dns-provider-opt w-full px-3 py-2 text-left text-xs text-[#e5e2e1] hover:bg-[#2e2e36] flex items-center justify-between cursor-pointer transition-colors"><span>OpenDNS</span></button>
                      <button type="button" data-dns-provider="cleanbrowsing" class="dns-provider-opt w-full px-3 py-2 text-left text-xs text-[#e5e2e1] hover:bg-[#2e2e36] flex items-center justify-between cursor-pointer transition-colors"><span>CleanBrowsing (Family)</span></button>
                      <button type="button" data-dns-provider="wikimedia" class="dns-provider-opt w-full px-3 py-2 text-left text-xs text-[#e5e2e1] hover:bg-[#2e2e36] flex items-center justify-between cursor-pointer transition-colors"><span>Wikimedia</span></button>
                      <button type="button" data-dns-provider="adguard" class="dns-provider-opt w-full px-3 py-2 text-left text-xs text-[#e5e2e1] hover:bg-[#2e2e36] flex items-center justify-between cursor-pointer transition-colors"><span>AdGuard DNS</span></button>
                      <div class="my-1 h-px bg-[#34343d]"></div>
                      <button type="button" data-dns-provider="custom" class="dns-provider-opt w-full px-3 py-2 text-left text-xs text-[#e5e2e1] hover:bg-[#2e2e36] flex items-center justify-between cursor-pointer transition-colors"><span>Custom</span></button>
                    </div>
                  </div>

                  <button
                    type="button"
                    id="btn-settings-dns-test"
                    class="px-3.5 py-2 rounded-xl bg-[#222227] hover:bg-[#2a2a32] border border-[#34343d] hover:border-[#f85e2a]/55 text-xs font-semibold text-[#e5e2e1] flex items-center justify-center gap-1.5 cursor-pointer transition-all shrink-0"
                  >
                    <span class="material-symbols-outlined text-[15px] text-[#f85e2a]">network_check</span>
                    <span>Test DNS</span>
                  </button>
                </div>

                <!-- Preset endpoint readout -->
                <div id="settings-dns-endpoint-row" class="text-[11px] font-mono text-[#8e8a88] truncate">
                  Endpoint: <span id="settings-dns-endpoint-url" class="text-[#c4c2c0]">https://chrome.cloudflare-dns.com/dns-query</span>
                </div>

                <!-- Custom DoH URI template input -->
                <div id="settings-dns-custom-wrap" class="hidden flex-col gap-2">
                  <div class="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      id="settings-dns-custom-input"
                      placeholder="https://dns.example.com/dns-query{?dns}"
                      autocomplete="off"
                      spellcheck="false"
                      class="flex-1 px-3 py-2 rounded-xl bg-[#202020] border border-[#34343d] focus:border-[#f85e2a] focus:ring-1 focus:ring-[#f85e2a] text-xs font-mono text-[#e5e2e1] placeholder-[#78757a] outline-none transition-colors"
                    />
                    <button
                      type="button"
                      id="btn-settings-dns-custom-save"
                      class="px-4 py-2 rounded-xl bg-[#f85e2a] hover:bg-[#f85e2a]/90 text-[#521300] text-xs font-bold cursor-pointer transition-colors shrink-0"
                    >
                      Save
                    </button>
                  </div>
                  <p class="text-[11px] text-[#8e8a88]">
                    Enter one or more space-separated HTTPS DoH URI templates (RFC 8484).
                  </p>
                </div>

                <!-- Validation / Probe Feedback -->
                <div id="settings-dns-status" class="hidden text-[11px] font-medium"></div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- 0. Wallpaper Section -->
      <section class="flex flex-col gap-3.5" data-search-keywords="background image slideshow opacity transparency">
        <div class="flex items-center justify-between gap-2.5">
          <div class="flex items-center gap-2.5">
            <div class="w-8 h-8 rounded-lg bg-[#f85e2a]/15 text-[#f85e2a] flex items-center justify-center">
              <span class="material-symbols-outlined text-lg">wallpaper</span>
            </div>
            <div>
              <h2 class="text-sm font-bold text-[#e5e2e1] uppercase tracking-wider">Wallpaper</h2>
            </div>
          </div>

          <span
            id="settings-wallpaper-count"
            class="hidden px-2.5 py-1 rounded-lg bg-[#222227] border border-[#34343d] text-[11px] font-mono text-[#a09e9d]"
          ></span>
        </div>

        <div class="bg-[#18181b] border border-[#28282e] rounded-2xl p-5 flex flex-col gap-4 shadow-sm">
          <!-- Wallpaper Folder -->
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div class="max-w-xl min-w-0">
              <div class="text-sm font-semibold text-[#e5e2e1]">Wallpaper Folder</div>
              <p class="text-xs text-[#a09e9d] mt-1">
                Select a local folder containing images to display as your homepage background.
              </p>
              <div class="mt-2">
                <span id="settings-wallpaper-path" class="px-3 py-1.5 rounded-xl bg-[#202025] border border-[#2c2c34] text-xs font-mono text-[#ffb59e] select-all inline-block truncate max-w-full">
                  No folder selected
                </span>
              </div>
            </div>

            <div class="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                id="btn-settings-clear-wallpaper-dir"
                class="hidden px-3 py-1.5 rounded-xl bg-[#25252b] hover:bg-[#93000a]/40 text-[#e2bfb4] hover:text-[#ffb4ab] border border-[#34343e] hover:border-[#ff5449] text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
                title="Remove wallpaper"
              >
                <span class="material-symbols-outlined text-base">close</span>
                <span>Clear</span>
              </button>

              <button
                type="button"
                id="btn-settings-select-wallpaper-dir"
                class="px-3 py-1.5 rounded-xl bg-[#f85e2a] hover:bg-[#ff7d47] text-[#521300] hover:text-black font-semibold text-xs transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
                title="Select folder containing wallpaper images"
              >
                <span class="material-symbols-outlined text-base">folder_open</span>
                <span>Select Folder</span>
              </button>
            </div>
          </div>

          <div class="w-full h-px bg-[#232328]"></div>

          <!-- Image Order Dropdown -->
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div class="max-w-xl">
              <div class="text-sm font-semibold text-[#e5e2e1]">Image Order</div>
              <p class="text-xs text-[#a09e9d] mt-1">
                Choose how images from the selected folder are ordered.
              </p>
            </div>

            <div class="relative shrink-0" id="settings-wallpaper-order-dropdown">
              <button
                type="button"
                id="settings-wallpaper-order-btn"
                aria-haspopup="listbox"
                aria-expanded="false"
                class="min-w-[148px] px-3 py-2 rounded-xl bg-[#222227] hover:bg-[#2a2a30] border border-[#34343d] hover:border-[#464652] text-xs font-semibold text-[#e5e2e1] flex items-center justify-between gap-2 cursor-pointer transition-colors"
              >
                <span id="settings-wallpaper-order-label">Randomized</span>
                <span class="material-symbols-outlined text-base text-[#a09e9d]">expand_more</span>
              </button>
              <div
                id="settings-wallpaper-order-menu"
                role="listbox"
                class="hidden absolute right-0 mt-1.5 w-full min-w-[148px] rounded-xl bg-[#222227] border border-[#34343d] shadow-xl py-1 z-30 overflow-hidden"
              >
                <button type="button" data-order="a_z" class="wallpaper-order-opt w-full px-3 py-2 text-left text-xs text-[#e5e2e1] hover:bg-[#2e2e36] flex items-center justify-between cursor-pointer transition-colors">
                  <span>A-Z</span>
                </button>
                <button type="button" data-order="z_a" class="wallpaper-order-opt w-full px-3 py-2 text-left text-xs text-[#e5e2e1] hover:bg-[#2e2e36] flex items-center justify-between cursor-pointer transition-colors">
                  <span>Z-A</span>
                </button>
                <button type="button" data-order="randomized" class="wallpaper-order-opt w-full px-3 py-2 text-left text-xs text-[#e5e2e1] hover:bg-[#2e2e36] flex items-center justify-between cursor-pointer transition-colors">
                  <span>Randomized</span>
                </button>
              </div>
            </div>
          </div>

          <div class="w-full h-px bg-[#232328]"></div>

          <!-- Change Every Timer Dropdown -->
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div class="max-w-xl">
              <div class="text-sm font-semibold text-[#e5e2e1]">Change Every</div>
              <p class="text-xs text-[#a09e9d] mt-1">
                Automatically switch to the next wallpaper on a schedule.
              </p>
            </div>

            <div class="relative shrink-0" id="settings-wallpaper-interval-dropdown">
              <button
                type="button"
                id="settings-wallpaper-interval-btn"
                aria-haspopup="listbox"
                aria-expanded="false"
                class="min-w-[148px] px-3 py-2 rounded-xl bg-[#222227] hover:bg-[#2a2a30] border border-[#34343d] hover:border-[#464652] text-xs font-semibold text-[#e5e2e1] flex items-center justify-between gap-2 cursor-pointer transition-colors"
              >
                <span id="settings-wallpaper-interval-label">5 minutes</span>
                <span class="material-symbols-outlined text-base text-[#a09e9d]">expand_more</span>
              </button>
              <div
                id="settings-wallpaper-interval-menu"
                role="listbox"
                class="hidden absolute right-0 mt-1.5 w-full min-w-[148px] rounded-xl bg-[#222227] border border-[#34343d] shadow-xl py-1 z-30 overflow-hidden"
              >
                <button type="button" data-interval="60" class="wallpaper-interval-opt w-full px-3 py-2 text-left text-xs text-[#e5e2e1] hover:bg-[#2e2e36] flex items-center justify-between cursor-pointer transition-colors">
                  <span>1 minute</span>
                </button>
                <button type="button" data-interval="300" class="wallpaper-interval-opt w-full px-3 py-2 text-left text-xs text-[#e5e2e1] hover:bg-[#2e2e36] flex items-center justify-between cursor-pointer transition-colors">
                  <span>5 minutes</span>
                </button>
                <button type="button" data-interval="1800" class="wallpaper-interval-opt w-full px-3 py-2 text-left text-xs text-[#e5e2e1] hover:bg-[#2e2e36] flex items-center justify-between cursor-pointer transition-colors">
                  <span>30 minutes</span>
                </button>
                <button type="button" data-interval="3600" class="wallpaper-interval-opt w-full px-3 py-2 text-left text-xs text-[#e5e2e1] hover:bg-[#2e2e36] flex items-center justify-between cursor-pointer transition-colors">
                  <span>1 hour</span>
                </button>
              </div>
            </div>
          </div>

          <div class="w-full h-px bg-[#232328]"></div>

          <!-- Transparency Slider -->
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div class="max-w-xl">
              <div class="text-sm font-semibold text-[#e5e2e1]">Transparency</div>
              <p class="text-xs text-[#a09e9d] mt-1">
                Adjust homepage wallpaper transparency (0% = solid, 100% = fully transparent).
              </p>
            </div>

            <div class="flex items-center gap-3 shrink-0 min-w-[220px]">
              <input
                type="range"
                id="settings-wallpaper-transparency"
                min="0"
                max="100"
                step="1"
                value="50"
                class="w-36 accent-[#f85e2a] cursor-pointer"
              />
              <span
                id="settings-wallpaper-transparency-value"
                class="px-2.5 py-1 rounded-lg bg-[#222227] border border-[#34343d] text-xs font-mono font-bold text-[#ffb59e] min-w-[52px] text-center"
              >
                50%
              </span>
            </div>
          </div>
        </div>
      </section>

      <!-- 1. YoonSpace Cache & Storage Section -->
      <section class="flex flex-col gap-3.5" data-search-keywords="cookies clear data disk usage">
        <div class="flex items-center justify-between gap-2.5">
          <div class="flex items-center gap-2.5">
            <div class="w-8 h-8 rounded-lg bg-[#f85e2a]/15 text-[#f85e2a] flex items-center justify-center">
              <span class="material-symbols-outlined text-lg">hard_drive</span>
            </div>
            <div>
              <h2 class="text-sm font-bold text-[#e5e2e1] uppercase tracking-wider">YoonSpace Cache & Storage</h2>
            </div>
          </div>

          <div id="settings-cache-disk-usage" class="flex items-center gap-2 text-xs shrink-0">
            <span class="text-[#8e8d91] uppercase tracking-wider text-[11px] font-medium whitespace-nowrap">Total Usage</span>
            <span
              id="settings-page-cache-size"
              class="min-w-[96px] text-center px-2.5 py-1 rounded-lg bg-[#222227] border border-[#34343d] text-xs font-mono font-bold tabular-nums whitespace-nowrap text-[#ffb59e] shadow-inner"
            >
              ...
            </span>
          </div>
        </div>

        <div class="bg-[#18181b] border border-[#28282e] rounded-2xl p-5 flex flex-col gap-4 shadow-sm">
          <!-- Granular Category Breakdown -->
          <div id="settings-cache-categories" class="flex flex-col divide-y divide-[#232328]">
            <!-- Populated dynamically -->
          </div>

          <!-- Footer Action Bar -->
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3.5 border-t border-[#232328]">
            <div class="flex items-center gap-2 min-h-[24px]">
              <div id="settings-cache-feedback" class="hidden text-xs text-[#8e8d91] flex items-center gap-1.5"></div>
              <span id="settings-cache-note" class="text-[11px] text-[#76757a]">
                Clear All resets everything: cache, site storage, cookies, favicons, YoonSpace settings, bookmarks, and history.
              </span>
            </div>

            <button
              type="button"
              id="btn-settings-clear-cache"
              class="px-4 py-2 rounded-xl bg-[#25252b] hover:bg-[#93000a]/50 text-[#ffb4ab] border border-[#383842] hover:border-[#ff5449] text-xs font-semibold transition-all flex items-center justify-center gap-2 cursor-pointer shadow-sm shrink-0"
            >
              <span class="material-symbols-outlined text-base">delete_sweep</span>
              <span id="btn-settings-clear-cache-label">Clear All</span>
            </button>
          </div>
        </div>
      </section>

      <!-- 2. Default Search Engine Section -->
      <section class="flex flex-col gap-3.5">
        <div class="flex items-center gap-2.5">
          <div class="w-8 h-8 rounded-lg bg-[#f85e2a]/15 text-[#f85e2a] flex items-center justify-center">
            <span class="material-symbols-outlined text-lg">search</span>
          </div>
          <div>
            <h2 class="text-sm font-bold text-[#e5e2e1] uppercase tracking-wider">Default Search Engine</h2>
          </div>
        </div>

        <div class="bg-[#18181b] border border-[#28282e] rounded-2xl p-5 flex flex-col gap-3.5 shadow-sm">
          <div id="settings-page-engine-list" class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
            <!-- Populated dynamically -->
          </div>
        </div>
      </section>

      <!-- 3. Browsing History Section -->
      <section class="flex flex-col gap-3.5">
        <div class="flex items-center gap-2.5">
          <div class="w-8 h-8 rounded-lg bg-[#f85e2a]/15 text-[#f85e2a] flex items-center justify-center">
            <span class="material-symbols-outlined text-lg">history</span>
          </div>
          <div>
            <h2 class="text-sm font-bold text-[#e5e2e1] uppercase tracking-wider">Browsing History</h2>
          </div>
        </div>

        <div class="bg-[#18181b] border border-[#28282e] rounded-2xl p-5 flex flex-col gap-5 shadow-sm">
          <!-- Toggle: Record History -->
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div class="max-w-xl">
              <div class="text-sm font-semibold text-[#e5e2e1]">Record Browsing History</div>
              <p class="text-xs text-[#a09e9d] mt-1 leading-relaxed">
                Save visited websites and page titles locally. When disabled, newly visited sites are not recorded.
              </p>
            </div>
            <label class="relative inline-flex items-center cursor-pointer shrink-0">
              <input type="checkbox" id="settings-history-enabled" class="sr-only peer" />
              <div class="w-11 h-6 bg-[#2a2a30] peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#f85e2a]"></div>
            </label>
          </div>

          <div class="h-px bg-[#26262b] w-full"></div>

          <!-- Retention Period -->
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div class="max-w-xl">
              <div class="text-sm font-semibold text-[#e5e2e1]">History Retention Limit</div>
              <p class="text-xs text-[#a09e9d] mt-1 leading-relaxed">
                Automatically discard history entries older than the selected retention period.
              </p>
            </div>
            <div class="relative shrink-0" id="settings-history-retention-dropdown">
              <button
                type="button"
                id="settings-history-retention-btn"
                aria-haspopup="listbox"
                aria-expanded="false"
                class="min-w-[170px] px-3 py-2 rounded-xl bg-[#222227] hover:bg-[#2a2a30] border border-[#34343d] hover:border-[#464652] text-xs font-semibold text-[#e5e2e1] flex items-center justify-between gap-2 cursor-pointer transition-colors"
              >
                <span id="settings-history-retention-label">90 Days</span>
                <span class="material-symbols-outlined text-base text-[#a09e9d]">expand_more</span>
              </button>
              <div
                id="settings-history-retention-menu"
                role="listbox"
                class="hidden absolute right-0 mt-1.5 w-full min-w-[170px] rounded-xl bg-[#222227] border border-[#34343d] shadow-xl py-1 z-30 overflow-hidden"
              >
                <button type="button" data-days="0" class="history-retention-opt w-full px-3 py-2 text-left text-xs text-[#e5e2e1] hover:bg-[#2e2e36] flex items-center justify-between cursor-pointer transition-colors">
                  <span>Forever (Keep all)</span>
                </button>
                <button type="button" data-days="90" class="history-retention-opt w-full px-3 py-2 text-left text-xs text-[#e5e2e1] hover:bg-[#2e2e36] flex items-center justify-between cursor-pointer transition-colors">
                  <span>90 Days</span>
                </button>
                <button type="button" data-days="30" class="history-retention-opt w-full px-3 py-2 text-left text-xs text-[#e5e2e1] hover:bg-[#2e2e36] flex items-center justify-between cursor-pointer transition-colors">
                  <span>30 Days</span>
                </button>
                <button type="button" data-days="7" class="history-retention-opt w-full px-3 py-2 text-left text-xs text-[#e5e2e1] hover:bg-[#2e2e36] flex items-center justify-between cursor-pointer transition-colors">
                  <span>7 Days</span>
                </button>
                <button type="button" data-days="1" class="history-retention-opt w-full px-3 py-2 text-left text-xs text-[#e5e2e1] hover:bg-[#2e2e36] flex items-center justify-between cursor-pointer transition-colors">
                  <span>1 Day</span>
                </button>
              </div>
            </div>
          </div>

          <div class="h-px bg-[#26262b] w-full"></div>

          <!-- Storage Details & Management -->
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div class="max-w-xl">
              <div class="text-sm font-semibold text-[#e5e2e1]">History Storage & Management</div>
              <p class="text-xs text-[#a09e9d] mt-1 leading-relaxed">
                View, search, or clear your browsing history records.
              </p>
            </div>

            <div class="flex items-center gap-2.5 shrink-0 flex-wrap">
              <button
                type="button"
                id="btn-settings-view-history"
                title="View History (Ctrl+H)"
                class="px-3.5 py-2 rounded-xl bg-[#202025] hover:bg-[#2c2c34] text-[#e5e2e1] border border-[#32323c] hover:border-[#484856] text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 shadow-sm"
              >
                <span class="material-symbols-outlined text-sm text-[#f85e2a]">history</span>
                <span>View History</span>
              </button>

              <div class="relative shrink-0" id="settings-history-range-dropdown">
                <button
                  type="button"
                  id="settings-history-range-btn"
                  aria-haspopup="listbox"
                  aria-expanded="false"
                  class="min-w-[130px] px-3 py-2 rounded-xl bg-[#222227] hover:bg-[#2a2a30] border border-[#34343d] hover:border-[#464652] text-xs font-semibold text-[#e5e2e1] flex items-center justify-between gap-2 cursor-pointer transition-colors"
                >
                  <span id="settings-history-range-label">All time</span>
                  <span class="material-symbols-outlined text-base text-[#a09e9d]">expand_more</span>
                </button>
                <div
                  id="settings-history-range-menu"
                  role="listbox"
                  class="hidden absolute right-0 mt-1.5 w-full min-w-[130px] rounded-xl bg-[#222227] border border-[#34343d] shadow-xl py-1 z-30 overflow-hidden"
                >
                  <button type="button" data-range="hour" class="history-range-opt w-full px-3 py-2 text-left text-xs text-[#e5e2e1] hover:bg-[#2e2e36] flex items-center justify-between cursor-pointer transition-colors">
                    <span>Last hour</span>
                  </button>
                  <button type="button" data-range="day" class="history-range-opt w-full px-3 py-2 text-left text-xs text-[#e5e2e1] hover:bg-[#2e2e36] flex items-center justify-between cursor-pointer transition-colors">
                    <span>Last 24 hours</span>
                  </button>
                  <button type="button" data-range="week" class="history-range-opt w-full px-3 py-2 text-left text-xs text-[#e5e2e1] hover:bg-[#2e2e36] flex items-center justify-between cursor-pointer transition-colors">
                    <span>Last 7 days</span>
                  </button>
                  <button type="button" data-range="month" class="history-range-opt w-full px-3 py-2 text-left text-xs text-[#e5e2e1] hover:bg-[#2e2e36] flex items-center justify-between cursor-pointer transition-colors">
                    <span>Last 4 weeks</span>
                  </button>
                  <button type="button" data-range="all" class="history-range-opt w-full px-3 py-2 text-left text-xs text-[#e5e2e1] hover:bg-[#2e2e36] flex items-center justify-between cursor-pointer transition-colors">
                    <span>All time</span>
                  </button>
                </div>
              </div>

              <button
                type="button"
                id="btn-settings-clear-history"
                class="px-3.5 py-2 rounded-xl bg-[#28282e] hover:bg-[#93000a]/40 text-[#ffb4ab] border border-[#383842] hover:border-[#ff5449] text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 shadow-sm"
              >
                <span id="settings-clear-history-icon" class="material-symbols-outlined text-sm">delete_sweep</span>
                <span id="settings-clear-history-text">Clear History</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- 5. Downloads Section -->
      <section class="flex flex-col gap-3.5">
        <div class="flex items-center gap-2.5">
          <div class="w-8 h-8 rounded-lg bg-[#f85e2a]/15 text-[#f85e2a] flex items-center justify-center">
            <span class="material-symbols-outlined text-lg">download</span>
          </div>
          <div>
            <h2 class="text-sm font-bold text-[#e5e2e1] uppercase tracking-wider">Downloads</h2>
          </div>
        </div>

        <div class="bg-[#18181b] border border-[#28282e] rounded-2xl p-5 flex flex-col gap-4 shadow-sm">
          <!-- Download Location -->
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div class="max-w-xl">
              <div class="text-sm font-semibold text-[#e5e2e1]">Download Location</div>
              <div class="mt-2">
                <span id="settings-download-path" class="px-3 py-1.5 rounded-xl bg-[#202025] border border-[#2c2c34] text-xs font-mono text-[#ffb59e] select-all inline-block truncate max-w-full">
                  Calculating...
                </span>
              </div>
            </div>

            <div class="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                id="btn-settings-open-download-dir"
                class="px-3 py-1.5 rounded-xl bg-[#25252b] hover:bg-[#32323a] text-[#e2bfb4] hover:text-[#e5e2e1] border border-[#34343e] text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
                title="Open download folder in file manager"
              >
                <span class="material-symbols-outlined text-base">folder_open</span>
                <span>Open Folder</span>
              </button>

              <button
                type="button"
                id="btn-settings-change-download-dir"
                class="px-3 py-1.5 rounded-xl bg-[#f85e2a] hover:bg-[#ff7d47] text-[#521300] hover:text-black font-semibold text-xs transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
                title="Change default download directory"
              >
                <span class="material-symbols-outlined text-base">drive_file_move</span>
                <span>Change Location</span>
              </button>
            </div>
          </div>

          <div class="w-full h-px bg-[#232328]"></div>

          <!-- Open Folder on Completion Toggle -->
          <label class="flex items-center justify-between cursor-pointer select-none group py-1">
            <div class="flex flex-col pr-4">
              <span class="text-xs font-semibold text-neutral-200 group-hover:text-white transition-colors">
                Open folder automatically when download completes
              </span>
            </div>
            <div class="relative inline-flex items-center cursor-pointer shrink-0">
              <input id="settings-opt-open-complete" class="sr-only peer" type="checkbox">
              <div class="w-11 h-6 bg-[#3a3a3e] peer-checked:bg-[#f85e2a] rounded-full transition-colors duration-200 ease-in-out"></div>
              <div class="absolute left-0 top-0 w-6 h-6 bg-white rounded-full shadow-sm transition-transform duration-200 ease-in-out translate-x-0 peer-checked:translate-x-5 pointer-events-none"></div>
            </div>
          </label>

          <div class="w-full h-px bg-[#232328]"></div>

          <!-- Download Notification Auto-Dismiss -->
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-1">
            <div class="flex flex-col pr-4">
              <span class="text-xs font-semibold text-neutral-200">
                Download notification auto-dismiss
              </span>
              <span class="text-[11px] text-[#8e8d91] mt-0.5">
                Choose how long completed download notifications stay on screen.
              </span>
            </div>
            <div id="settings-dl-timeout-group" class="inline-flex items-center gap-1 p-1 rounded-xl bg-[#121215] border border-[#28282e] shrink-0">
              <button
                type="button"
                data-dl-timeout="3"
                class="dl-timeout-btn px-3 py-1 rounded-lg text-xs font-medium text-neutral-400 hover:text-white transition-colors cursor-pointer"
              >
                3s
              </button>
              <button
                type="button"
                data-dl-timeout="5"
                class="dl-timeout-btn px-3 py-1 rounded-lg text-xs font-medium text-neutral-400 hover:text-white transition-colors cursor-pointer"
              >
                5s
              </button>
              <button
                type="button"
                data-dl-timeout="0"
                class="dl-timeout-btn px-3 py-1 rounded-lg text-xs font-medium text-neutral-400 hover:text-white transition-colors cursor-pointer"
              >
                Never
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- Section 7: Chrome Extensions -->
      <section class="flex flex-col gap-3" id="settings-extensions-section">
        <div class="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#aa8a80] px-1">
          <span class="material-symbols-outlined text-base text-[#f85e2a]">extension</span>
          <span>Chrome Extensions</span>
        </div>

        <div class="bg-[#18181b] border border-[#28282e] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
          <div class="max-w-xl">
            <div class="text-sm font-semibold text-[#e5e2e1]">Manage Chrome Extensions</div>
            <p class="text-xs text-[#a09e9d] mt-1 leading-relaxed">
              Install extensions from the Chrome Web Store, load unpacked extension folders, and configure pinned or enabled extensions.
            </p>
          </div>
          <button
            type="button"
            id="btn-settings-view-extensions"
            title="View Extensions"
            class="px-3.5 py-2 rounded-xl bg-[#202025] hover:bg-[#2c2c34] text-[#e5e2e1] border border-[#32323c] hover:border-[#484856] text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 shadow-sm shrink-0"
          >
            <span class="material-symbols-outlined text-sm text-[#f85e2a]">extension</span>
            <span>View Extensions</span>
          </button>
        </div>
      </section>

      <!-- Section 8: Site Permissions -->
      <section class="flex flex-col gap-3" id="settings-permissions-section">
        <div class="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#aa8a80] px-1">
          <span class="material-symbols-outlined text-base text-[#f85e2a]">admin_panel_settings</span>
          <span>Site Permissions</span>
        </div>

        <div class="bg-[#18181b] border border-[#28282e] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
          <div class="max-w-xl">
            <div class="text-sm font-semibold text-[#e5e2e1]">Default Policy: Ask Before Allowing</div>
            <p class="text-xs text-[#a09e9d] mt-1 leading-relaxed">
              Websites are declined by default for notifications, camera, microphone, location, clipboard, and screen sharing. View or manage saved site rules.
            </p>
          </div>
          <button
            type="button"
            id="btn-settings-view-permissions"
            title="View Site Permissions"
            class="px-3.5 py-2 rounded-xl bg-[#202025] hover:bg-[#2c2c34] text-[#e5e2e1] border border-[#32323c] hover:border-[#484856] text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 shadow-sm shrink-0"
          >
            <span class="material-symbols-outlined text-sm text-[#f85e2a]">admin_panel_settings</span>
            <span>View Permissions</span>
          </button>
        </div>
      </section>

      <!-- Section: Developers / About Us -->
      <section class="p-6 rounded-2xl bg-[#18181b]/90 border border-[#2a2a2e] shadow-lg space-y-4">
        <div class="flex items-center gap-2.5 border-b border-[#26262a] pb-3.5">
          <div class="w-8 h-8 rounded-lg bg-[#242429] border border-[#32323a] flex items-center justify-center text-[#f85e2a]">
            <span class="material-symbols-outlined text-lg">code</span>
          </div>
          <div>
            <h2 class="text-sm font-semibold text-white">Developers</h2>
            <p class="text-xs text-[#9c9a98]">About YoonSpace &amp; its creator</p>
          </div>
        </div>

        <div class="flex items-center gap-4 p-4 rounded-xl bg-[#141416] border border-[#242429]">
          <img
            src="./kana-logo.png"
            alt="Kana Wesley Yamada"
            class="w-14 h-14 rounded-full object-cover shadow-md shrink-0"
          />
          <div class="min-w-0 flex-1">
            <div class="text-[11px] font-mono uppercase tracking-wider text-[#f85e2a] font-semibold">Developed By</div>
            <div class="text-base font-bold text-white mt-0.5">Kana Wesley Yamada</div>
            <p class="text-xs text-[#a09e9d] mt-1 leading-relaxed">
              VTuber &amp; VTeacher for Indonesia
            </p>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <a
              href="https://github.com/LoggingNewMemory"
              target="_blank"
              rel="noopener noreferrer"
              title="GitHub: LoggingNewMemory"
              aria-label="GitHub"
              class="w-10 h-10 rounded-xl bg-[#202025] hover:bg-[#2c2c34] border border-[#32323c] hover:border-[#484856] flex items-center justify-center text-[#e5e2e1] hover:text-white transition-all"
            >
              <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path fill-rule="evenodd" clip-rule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
              </svg>
            </a>
            <a
              href="https://www.youtube.com/@KanaWesleyYamada"
              target="_blank"
              rel="noopener noreferrer"
              title="YouTube: @KanaWesleyYamada"
              aria-label="YouTube"
              class="w-10 h-10 rounded-xl bg-[#202025] hover:bg-[#2c2c34] border border-[#32323c] hover:border-[#484856] flex items-center justify-center text-[#e5e2e1] hover:text-[#ff4444] transition-all"
            >
              <svg class="w-5 h-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
              </svg>
            </a>
            <a
              href="https://x.com/YamadaKernel"
              target="_blank"
              rel="noopener noreferrer"
              title="X: @YamadaKernel"
              aria-label="X"
              class="w-10 h-10 rounded-xl bg-[#202025] hover:bg-[#2c2c34] border border-[#32323c] hover:border-[#484856] flex items-center justify-center text-[#e5e2e1] hover:text-white transition-all"
            >
              <svg class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
              </svg>
            </a>
          </div>
        </div>
      </section>
    </div>
  `;

  const backBtn = container.querySelector("#btn-settings-back") as HTMLElement;
  const searchInput = container.querySelector("#settings-search-input") as HTMLInputElement | null;
  const searchClearBtn = container.querySelector("#btn-settings-search-clear") as HTMLButtonElement | null;
  const searchEmptyEl = container.querySelector("#settings-search-empty") as HTMLElement | null;
  const searchEmptyTextEl = container.querySelector("#settings-search-empty-text") as HTMLElement | null;
  const searchResetBtn = container.querySelector("#btn-settings-search-reset") as HTMLButtonElement | null;
  const sectionsListEl = container.querySelector("#settings-sections-list") as HTMLElement | null;

  const applySettingsSearch = (rawQuery: string) => {
    const query = rawQuery.trim().toLowerCase();
    const tokens = query ? query.split(/\s+/).filter(Boolean) : [];
    searchClearBtn?.classList.toggle("hidden", !rawQuery);

    const sections = sectionsListEl
      ? Array.from(sectionsListEl.children).filter(
          (el): el is HTMLElement => el.tagName === "SECTION"
        )
      : [];

    let visibleCount = 0;
    for (const sec of sections) {
      if (tokens.length === 0) {
        sec.classList.remove("hidden");
        visibleCount += 1;
        continue;
      }
      const haystack = `${sec.getAttribute("data-search-keywords") || ""} ${sec.textContent || ""}`.toLowerCase();
      const matched = tokens.every((t) => haystack.includes(t));
      sec.classList.toggle("hidden", !matched);
      if (matched) visibleCount += 1;
    }

    const noMatches = tokens.length > 0 && visibleCount === 0;
    searchEmptyEl?.classList.toggle("hidden", !noMatches);
    sectionsListEl?.classList.toggle("hidden", noMatches);
    if (noMatches && searchEmptyTextEl) {
      searchEmptyTextEl.textContent = `No settings found for "${rawQuery.trim()}".`;
    }
  };

  searchInput?.addEventListener("input", () => {
    applySettingsSearch(searchInput.value);
  });

  searchInput?.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      if (searchInput.value) {
        searchInput.value = "";
        applySettingsSearch("");
      } else {
        searchInput.blur();
      }
    }
  });

  const resetSettingsSearch = (focusInput = false) => {
    if (searchInput) {
      searchInput.value = "";
      if (focusInput) searchInput.focus();
    }
    applySettingsSearch("");
  };

  searchClearBtn?.addEventListener("click", () => resetSettingsSearch(true));
  searchResetBtn?.addEventListener("click", () => resetSettingsSearch(true));

  document.addEventListener("keydown", (e) => {
    if (!isVisibleState || !searchInput) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
      e.preventDefault();
      searchInput.focus();
      searchInput.select();
      return;
    }
    if (
      e.key === "/" &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      !(document.activeElement instanceof HTMLInputElement) &&
      !(document.activeElement instanceof HTMLTextAreaElement)
    ) {
      e.preventDefault();
      searchInput.focus();
    }
  });
  const clearCacheBtn = container.querySelector("#btn-settings-clear-cache") as HTMLButtonElement;
  const clearCacheLabel = container.querySelector("#btn-settings-clear-cache-label") as HTMLElement;
  const cacheSizeEl = container.querySelector("#settings-page-cache-size") as HTMLElement;
  const cacheCategoriesEl = container.querySelector("#settings-cache-categories") as HTMLElement;
  const cacheFeedback = container.querySelector("#settings-cache-feedback") as HTMLElement;
  const cacheNote = container.querySelector("#settings-cache-note") as HTMLElement;
  const engineListEl = container.querySelector("#settings-page-engine-list") as HTMLElement;

  // History Settings Elements
  const historyEnabledInput = container.querySelector("#settings-history-enabled") as HTMLInputElement | null;
  const disableForbiddenAnimInput = container.querySelector("#settings-disable-forbidden-anim") as HTMLInputElement | null;
  const forbiddenAnimLabel = container.querySelector("#settings-forbidden-anim-label") as HTMLElement | null;
  const btnForbiddenAnimations = container.querySelector("#btn-settings-forbidden-animations") as HTMLButtonElement | null;
  const themeLabel = container.querySelector("#settings-theme-label") as HTMLElement | null;
  const btnThemes = container.querySelector("#btn-settings-themes") as HTMLButtonElement | null;

  // Secure DNS Elements
  const dnsBadgeEl = container.querySelector("#settings-dns-badge") as HTMLElement | null;
  const dnsModeAutoInput = container.querySelector("#settings-dns-mode-auto") as HTMLInputElement | null;
  const dnsModeSecureInput = container.querySelector("#settings-dns-mode-secure") as HTMLInputElement | null;
  const dnsProviderPanelEl = container.querySelector("#settings-dns-provider-panel") as HTMLElement | null;
  const dnsProviderDropdown = container.querySelector("#settings-dns-provider-dropdown") as HTMLElement | null;
  const dnsProviderBtn = container.querySelector("#settings-dns-provider-btn") as HTMLButtonElement | null;
  const dnsProviderLabel = container.querySelector("#settings-dns-provider-label") as HTMLElement | null;
  const dnsProviderMenu = container.querySelector("#settings-dns-provider-menu") as HTMLElement | null;
  const dnsEndpointRow = container.querySelector("#settings-dns-endpoint-row") as HTMLElement | null;
  const dnsEndpointUrlEl = container.querySelector("#settings-dns-endpoint-url") as HTMLElement | null;
  const dnsCustomWrap = container.querySelector("#settings-dns-custom-wrap") as HTMLElement | null;
  const dnsCustomInput = container.querySelector("#settings-dns-custom-input") as HTMLInputElement | null;
  const btnDnsCustomSave = container.querySelector("#btn-settings-dns-custom-save") as HTMLButtonElement | null;
  const btnDnsTest = container.querySelector("#btn-settings-dns-test") as HTMLButtonElement | null;
  const dnsStatusEl = container.querySelector("#settings-dns-status") as HTMLElement | null;
  const emptyDomainInput = container.querySelector("#settings-empty-domain") as HTMLInputElement | null;
  const historyRetentionDropdown = container.querySelector("#settings-history-retention-dropdown") as HTMLElement | null;
  const historyRetentionBtn = container.querySelector("#settings-history-retention-btn") as HTMLButtonElement | null;
  const historyRetentionLabel = container.querySelector("#settings-history-retention-label") as HTMLElement | null;
  const historyRetentionMenu = container.querySelector("#settings-history-retention-menu") as HTMLElement | null;
  const btnViewHistory = container.querySelector("#btn-settings-view-history") as HTMLButtonElement | null;
  const historyRangeDropdown = container.querySelector("#settings-history-range-dropdown") as HTMLElement | null;
  const historyRangeBtn = container.querySelector("#settings-history-range-btn") as HTMLButtonElement | null;
  const historyRangeLabel = container.querySelector("#settings-history-range-label") as HTMLElement | null;
  const historyRangeMenu = container.querySelector("#settings-history-range-menu") as HTMLElement | null;
  const btnClearHistory = container.querySelector("#btn-settings-clear-history") as HTMLButtonElement | null;
  const clearHistoryIcon = container.querySelector("#settings-clear-history-icon") as HTMLElement | null;
  const clearHistoryText = container.querySelector("#settings-clear-history-text") as HTMLElement | null;

  // Local Wallpaper Elements
  const wallpaperPathEl = container.querySelector("#settings-wallpaper-path") as HTMLElement;
  const wallpaperCountEl = container.querySelector("#settings-wallpaper-count") as HTMLElement;
  const btnSelectWallpaperDir = container.querySelector("#btn-settings-select-wallpaper-dir") as HTMLButtonElement;
  const btnClearWallpaperDir = container.querySelector("#btn-settings-clear-wallpaper-dir") as HTMLButtonElement;
  const uiScaleDropdown = container.querySelector("#settings-ui-scale-dropdown") as HTMLElement;
  const uiScaleBtn = container.querySelector("#settings-ui-scale-btn") as HTMLButtonElement;
  const uiScaleLabel = container.querySelector("#settings-ui-scale-label") as HTMLElement;
  const uiScaleMenu = container.querySelector("#settings-ui-scale-menu") as HTMLElement;

  const wallpaperOrderDropdown = container.querySelector("#settings-wallpaper-order-dropdown") as HTMLElement;
  const wallpaperOrderBtn = container.querySelector("#settings-wallpaper-order-btn") as HTMLButtonElement;
  const wallpaperOrderLabel = container.querySelector("#settings-wallpaper-order-label") as HTMLElement;
  const wallpaperOrderMenu = container.querySelector("#settings-wallpaper-order-menu") as HTMLElement;
  const wallpaperIntervalDropdown = container.querySelector("#settings-wallpaper-interval-dropdown") as HTMLElement;
  const wallpaperIntervalBtn = container.querySelector("#settings-wallpaper-interval-btn") as HTMLButtonElement;
  const wallpaperIntervalLabel = container.querySelector("#settings-wallpaper-interval-label") as HTMLElement;
  const wallpaperIntervalMenu = container.querySelector("#settings-wallpaper-interval-menu") as HTMLElement;
  const wallpaperTransparencyInput = container.querySelector("#settings-wallpaper-transparency") as HTMLInputElement;
  const wallpaperTransparencyValueEl = container.querySelector("#settings-wallpaper-transparency-value") as HTMLElement;

  // Download Settings Elements
  const downloadPathEl = container.querySelector("#settings-download-path") as HTMLElement;
  const btnOpenDownloadDir = container.querySelector("#btn-settings-open-download-dir") as HTMLButtonElement;
  const btnChangeDownloadDir = container.querySelector("#btn-settings-change-download-dir") as HTMLButtonElement;
  const optOpenCompleteInput = container.querySelector("#settings-opt-open-complete") as HTMLInputElement;
  const dlTimeoutButtons = Array.from(container.querySelectorAll<HTMLButtonElement>(".dl-timeout-btn"));

  function setupDropdown<T extends string | number>(opts: {
    dropdown: HTMLElement | null;
    btn: HTMLButtonElement | null;
    labelEl: HTMLElement | null;
    menu: HTMLElement | null;
    optSelector: string;
    attrName: string;
    checkClass: string;
    labels: Record<string, string>;
    fallbackKey: T;
    parseVal: (raw: string | null) => T;
    onSelect: (val: T) => void | Promise<void>;
  }) {
    const render = (val: T) => {
      const key = String(val) in opts.labels ? String(val) : String(opts.fallbackKey);
      if (opts.labelEl) opts.labelEl.textContent = opts.labels[key];
      opts.menu?.querySelectorAll(opts.optSelector).forEach((optEl) => {
        const isActive = String(opts.parseVal(optEl.getAttribute(opts.attrName))) === key;
        optEl.className = `${opts.optSelector.slice(1)} w-full px-3 py-2 text-left text-xs flex items-center justify-between cursor-pointer transition-colors ${
          isActive
            ? "bg-[#f85e2a]/15 text-[#ffb59e] font-semibold"
            : "text-[#e5e2e1] hover:bg-[#2e2e36]"
        }`;
        const existingCheck = optEl.querySelector(`.${opts.checkClass}`);
        if (isActive && !existingCheck) {
          const icon = document.createElement("span");
          icon.className = `${opts.checkClass} material-symbols-outlined text-sm text-[#f85e2a]`;
          icon.textContent = "check";
          optEl.appendChild(icon);
        } else if (!isActive && existingCheck) {
          existingCheck.remove();
        }
      });
    };

    opts.btn?.addEventListener("click", (e) => {
      e.stopPropagation();
      const isHidden = opts.menu?.classList.contains("hidden");
      opts.menu?.classList.toggle("hidden", !isHidden);
      opts.btn?.setAttribute("aria-expanded", String(isHidden));
    });

    opts.menu?.querySelectorAll(opts.optSelector).forEach((optEl) => {
      optEl.addEventListener("click", async () => {
        const val = opts.parseVal(optEl.getAttribute(opts.attrName));
        opts.menu?.classList.add("hidden");
        opts.btn?.setAttribute("aria-expanded", "false");
        render(val);
        await opts.onSelect(val);
      });
    });

    document.addEventListener("click", (e) => {
      if (opts.dropdown && !opts.dropdown.contains(e.target as Node)) {
        opts.menu?.classList.add("hidden");
        opts.btn?.setAttribute("aria-expanded", "false");
      }
    });

    return render;
  }

  const renderUiScale = setupDropdown<number>({
    dropdown: uiScaleDropdown,
    btn: uiScaleBtn,
    labelEl: uiScaleLabel,
    menu: uiScaleMenu,
    optSelector: ".ui-scale-opt",
    attrName: "data-scale",
    checkClass: "ui-scale-check",
    labels: {
      "75": "75%",
      "80": "80%",
      "90": "90%",
      "100": "100% (Default)",
      "110": "110%",
      "125": "125%",
      "150": "150%",
    },
    fallbackKey: 100,
    parseVal: (raw) => Number(raw) || 100,
    onSelect: async (scale) => {
      config.ui_scale = scale;
      await ipc.updateAppConfig(config);
      onConfigUpdated(config);
    },
  });
  renderUiScale(config.ui_scale ?? 100);

  function renderThemeSetting() {
    if (themeLabel) {
      themeLabel.textContent = getYoonSpaceThemeOption(config.theme).name;
    }
  }
  renderThemeSetting();

  // Secure DNS (DoH) State & Helpers
  const DNS_PROVIDER_LABELS: Record<SecureDnsProviderId, string> = {
    cloudflare: "Cloudflare (1.1.1.1)",
    google: "Google (Public DNS)",
    nextdns: "NextDNS",
    opendns: "OpenDNS",
    cleanbrowsing: "CleanBrowsing (Family)",
    wikimedia: "Wikimedia",
    adguard: "AdGuard DNS",
    custom: "Custom",
  };

  const DNS_PROVIDER_URLS: Record<Exclude<SecureDnsProviderId, "custom">, string> = {
    cloudflare: "https://chrome.cloudflare-dns.com/dns-query",
    google: "https://dns.google/dns-query",
    nextdns: "https://dns.nextdns.io/dns-query",
    opendns: "https://doh.opendns.com/dns-query",
    cleanbrowsing: "https://doh.cleanbrowsing.org/doh/family-filter/",
    wikimedia: "https://wikimedia-dns.org/dns-query",
    adguard: "https://dns.adguard-dns.com/dns-query",
  };

  const ensureDnsConfig = () => {
    if (!config.dns_settings) {
      config.dns_settings = {
        mode: "automatic",
        provider: "cloudflare",
        custom_templates: "",
      };
    }
    if (config.dns_settings.mode !== "secure") {
      config.dns_settings.mode = "automatic";
    }
    if (!(config.dns_settings.provider in DNS_PROVIDER_LABELS)) {
      config.dns_settings.provider = "cloudflare";
    }
    return config.dns_settings;
  };

  const showDnsStatus = (text: string, tone: "ok" | "error" | "info") => {
    if (!dnsStatusEl) return;
    if (!text) {
      dnsStatusEl.classList.add("hidden");
      dnsStatusEl.textContent = "";
      return;
    }
    dnsStatusEl.classList.remove("hidden", "text-[#4ade80]", "text-[#f87171]", "text-[#ffb59e]");
    dnsStatusEl.classList.add(
      tone === "ok" ? "text-[#4ade80]" : tone === "error" ? "text-[#f87171]" : "text-[#ffb59e]"
    );
    dnsStatusEl.textContent = text;
  };

  const validateDohTemplatesClient = (raw: string): string | null => {
    const trimmed = raw.trim();
    if (!trimmed) return "Enter at least one HTTPS DoH URI template.";
    const tokens = trimmed.split(/\s+/).filter(Boolean);
    for (const token of tokens) {
      const stripped = token.replace(/\{[?&]dns\}/gi, "");
      if (/[{}]/.test(stripped)) {
        return `Unsupported template variable in "${token}". Only {?dns} is supported.`;
      }
      try {
        const u = new URL(stripped);
        if (u.protocol !== "https:" || !u.hostname) {
          return `Endpoint must be a valid https:// URL ("${token}").`;
        }
        if (u.username || u.password) {
          return `DoH URI must not include credentials ("${token}").`;
        }
      } catch {
        return `Invalid URL format: "${token}".`;
      }
    }
    return null;
  };

  const renderDnsProviderDropdown = setupDropdown<SecureDnsProviderId>({
    dropdown: dnsProviderDropdown,
    btn: dnsProviderBtn,
    labelEl: dnsProviderLabel,
    menu: dnsProviderMenu,
    optSelector: ".dns-provider-opt",
    attrName: "data-dns-provider",
    checkClass: "dns-provider-check",
    labels: DNS_PROVIDER_LABELS,
    fallbackKey: "cloudflare",
    parseVal: (raw) =>
      (raw && raw in DNS_PROVIDER_LABELS ? raw : "cloudflare") as SecureDnsProviderId,
    onSelect: async (provider) => {
      const dns = ensureDnsConfig();
      dns.provider = provider;
      dns.mode = "secure";
      showDnsStatus("", "info");
      renderDnsSettings();
      if (provider !== "custom" || !validateDohTemplatesClient(dns.custom_templates)) {
        await ipc.updateAppConfig(config);
        onConfigUpdated(config);
      } else {
        dnsCustomInput?.focus();
      }
    },
  });

  function renderDnsSettings() {
    const dns = ensureDnsConfig();
    const isSecure = dns.mode === "secure";
    const isCustom = dns.provider === "custom";

    if (dnsModeAutoInput) dnsModeAutoInput.checked = dns.mode === "automatic";
    if (dnsModeSecureInput) dnsModeSecureInput.checked = isSecure;

    if (dnsProviderPanelEl) {
      dnsProviderPanelEl.classList.toggle("opacity-45", !isSecure);
      dnsProviderPanelEl.classList.toggle("pointer-events-none", !isSecure);
    }

    renderDnsProviderDropdown(dns.provider);

    if (dnsEndpointRow) dnsEndpointRow.classList.toggle("hidden", isCustom);
    if (dnsEndpointUrlEl && !isCustom) {
      dnsEndpointUrlEl.textContent =
        DNS_PROVIDER_URLS[dns.provider as Exclude<SecureDnsProviderId, "custom">] ??
        DNS_PROVIDER_URLS.cloudflare;
    }

    if (dnsCustomWrap) {
      dnsCustomWrap.classList.toggle("hidden", !isCustom);
      dnsCustomWrap.classList.toggle("flex", isCustom);
    }
    if (dnsCustomInput && document.activeElement !== dnsCustomInput) {
      dnsCustomInput.value = dns.custom_templates || "";
    }

    if (dnsBadgeEl) {
      if (dns.mode === "automatic") {
        dnsBadgeEl.textContent = "Automatic";
      } else if (isCustom) {
        dnsBadgeEl.textContent = dns.custom_templates.trim() ? "Custom DoH" : "Custom (Pending)";
      } else {
        dnsBadgeEl.textContent = DNS_PROVIDER_LABELS[dns.provider] ?? "Cloudflare (1.1.1.1)";
      }
    }
  }
  renderDnsSettings();

  const renderWallpaperOrder = setupDropdown<WallpaperOrder>({
    dropdown: wallpaperOrderDropdown,
    btn: wallpaperOrderBtn,
    labelEl: wallpaperOrderLabel,
    menu: wallpaperOrderMenu,
    optSelector: ".wallpaper-order-opt",
    attrName: "data-order",
    checkClass: "order-check",
    labels: { a_z: "A-Z", z_a: "Z-A", randomized: "Randomized" },
    fallbackKey: "randomized",
    parseVal: (raw) => (raw === "a_z" || raw === "z_a" || raw === "randomized" ? raw : "randomized"),
    onSelect: async (order) => {
      if (!config.wallpaper_settings) {
        config.wallpaper_settings = { folder_path: "", transparency: 50, order };
      } else {
        config.wallpaper_settings.order = order;
      }
      await ipc.updateAppConfig(config);
      onConfigUpdated(config);
    },
  });

  const renderWallpaperInterval = setupDropdown<number>({
    dropdown: wallpaperIntervalDropdown,
    btn: wallpaperIntervalBtn,
    labelEl: wallpaperIntervalLabel,
    menu: wallpaperIntervalMenu,
    optSelector: ".wallpaper-interval-opt",
    attrName: "data-interval",
    checkClass: "interval-check",
    labels: { "60": "1 minute", "300": "5 minutes", "1800": "30 minutes", "3600": "1 hour" },
    fallbackKey: 300,
    parseVal: (raw) => Number(raw) || 0,
    onSelect: async (secs) => {
      if (!config.wallpaper_settings) {
        config.wallpaper_settings = {
          folder_path: "",
          transparency: 50,
          order: "randomized",
          change_interval_secs: secs,
        };
      } else {
        config.wallpaper_settings.change_interval_secs = secs;
      }
      await ipc.updateAppConfig(config);
      onConfigUpdated(config);
    },
  });

  const renderHistoryRetention = setupDropdown<number>({
    dropdown: historyRetentionDropdown,
    btn: historyRetentionBtn,
    labelEl: historyRetentionLabel,
    menu: historyRetentionMenu,
    optSelector: ".history-retention-opt",
    attrName: "data-days",
    checkClass: "retention-check",
    labels: { "0": "Forever (Keep all)", "90": "90 Days", "30": "30 Days", "7": "7 Days", "1": "1 Day" },
    fallbackKey: 90,
    parseVal: (raw) => Number(raw) || 0,
    onSelect: async (days) => {
      if (!config.history_settings) {
        config.history_settings = { enabled: true, retention_days: days, max_entries: 10000 };
      } else {
        config.history_settings.retention_days = days;
      }
      await ipc.updateAppConfig(config);
      onConfigUpdated(config);
    },
  });

  let selectedClearRange: HistoryTimeRange = "all";

  const renderClearHistoryRange = setupDropdown<HistoryTimeRange>({
    dropdown: historyRangeDropdown,
    btn: historyRangeBtn,
    labelEl: historyRangeLabel,
    menu: historyRangeMenu,
    optSelector: ".history-range-opt",
    attrName: "data-range",
    checkClass: "range-check",
    labels: {
      hour: "Last hour",
      day: "Last 24 hours",
      week: "Last 7 days",
      month: "Last 4 weeks",
      all: "All time",
    },
    fallbackKey: "all",
    parseVal: (raw) => (raw || "all") as HistoryTimeRange,
    onSelect: (range) => {
      selectedClearRange = range;
    },
  });

  async function renderWallpaperSettings() {
    const ws = config.wallpaper_settings ?? {
      folder_path: "",
      transparency: 50,
      order: "randomized" as WallpaperOrder,
      change_interval_secs: 0,
    };
    const folder = ws.folder_path?.trim() || "";
    const transparency = Math.max(0, Math.min(100, Math.round(ws.transparency ?? 50)));
    const order: WallpaperOrder =
      ws.order === "a_z" || ws.order === "z_a" || ws.order === "randomized"
        ? ws.order
        : "randomized";
    const intervalSecs = typeof ws.change_interval_secs === "number" ? ws.change_interval_secs : 300;

    renderWallpaperOrder(order);
    renderWallpaperInterval(intervalSecs);
    if (wallpaperTransparencyInput) {
      wallpaperTransparencyInput.value = String(transparency);
    }
    if (wallpaperTransparencyValueEl) {
      wallpaperTransparencyValueEl.textContent = `${transparency}%`;
    }

    if (folder) {
      wallpaperPathEl.textContent = folder;
      wallpaperPathEl.title = folder;
      btnClearWallpaperDir.classList.remove("hidden");
      try {
        const images = await ipc.listWallpaperImages(folder);
        wallpaperCountEl.textContent =
          images.length === 1 ? "1 image found" : `${images.length} images found`;
        wallpaperCountEl.classList.remove("hidden");
      } catch {
        wallpaperCountEl.classList.add("hidden");
      }
    } else {
      wallpaperPathEl.textContent = "No folder selected";
      wallpaperPathEl.title = "";
      btnClearWallpaperDir.classList.add("hidden");
      wallpaperCountEl.classList.add("hidden");
    }
  }

  void ipc.listen<{ folderPath?: string; images?: string[] }>(
    "wallpaper-dir-changed",
    (event) => {
      const folder = config.wallpaper_settings?.folder_path?.trim() || "";
      if (!folder || event.payload?.folderPath !== folder) return;
      const count = Array.isArray(event.payload.images) ? event.payload.images.length : 0;
      wallpaperCountEl.textContent = count === 1 ? "1 image found" : `${count} images found`;
      wallpaperCountEl.classList.remove("hidden");
    }
  );

  function renderDownloadSettings() {
    const ds = config.download_settings;
    if (downloadPathEl) {
      downloadPathEl.textContent = ds?.download_dir || "~/Downloads";
      downloadPathEl.title = ds?.download_dir || "";
    }
    if (optOpenCompleteInput) {
      optOpenCompleteInput.checked = Boolean(ds?.open_folder_on_complete);
    }
    const currentTimeout = ds?.notification_timeout_secs ?? 5;
    dlTimeoutButtons.forEach((btn) => {
      const val = Number(btn.getAttribute("data-dl-timeout"));
      const isSelected = val === currentTimeout;
      btn.classList.toggle("bg-[#f85e2a]", isSelected);
      btn.classList.toggle("text-white", isSelected);
      btn.classList.toggle("shadow-sm", isSelected);
      btn.classList.toggle("text-neutral-400", !isSelected);
    });
  }

  function renderHistorySettings() {
    if (historyEnabledInput) {
      historyEnabledInput.checked = config.history_settings?.enabled ?? true;
    }
    if (disableForbiddenAnimInput) {
      disableForbiddenAnimInput.checked = Boolean(config.disable_forbidden_animation);
    }
    if (forbiddenAnimLabel) {
      const styleId = resolveForbiddenAnimationStyle(config);
      const entry = FORBIDDEN_ANIMATIONS.find((item) => item.id === styleId);
      forbiddenAnimLabel.textContent = entry?.name ?? "Default";
    }
    if (emptyDomainInput) {
      emptyDomainInput.checked = config.empty_domain ?? true;
    }
    renderHistoryRetention(config.history_settings?.retention_days ?? 90);
    renderClearHistoryRange(selectedClearRange);
  }

  function renderSearchEngines() {
    engineListEl.innerHTML = "";
    config.search_engines.forEach((engine) => {
      const isSelected = engine.id === currentEngineId;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `flex items-center justify-between p-3 rounded-xl border text-left text-xs transition-all cursor-pointer ${
        isSelected
          ? "border-[#f85e2a] bg-[#f85e2a]/15 text-[#ffb59e] font-semibold shadow-sm"
          : "border-[#2e2e34] bg-[#222227] hover:bg-[#28282e] text-[#e5e2e1]"
      }`;

      const nameSpan = document.createElement("span");
      nameSpan.className = "font-medium truncate";
      nameSpan.textContent = engine.name;
      btn.appendChild(nameSpan);

      if (isSelected) {
        const checkIcon = document.createElement("span");
        checkIcon.className = "material-symbols-outlined text-[#f85e2a] text-base shrink-0 ml-2";
        checkIcon.textContent = "check_circle";
        btn.appendChild(checkIcon);
      }

      btn.addEventListener("click", async () => {
        currentEngineId = engine.id;
        config.active_search_engine = engine.id;
        try {
          await ipc.updateAppConfig(config);
          onConfigUpdated(config);
        } catch (e) {
          console.error("Failed to save search engine setting:", e);
        }
        renderSearchEngines();
      });
      engineListEl.appendChild(btn);
    });
  }

  const CATEGORY_COLORS: Record<string, string> = {
    http_cache: "#f85e2a",
    site_data: "#60a5fa",
    cookies: "#f59e0b",
    favicons: "#34d399",
    yoonspace_data: "#a78bfa",
  };

  function renderCacheInfo(info: CacheInfo) {
    cacheSizeEl.textContent = info.formatted_size;

    cacheCategoriesEl.innerHTML = "";
    const categories: StorageCategoryInfo[] = info.categories || [];
    categories.forEach((cat) => {
      const color = CATEGORY_COLORS[cat.id] || "#a09e9d";
      const row = document.createElement("div");
      row.className = "py-3 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3";

      const left = document.createElement("div");
      left.className = "flex flex-col gap-0.5 min-w-0";
      left.innerHTML = `
        <div class="flex items-center gap-2">
          <span class="w-2 h-2 rounded-full shrink-0" style="background-color: ${color}"></span>
          <span class="text-xs font-semibold text-[#e5e2e1] truncate">${cat.label}</span>
        </div>
        <p class="text-[11px] text-[#8e8d91] pl-4 leading-relaxed">${cat.description}</p>
      `;

      const right = document.createElement("div");
      right.className = "flex items-center gap-2.5 shrink-0 pl-4 sm:pl-0";

      const sizeBadge = document.createElement("span");
      sizeBadge.className = "text-xs font-mono font-bold text-[#ffb59e] min-w-[64px] text-right";
      sizeBadge.textContent = cat.formatted_size;
      right.appendChild(sizeBadge);

      if (cat.clearable) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className =
          "px-2.5 py-1 rounded-lg bg-[#222227] hover:bg-[#93000a]/40 text-[#e2bfb4] hover:text-[#ffb4ab] border border-[#32323a] hover:border-[#ff5449] text-[11px] font-medium transition-all cursor-pointer disabled:opacity-50";
        btn.textContent =
          cat.id === "http_cache"
            ? "Clear Cache"
            : cat.id === "site_data"
              ? "Clear Site Data"
              : cat.id === "cookies"
                ? "Clear Cookies"
                : cat.id === "yoonspace_data"
                  ? "Reset Data"
                  : "Clear Icons";
        btn.disabled = cat.size_bytes === 0;
        btn.addEventListener("click", () => {
          if (
            cat.id === "site_data" &&
            !confirm("Clear all Site Data (IndexedDB, LocalStorage, Service Workers)? Offline web app state will be reset.")
          ) {
            return;
          }
          if (
            cat.id === "cookies" &&
            !confirm("Clear all persistent cookies? You will be logged out of active website accounts.")
          ) {
            return;
          }
          if (
            cat.id === "yoonspace_data" &&
            !confirm("Reset all YoonSpace settings, bookmarks, history, site permissions, and YoonShield cache to defaults?")
          ) {
            return;
          }
          handleClearCache(cat.id as CacheClearScope, btn);
        });
        right.appendChild(btn);
      } else {
        const badge = document.createElement("span");
        badge.className =
          "px-2 py-1 rounded-lg bg-[#202025] text-[#76757a] border border-[#2c2c34] text-[10px] font-medium";
        badge.textContent = "Managed";
        right.appendChild(badge);
      }

      row.appendChild(left);
      row.appendChild(right);
      cacheCategoriesEl.appendChild(row);
    });
  }

  async function refreshCacheSize() {
    try {
      cacheSizeEl.textContent = "Calculating...";
      const info = await ipc.getCacheInfo();
      renderCacheInfo(info);
    } catch {
      cacheSizeEl.textContent = "0 B";
    }
  }

  async function handleClearCache(scope: CacheClearScope = "all", triggerBtn?: HTMLButtonElement) {
    if (scope === "all") {
      if (
        !confirm(
          "Reset everything? This will clear all cache, site storage, cookies (logging you out of all websites), favicons, YoonSpace settings, bookmarks, history, and permissions."
        )
      ) {
        return;
      }
    }
    clearCacheBtn.disabled = true;
    if (triggerBtn) triggerBtn.disabled = true;
    if (scope === "all") {
      clearCacheLabel.textContent = "Clearing...";
    }
    cacheNote.classList.add("hidden");
    cacheFeedback.classList.remove("hidden");
    cacheFeedback.innerHTML = `
      <span class="material-symbols-outlined text-sm text-[#f85e2a] animate-spin">refresh</span>
      <span class="text-[#ffb59e]">Purging ${scope === "all" ? "all YoonSpace data & cache" : scope.replace("_", " ")}...</span>
    `;

    // Allow browser frame paint so spinner and text update immediately
    await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));

    try {
      const res = await ipc.clearBrowserCache(scope);
      renderCacheInfo(res);
      if (scope === "yoonspace_data" || scope === "all") {
        try {
          localStorage.clear();
        } catch {}
        window.location.reload();
        return;
      }
      cacheFeedback.innerHTML = `
        <span class="material-symbols-outlined text-sm text-[#71d98d]">done_all</span>
        <span class="text-[#71d98d] font-semibold">Cleared successfully!</span>
      `;
      setTimeout(() => {
        cacheFeedback.classList.add("hidden");
        cacheFeedback.innerHTML = "";
        cacheNote.classList.remove("hidden");
      }, 3000);
    } catch (e) {
      console.error("Failed to clear cache:", e);
      cacheFeedback.innerHTML = `
        <span class="material-symbols-outlined text-sm text-[#ff5449]">error</span>
        <span class="text-[#ff5449]">Error clearing cache</span>
      `;
    } finally {
      clearCacheBtn.disabled = false;
      if (triggerBtn) triggerBtn.disabled = false;
      clearCacheLabel.textContent = "Clear All";
    }
  }

  async function refreshVault() {
    await refreshCacheSize();
  }

  clearCacheBtn.addEventListener("click", () => handleClearCache("all"));
  backBtn.addEventListener("click", onBack);

  // Local Wallpaper Event Listeners
  btnSelectWallpaperDir?.addEventListener("click", async () => {
    const chosen = await ipc.selectWallpaperDir();
    if (chosen) {
      if (!config.wallpaper_settings) {
        config.wallpaper_settings = {
          folder_path: chosen,
          transparency: 50,
        };
      } else {
        config.wallpaper_settings.folder_path = chosen;
      }
      await renderWallpaperSettings();
      await ipc.updateAppConfig(config);
      onConfigUpdated(config);
    }
  });

  btnClearWallpaperDir?.addEventListener("click", async () => {
    if (!config.wallpaper_settings) {
      config.wallpaper_settings = { folder_path: "", transparency: 50 };
    } else {
      config.wallpaper_settings.folder_path = "";
    }
    await renderWallpaperSettings();
    await ipc.updateAppConfig(config);
    onConfigUpdated(config);
  });

  wallpaperTransparencyInput?.addEventListener("input", () => {
    const val = Math.max(0, Math.min(100, Number(wallpaperTransparencyInput.value) || 0));
    if (wallpaperTransparencyValueEl) {
      wallpaperTransparencyValueEl.textContent = `${val}%`;
    }
    if (!config.wallpaper_settings) {
      config.wallpaper_settings = { folder_path: "", transparency: val };
    } else {
      config.wallpaper_settings.transparency = val;
    }
  });

  wallpaperTransparencyInput?.addEventListener("change", async () => {
    const val = Math.max(0, Math.min(100, Number(wallpaperTransparencyInput.value) || 0));
    if (!config.wallpaper_settings) {
      config.wallpaper_settings = { folder_path: "", transparency: val };
    } else {
      config.wallpaper_settings.transparency = val;
    }
    await ipc.updateAppConfig(config);
    onConfigUpdated(config);
  });

  // Download Settings Event Listeners
  btnOpenDownloadDir?.addEventListener("click", async () => {
    await ipc.openDownloadDir(config.download_settings?.download_dir);
  });

  btnChangeDownloadDir?.addEventListener("click", async () => {
    const chosen = await ipc.selectDownloadDir();
    if (chosen) {
      if (!config.download_settings) {
        config.download_settings = {
          download_dir: chosen,
          ask_where_to_save: false,
          open_folder_on_complete: false,
        };
      } else {
        config.download_settings.download_dir = chosen;
      }
      renderDownloadSettings();
      await ipc.updateAppConfig(config);
      onConfigUpdated(config);
    }
  });

  optOpenCompleteInput?.addEventListener("change", async () => {
    if (!config.download_settings) {
      config.download_settings = {
        download_dir: "~/Downloads",
        ask_where_to_save: false,
        open_folder_on_complete: optOpenCompleteInput.checked,
      };
    } else {
      config.download_settings.open_folder_on_complete = optOpenCompleteInput.checked;
    }
    await ipc.updateAppConfig(config);
    onConfigUpdated(config);
  });

  dlTimeoutButtons.forEach((btn) => {
    btn.addEventListener("click", async () => {
      const raw = Number(btn.getAttribute("data-dl-timeout"));
      const nextTimeout: 0 | 3 | 5 = raw === 0 ? 0 : raw === 3 ? 3 : 5;
      if (!config.download_settings) {
        config.download_settings = {
          download_dir: "~/Downloads",
          ask_where_to_save: false,
          open_folder_on_complete: false,
          notification_timeout_secs: nextTimeout,
        };
      } else {
        config.download_settings.notification_timeout_secs = nextTimeout;
      }
      renderDownloadSettings();
      await ipc.updateAppConfig(config);
      onConfigUpdated(config);
    });
  });

  // Forbidden Mode Settings
  disableForbiddenAnimInput?.addEventListener("change", async () => {
    config.disable_forbidden_animation = disableForbiddenAnimInput.checked;
    await ipc.updateAppConfig(config);
    onConfigUpdated(config);
  });

  btnForbiddenAnimations?.addEventListener("click", () => {
    onOpenForbiddenAnimations?.();
  });

  btnThemes?.addEventListener("click", () => {
    onOpenThemes?.();
  });

  emptyDomainInput?.addEventListener("change", async () => {
    config.empty_domain = emptyDomainInput.checked;
    await ipc.updateAppConfig(config);
    onConfigUpdated(config);
  });

  // Secure DNS Event Listeners
  dnsModeAutoInput?.addEventListener("change", async () => {
    if (!dnsModeAutoInput.checked) return;
    const dns = ensureDnsConfig();
    dns.mode = "automatic";
    showDnsStatus("", "info");
    renderDnsSettings();
    await ipc.updateAppConfig(config);
    onConfigUpdated(config);
  });

  dnsModeSecureInput?.addEventListener("change", async () => {
    if (!dnsModeSecureInput.checked) return;
    const dns = ensureDnsConfig();
    dns.mode = "secure";
    showDnsStatus("", "info");
    renderDnsSettings();
    if (dns.provider !== "custom" || !validateDohTemplatesClient(dns.custom_templates)) {
      await ipc.updateAppConfig(config);
      onConfigUpdated(config);
    } else {
      dnsCustomInput?.focus();
    }
  });

  const saveCustomDnsTemplates = async () => {
    const dns = ensureDnsConfig();
    const raw = (dnsCustomInput?.value || "").trim();
    const err = validateDohTemplatesClient(raw);
    if (err) {
      showDnsStatus(err, "error");
      return;
    }
    dns.mode = "secure";
    dns.provider = "custom";
    dns.custom_templates = raw;
    renderDnsSettings();
    await ipc.updateAppConfig(config);
    onConfigUpdated(config);
    showDnsStatus("Custom DoH server saved and applied.", "ok");
  };

  btnDnsCustomSave?.addEventListener("click", () => {
    void saveCustomDnsTemplates();
  });

  dnsCustomInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      void saveCustomDnsTemplates();
    }
  });

  btnDnsTest?.addEventListener("click", async () => {
    const dns = ensureDnsConfig();
    const target =
      dns.provider === "custom"
        ? (dnsCustomInput?.value || dns.custom_templates || "").trim()
        : DNS_PROVIDER_URLS[dns.provider as Exclude<SecureDnsProviderId, "custom">];
    const err = validateDohTemplatesClient(target);
    if (err) {
      showDnsStatus(err, "error");
      return;
    }
    btnDnsTest.disabled = true;
    showDnsStatus("Testing DoH server...", "info");
    try {
      const res = await ipc.testDnsServer(target);
      if (res.ok) {
        showDnsStatus(`Connected · ${res.latency_ms ?? 1} ms`, "ok");
      } else {
        showDnsStatus(`Test failed: ${res.error || "Unable to reach DoH server."}`, "error");
      }
    } finally {
      btnDnsTest.disabled = false;
    }
  });

  // History Settings Event Listeners
  historyEnabledInput?.addEventListener("change", async () => {
    if (!config.history_settings) {
      config.history_settings = {
        enabled: historyEnabledInput.checked,
        retention_days: 90,
        max_entries: 10000,
      };
    } else {
      config.history_settings.enabled = historyEnabledInput.checked;
    }
    await ipc.updateAppConfig(config);
    onConfigUpdated(config);
  });

  btnViewHistory?.addEventListener("click", () => {
    onOpenHistory?.();
  });

  btnClearHistory?.addEventListener("click", async () => {
    const range = selectedClearRange;
    if (btnClearHistory) btnClearHistory.disabled = true;
    if (clearHistoryIcon) clearHistoryIcon.textContent = "hourglass_empty";
    if (clearHistoryText) clearHistoryText.textContent = "Clearing...";

    try {
      await ipc.clearHistory(range);
      if (clearHistoryIcon) clearHistoryIcon.textContent = "check";
      if (clearHistoryText) clearHistoryText.textContent = "Cleared!";
      await refreshCacheSize();
    } catch (e) {
      console.warn("Failed to clear history:", e);
    } finally {
      setTimeout(() => {
        if (btnClearHistory) btnClearHistory.disabled = false;
        if (clearHistoryIcon) clearHistoryIcon.textContent = "delete_sweep";
        if (clearHistoryText) clearHistoryText.textContent = "Clear History";
      }, 1500);
    }
  });

  // Pre-populate Settings sections in the background shortly after startup
  // so opening Settings the first time has zero layout/text shift.
  window.setTimeout(() => {
    renderSearchEngines();
    renderDownloadSettings();
    renderHistorySettings();
    renderThemeSetting();
    renderDnsSettings();
    if (cachedIsDefaultBrowser !== null) {
      applyDefaultBrowserUI(cachedIsDefaultBrowser);
    }
    void renderWallpaperSettings();
    void refreshCacheSize();
    void refreshVault();
  }, 250);

  let hideTimer: number | null = null;
  let refreshTimer: number | null = null;
  let isVisibleState = false;

  const defaultBrowserStatusEl = container.querySelector("#settings-default-browser-status") as HTMLElement | null;
  const setDefaultBrowserBtn = container.querySelector("#btn-settings-set-default-browser") as HTMLButtonElement | null;
  let cachedIsDefaultBrowser: boolean | null = null;

  function applyDefaultBrowserUI(isDef: boolean) {
    if (!defaultBrowserStatusEl || !setDefaultBrowserBtn) return;
    if (isDef) {
      defaultBrowserStatusEl.textContent = "YoonSpace is currently your default browser";
      setDefaultBrowserBtn.innerHTML = `<span class="material-symbols-outlined text-base">check_circle</span>`;
      setDefaultBrowserBtn.title = "YoonSpace is currently your default browser";
      setDefaultBrowserBtn.disabled = true;
      setDefaultBrowserBtn.className = "w-9 h-9 text-emerald-400 flex items-center justify-center shrink-0";
    } else {
      defaultBrowserStatusEl.textContent = "Make YoonSpace your default browser to open links from VSCode and other apps.";
      setDefaultBrowserBtn.innerHTML = `<span class="material-symbols-outlined text-base">check_circle</span><span>Make YoonSpace as default browser</span>`;
      setDefaultBrowserBtn.disabled = false;
      setDefaultBrowserBtn.className = "px-3.5 py-2 rounded-xl bg-[#f85e2a] hover:bg-[#ff7d47] text-[#521300] hover:text-black font-semibold text-xs transition-all flex items-center gap-1.5 cursor-pointer shadow-sm shrink-0";
    }
  }

  async function refreshDefaultBrowser(force = false) {
    const isDef = await ipc.isDefaultBrowser();
    if (!force && cachedIsDefaultBrowser === isDef) return;
    cachedIsDefaultBrowser = isDef;
    applyDefaultBrowserUI(isDef);
  }

  // Prime default browser state in background so opening Settings has zero flicker
  void refreshDefaultBrowser(true);

  setDefaultBrowserBtn?.addEventListener("click", async () => {
    setDefaultBrowserBtn.disabled = true;
    await ipc.setDefaultBrowser();
    await refreshDefaultBrowser(true);
  });

  const extInstallForm = container.querySelector("#settings-ext-install-form") as HTMLFormElement | null;
  const extUrlInput = container.querySelector("#settings-ext-url-input") as HTMLInputElement | null;
  const extInstallBtn = container.querySelector("#btn-settings-ext-install") as HTMLButtonElement | null;
  const extLoadUnpackedBtn = container.querySelector("#btn-settings-load-unpacked") as HTMLButtonElement | null;
  const extStatusEl = container.querySelector("#settings-ext-status") as HTMLElement | null;
  const extListEl = container.querySelector("#settings-ext-list") as HTMLElement | null;

  function setExtStatus(msg: string, isError = false) {
    if (!extStatusEl) return;
    if (!msg) {
      extStatusEl.classList.add("hidden");
      extStatusEl.textContent = "";
      return;
    }
    extStatusEl.textContent = msg;
    extStatusEl.className = `text-xs font-medium ${isError ? "text-red-400" : "text-emerald-400"}`;
    extStatusEl.classList.remove("hidden");
  }

  async function refreshExtensions() {
    if (!extListEl) return;
    const items = await ipc.listExtensions();
    if (items.length === 0) {
      extListEl.innerHTML = `<div class="text-xs text-[#78655e] py-2">No extensions installed yet.</div>`;
      return;
    }

    extListEl.innerHTML = items
      .map(
        (ext) => `
        <div class="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#202025] border border-[#2c2c34]">
          <div class="flex items-center gap-3 min-w-0">
            ${
              ext.icon_data_url
                ? `<img src="${escapeHtml(ext.icon_data_url)}" alt="" class="w-8 h-8 rounded-lg object-contain bg-[#141416] p-1 shrink-0" />`
                : `<div class="w-8 h-8 rounded-lg bg-[#141416] flex items-center justify-center text-[#f85e2a] shrink-0"><span class="material-symbols-outlined text-[18px]">extension</span></div>`
            }
            <div class="min-w-0">
              <div class="flex items-center gap-2">
                <span class="text-xs font-semibold text-[#e5e2e1] truncate">${escapeHtml(ext.name)}</span>
                <span class="text-[10px] font-mono text-[#aa8a80] bg-[#141416] px-1.5 py-0.5 rounded">v${escapeHtml(ext.version)}</span>
                <span class="text-[10px] font-mono text-[#78655e] uppercase">${escapeHtml(ext.source)}</span>
              </div>
              ${
                ext.description
                  ? `<p class="text-[11px] text-[#a09e9d] truncate mt-0.5">${escapeHtml(ext.description)}</p>`
                  : ""
              }
            </div>
          </div>

          <div class="flex items-center gap-2 shrink-0">
            ${
              ext.has_popup || ext.has_options
                ? `<button type="button" data-ext-pin="${escapeHtml(ext.id)}" data-ext-pinned="${ext.pinned ? "1" : "0"}" title="${ext.pinned ? "Unpin from toolbar" : "Pin to toolbar"}" class="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${ext.pinned ? "bg-[#f85e2a]/15 text-[#f85e2a] hover:bg-[#f85e2a]/25" : "bg-[#25252b] text-[#78655e] hover:text-[#e5e2e1]"}"><span class="material-symbols-outlined text-[16px]">push_pin</span></button>`
                : ""
            }
            <label class="relative inline-flex items-center cursor-pointer">
              <input type="checkbox" data-ext-toggle="${escapeHtml(ext.id)}" class="sr-only peer" ${ext.enabled ? "checked" : ""}>
              <div class="w-9 h-5 bg-[#3a3a3e] peer-checked:bg-[#f85e2a] rounded-full transition-colors"></div>
              <div class="absolute left-0.5 top-0.5 w-4 h-4 bg-white rounded-full transition-transform peer-checked:translate-x-4 pointer-events-none"></div>
            </label>
            <button type="button" data-ext-remove="${escapeHtml(ext.id)}" title="Remove extension" class="w-7 h-7 rounded-lg bg-[#25252b] hover:bg-[#93000a]/50 text-[#aa8a80] hover:text-[#ffb4ab] flex items-center justify-center cursor-pointer transition-colors">
              <span class="material-symbols-outlined text-[16px]">delete</span>
            </button>
          </div>
        </div>
      `
      )
      .join("");

    extListEl.querySelectorAll("[data-ext-pin]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-ext-pin");
        const isPinned = btn.getAttribute("data-ext-pinned") === "1";
        if (!id) return;
        await ipc.setExtensionPinned(id, !isPinned);
        await refreshExtensions();
      });
    });

    extListEl.querySelectorAll("[data-ext-toggle]").forEach((chk) => {
      chk.addEventListener("change", async () => {
        const id = chk.getAttribute("data-ext-toggle");
        if (!id) return;
        await ipc.toggleExtension(id, (chk as HTMLInputElement).checked);
        await refreshExtensions();
      });
    });

    extListEl.querySelectorAll("[data-ext-remove]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-ext-remove");
        if (!id) return;
        await ipc.removeExtension(id);
        await refreshExtensions();
      });
    });
  }

  extInstallForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const val = extUrlInput?.value.trim() || "";
    if (!val) return;
    if (extInstallBtn) extInstallBtn.disabled = true;
    setExtStatus("Downloading & unpacking extension...");
    try {
      const installed = await ipc.installWebStoreExtension(val);
      if (extUrlInput) extUrlInput.value = "";
      setExtStatus(`Installed ${installed.name} (v${installed.version}).`);
      await refreshExtensions();
    } catch (err) {
      setExtStatus(String(err), true);
    } finally {
      if (extInstallBtn) extInstallBtn.disabled = false;
    }
  });

  extLoadUnpackedBtn?.addEventListener("click", async () => {
    setExtStatus("");
    try {
      const installed = await ipc.installUnpackedExtension();
      if (installed) {
        setExtStatus(`Loaded ${installed.name} (v${installed.version}).`);
        await refreshExtensions();
      }
    } catch (err) {
      setExtStatus(String(err), true);
    }
  });

  // ---------- Site Permissions & Extensions ----------
  const btnViewPermissions = container.querySelector("#btn-settings-view-permissions") as HTMLButtonElement | null;
  btnViewPermissions?.addEventListener("click", () => {
    onOpenSitePermissions?.();
  });

  const btnViewExtensions = container.querySelector("#btn-settings-view-extensions") as HTMLButtonElement | null;
  btnViewExtensions?.addEventListener("click", () => {
    onOpenExtensions?.();
  });

  function cancelTimers() {
    if (hideTimer !== null) {
      window.clearTimeout(hideTimer);
      hideTimer = null;
    }
    if (refreshTimer !== null) {
      window.clearTimeout(refreshTimer);
      refreshTimer = null;
    }
  }

  function show() {
    cancelTimers();
    isVisibleState = true;
    resetSettingsSearch(false);

    renderSearchEngines();
    renderDownloadSettings();
    renderHistorySettings();
    renderThemeSetting();
    renderDnsSettings();
    if (cachedIsDefaultBrowser !== null) {
      applyDefaultBrowserUI(cachedIsDefaultBrowser);
    }
    void renderWallpaperSettings();
    cacheFeedback.classList.add("hidden");
    cacheFeedback.innerHTML = "";
    cacheNote.classList.remove("hidden");

    container.classList.remove("hidden", "pointer-events-none", "opacity-100");
    container.classList.add("opacity-0");
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (!isVisibleState) return;
        container.classList.remove("opacity-0");
        container.classList.add("opacity-100");
      });
    });

    // Defer disk/IPC-heavy refreshes until the 150ms GPU-composited transition completes
    refreshTimer = window.setTimeout(() => {
      refreshTimer = null;
      if (!isVisibleState) return;
      void renderWallpaperSettings();
      void refreshCacheSize();
      void refreshVault();
      void refreshExtensions();
      void refreshDefaultBrowser();
      ipc
        .getAppConfig()
        .then((fresh) => {
          if (fresh && isVisibleState) {
            Object.assign(config, fresh);
            currentEngineId = fresh.active_search_engine;
            renderSearchEngines();
            renderDownloadSettings();
            renderHistorySettings();
            void renderWallpaperSettings();
          }
        })
        .catch(() => {});
    }, 160);
  }

  function hide(onHidden?: () => void, immediate = false) {
    cancelTimers();
    isVisibleState = false;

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
    refreshCacheSize,
    refreshVault,
  };
}
