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
import {
  SITE_PERMISSION_LABELS,
  type SitePermissionDecision,
  type SitePermissionsMap,
  type SitePermissionType,
} from "../types";
import { escapeHtml, renderSiteLogoHtml } from "../utils/html";

export interface SitePermissionsPageController {
  element: HTMLElement;
  show: () => void;
  hide: (onHidden?: () => void, immediate?: boolean) => void;
  isOpen: () => boolean;
  refresh: () => Promise<void>;
  destroy: () => void;
}

export function createSitePermissionsPage(
  onBack: () => void
): SitePermissionsPageController {
  const container = document.createElement("div");
  container.id = "site-permissions-page";
  container.className =
    "hidden w-full max-w-4xl mx-auto flex-1 flex flex-col py-8 px-6 text-[#e5e2e1] gap-6 select-none transition-opacity duration-200 ease-in-out opacity-0";

  let isVisibleState = false;
  let hideTimer: number | null = null;
  let permissionsMap: SitePermissionsMap = {};
  let searchQuery = "";

  container.innerHTML = `
    <!-- Page Header -->
    <div class="flex items-center justify-between pb-5 border-b border-[#26262b]">
      <div class="flex items-center gap-4">
        <button
          type="button"
          id="btn-permissions-back"
          class="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1c1c20] hover:bg-[#28282e] text-[#e2bfb4] hover:text-[#e5e2e1] border border-[#2e2e34] hover:border-[#42424b] text-xs font-semibold transition-all cursor-pointer shadow-sm group"
          title="Back to Settings"
        >
          <span class="material-symbols-outlined text-base group-hover:-translate-x-0.5 transition-transform">arrow_back</span>
          <span>Back</span>
        </button>

        <div class="h-6 w-px bg-[#26262b]"></div>

        <div class="flex items-center gap-2.5">
          <h1 class="text-2xl font-bold tracking-tight text-[#e5e2e1]">
            <span class="text-[#f85e2a]">Site</span> Permissions
          </h1>
        </div>
      </div>

      <div class="flex items-center gap-3">
        <button
          type="button"
          id="btn-permissions-reset-all"
          class="px-3.5 py-1.5 rounded-xl bg-[#25252b] hover:bg-[#93000a]/50 text-[#ffb4ab] border border-[#383842] hover:border-[#ff5449] text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
          title="Reset All Site Permissions"
        >
          <span class="material-symbols-outlined text-sm">restart_alt</span>
          <span>Reset All</span>
        </button>
      </div>
    </div>

    <!-- Search Bar Card -->
    <div class="bg-[#18181b] border border-[#28282e] rounded-2xl p-4 flex flex-col gap-3 shadow-sm">
      <div class="relative flex items-center">
        <span class="material-symbols-outlined absolute left-3.5 text-base text-[#76757a] pointer-events-none">search</span>
        <input
          type="text"
          id="permissions-search-input"
          placeholder="Filter sites by origin or permission..."
          autocomplete="off"
          spellcheck="false"
          class="w-full pl-10 pr-9 py-2.5 rounded-xl bg-[#202025] border border-[#2e2e36] focus:border-[#f85e2a] outline-none text-xs text-white placeholder-[#76757a] transition-colors selection:bg-[#f85e2a] selection:text-white"
        />
        <button
          type="button"
          id="btn-permissions-search-clear"
          class="hidden absolute right-3 w-5 h-5 rounded flex items-center justify-center text-neutral-400 hover:text-white cursor-pointer"
        >
          <span class="material-symbols-outlined text-sm">close</span>
        </button>
      </div>
      <div class="flex items-center justify-between text-[11px] text-[#8e8d91] px-1">
        <span>Default Policy: Ask Before Allowing</span>
        <span id="permissions-site-count" class="font-mono">0 sites</span>
      </div>
    </div>

    <!-- Site Permissions List -->
    <div id="site-permissions-page-list" class="flex flex-col gap-3 pb-8"></div>
  `;

  const backBtn = container.querySelector("#btn-permissions-back") as HTMLButtonElement;
  const resetAllBtn = container.querySelector("#btn-permissions-reset-all") as HTMLButtonElement;
  const searchInput = container.querySelector("#permissions-search-input") as HTMLInputElement;
  const searchClearBtn = container.querySelector("#btn-permissions-search-clear") as HTMLButtonElement;
  const siteCountEl = container.querySelector("#permissions-site-count") as HTMLElement;
  const listEl = container.querySelector("#site-permissions-page-list") as HTMLElement;

  function cancelTimers() {
    if (hideTimer !== null) {
      window.clearTimeout(hideTimer);
      hideTimer = null;
    }
  }

  function renderList() {
    const allOrigins = Object.keys(permissionsMap)
      .filter((o) => Object.keys(permissionsMap[o] || {}).length > 0)
      .sort();

    resetAllBtn.disabled = allOrigins.length === 0;
    resetAllBtn.classList.toggle("opacity-40", allOrigins.length === 0);
    resetAllBtn.classList.toggle("pointer-events-none", allOrigins.length === 0);

    const q = searchQuery.trim().toLowerCase();
    const filteredOrigins = q
      ? allOrigins.filter((origin) => {
          if (origin.toLowerCase().includes(q)) return true;
          const perms = permissionsMap[origin] || {};
          return Object.keys(perms).some((k) => {
            const label = SITE_PERMISSION_LABELS[k as SitePermissionType] || k;
            return label.toLowerCase().includes(q);
          });
        })
      : allOrigins;

    siteCountEl.textContent = `${filteredOrigins.length} site${filteredOrigins.length === 1 ? "" : "s"}`;

    if (filteredOrigins.length === 0) {
      const emptyMsg = allOrigins.length === 0
        ? "No custom site permissions saved yet."
        : "No sites match your filter.";
      listEl.innerHTML = `
        <div class="bg-[#18181b] border border-[#28282e] rounded-2xl p-10 flex flex-col items-center justify-center text-center gap-2.5 text-[#8e8d91]">
          <span class="material-symbols-outlined text-3xl text-[#f85e2a]/60">admin_panel_settings</span>
          <div class="text-xs">${escapeHtml(emptyMsg)}</div>
        </div>
      `;
      return;
    }

    listEl.innerHTML = filteredOrigins
      .map((origin) => {
        const perms = permissionsMap[origin] || {};
        const entries = Object.entries(perms) as Array<[SitePermissionType, "allow" | "block"]>;
        const rowsHtml = entries
          .map(([permKey, decision]) => {
            const label = SITE_PERMISSION_LABELS[permKey] || permKey;
            const isAllow = decision === "allow";
            return `
              <div class="flex items-center justify-between gap-3 py-2 px-3 rounded-xl bg-[#141418] border border-[#23232a]">
                <span class="text-xs text-[#d6d3d1]">${escapeHtml(label)}</span>
                <div class="flex items-center gap-1.5">
                  <button
                    type="button"
                    data-perm-origin="${escapeHtml(origin)}"
                    data-perm-key="${escapeHtml(permKey)}"
                    data-perm-decision="allow"
                    class="px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition-colors ${
                      isAllow
                        ? "bg-[#f85e2a]/20 text-[#ff9a76] border border-[#f85e2a]/40"
                        : "bg-[#202026] text-[#9c9a98] hover:text-white border border-transparent"
                    }"
                  >Allow</button>
                  <button
                    type="button"
                    data-perm-origin="${escapeHtml(origin)}"
                    data-perm-key="${escapeHtml(permKey)}"
                    data-perm-decision="block"
                    class="px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition-colors ${
                      !isAllow
                        ? "bg-red-500/20 text-red-300 border border-red-500/40"
                        : "bg-[#202026] text-[#9c9a98] hover:text-white border border-transparent"
                    }"
                  >Block</button>
                  <button
                    type="button"
                    data-perm-origin="${escapeHtml(origin)}"
                    data-perm-key="${escapeHtml(permKey)}"
                    data-perm-decision="ask"
                    title="Reset to Ask (Default)"
                    class="px-2 py-1 rounded-lg text-[11px] text-[#78757a] hover:text-[#e5e2e1] hover:bg-[#27272e] cursor-pointer transition-colors"
                  >Ask</button>
                </div>
              </div>
            `;
          })
          .join("");

        return `
          <div class="bg-[#18181b] border border-[#28282e] rounded-2xl p-4 flex flex-col gap-3 shadow-sm">
            <div class="flex items-center justify-between gap-3">
              <div class="flex items-center gap-2.5 min-w-0">
                ${renderSiteLogoHtml(origin, undefined, "w-7 h-7", "16px", "rounded-lg bg-[#222227] border-[#2e2e36]")}
                <span class="text-xs font-mono font-semibold text-[#e5e2e1] truncate">${escapeHtml(origin)}</span>
              </div>
              <button
                type="button"
                data-perm-reset-origin="${escapeHtml(origin)}"
                class="text-[11px] text-[#9c9a98] hover:text-[#e5e2e1] px-2.5 py-1 rounded-lg hover:bg-[#2a2a32] cursor-pointer transition-colors shrink-0"
              >Reset Site</button>
            </div>
            <div class="flex flex-col gap-2">
              ${rowsHtml}
            </div>
          </div>
        `;
      })
      .join("");

    listEl.querySelectorAll("[data-perm-origin]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const origin = btn.getAttribute("data-perm-origin");
        const permKey = btn.getAttribute("data-perm-key") as SitePermissionType | null;
        const decision = btn.getAttribute("data-perm-decision") as SitePermissionDecision | null;
        if (!origin || !permKey || !decision) return;
        const updated = await ipc.setSitePermission(origin, permKey, decision);
        permissionsMap = updated || {};
        renderList();
      });
    });

    listEl.querySelectorAll("[data-perm-reset-origin]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const origin = btn.getAttribute("data-perm-reset-origin");
        if (!origin) return;
        const updated = await ipc.clearSitePermissions(origin);
        permissionsMap = updated || {};
        renderList();
      });
    });
  }

  async function refresh(): Promise<void> {
    try {
      const map = await ipc.getSitePermissions();
      permissionsMap = map || {};
      renderList();
    } catch (e) {
      console.warn("Failed to refresh site permissions:", e);
    }
  }

  backBtn.addEventListener("click", () => {
    onBack();
  });

  resetAllBtn.addEventListener("click", async () => {
    const updated = await ipc.clearSitePermissions();
    permissionsMap = updated || {};
    renderList();
  });

  searchInput.addEventListener("input", () => {
    searchQuery = searchInput.value;
    searchClearBtn.classList.toggle("hidden", searchQuery.length === 0);
    renderList();
  });

  searchClearBtn.addEventListener("click", () => {
    searchInput.value = "";
    searchQuery = "";
    searchClearBtn.classList.add("hidden");
    renderList();
    searchInput.focus();
  });

  void ipc.listen<SitePermissionsMap>("site-permissions-changed", (ev) => {
    permissionsMap = ev.payload || {};
    if (isVisibleState) {
      renderList();
    }
  });

  function show(): void {
    cancelTimers();
    isVisibleState = true;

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
      container.remove();
    },
  };
}
