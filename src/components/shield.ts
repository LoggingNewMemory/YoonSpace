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
//
// ACKNOWLEDGEMENT & ATTRIBUTION:
// YoonSpace Shields adblocking engine is powered by Brave Software's
// open-source `adblock-rust` engine (Mozilla Public License 2.0).
// Reference repository: <https://github.com/brave/adblock-rust>
// Copyright (c) Brave Software Inc. All rights reserved.
// Filter syntax: EasyList, EasyPrivacy, and Brave Unbreak specifications.

import { ipc } from "../services/ipc";
import type { ShieldSourceInfo, TabBreakdown } from "../types";
import { escapeHtml } from "../utils/html";

export interface ShieldController {
  updateBreakdown: (breakdown: TabBreakdown) => void;
  setDomain: (domain: string) => void;
  setTabId: (tabId: string | null) => void;
  closePopover: () => void;
}

export function initShieldUI(
  shieldBtn: HTMLButtonElement,
  countBadge: HTMLElement,
  shieldIcon: HTMLElement,
  sidebar: HTMLElement,
  onToggle?: (isOpen: boolean) => void,
  onReload?: () => void
): ShieldController {
  let isShieldEnabled = true;
  let activeTabId: string | null = null;
  let currentBreakdown: TabBreakdown = { total: 0, trackers: 0, ads: 0, miners: 0 };

  const toggleInput = sidebar.querySelector("#shield-toggle-input") as HTMLInputElement | null;
  const optTrackers = sidebar.querySelector("#shield-opt-trackers") as HTMLInputElement | null;
  const optHttps = sidebar.querySelector("#shield-opt-https") as HTMLInputElement | null;
  const optSandbox = sidebar.querySelector("#shield-opt-sandbox") as HTMLInputElement | null;

  const statusBadge = sidebar.querySelector("#shield-status-badge") as HTMLElement | null;
  const optionsContainer = sidebar.querySelector("#shield-options-container") as HTMLElement | null;
  const closeBtn = sidebar.querySelector("#btn-close-shields") as HTMLButtonElement | null;

  const siteDomainEl = sidebar.querySelector("#shield-site-domain") as HTMLElement | null;
  const statCountEl = sidebar.querySelector("#shield-stat-count") as HTMLElement | null;
  const statTrackersEl = sidebar.querySelector("#shield-stat-trackers") as HTMLElement | null;
  const statAdsEl = sidebar.querySelector("#shield-stat-ads") as HTMLElement | null;
  const statMinersEl = sidebar.querySelector("#shield-stat-miners") as HTMLElement | null;
  const lastUpdatedEl = sidebar.querySelector("#shield-last-updated") as HTMLElement | null;
  const syncBtn = sidebar.querySelector("#btn-shield-sync") as HTMLButtonElement | null;
  const syncIcon = sidebar.querySelector("#shield-sync-icon") as HTMLElement | null;
  const syncLabel = sidebar.querySelector("#shield-sync-label") as HTMLElement | null;
  const syncStatusEl = sidebar.querySelector("#shield-sync-status") as HTMLElement | null;
  const sourcesToggleBtn = sidebar.querySelector("#btn-shield-sources-toggle") as HTMLButtonElement | null;
  const sourcesCountEl = sidebar.querySelector("#shield-sources-count") as HTMLElement | null;
  const sourcesChevron = sidebar.querySelector("#shield-sources-chevron") as HTMLElement | null;
  const sourcesDropdown = sidebar.querySelector("#shield-sources-dropdown") as HTMLElement | null;

  let isSyncing = false;
  let isSourcesOpen = false;

  function formatBytes(bytes: number): string {
    if (!bytes || bytes <= 0) return "";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function renderSources(sources?: ShieldSourceInfo[]) {
    const list = Array.isArray(sources) ? sources : [];
    const activeCount = list.filter((s) => s.cached || s.bundled).length;
    if (sourcesCountEl) {
      sourcesCountEl.textContent = `${activeCount}/${list.length}`;
    }
    if (!sourcesDropdown) return;
    if (list.length === 0) {
      sourcesDropdown.innerHTML = `<div class="px-3 py-2.5 text-[10px] text-neutral-400">No filter sources configured.</div>`;
      return;
    }

    sourcesDropdown.innerHTML = list
      .map((src) => {
        const sizeLabel = formatBytes(src.size_bytes);
        const statusText = src.cached
          ? sizeLabel
            ? `Synced · ${sizeLabel}`
            : "Synced"
          : src.bundled
            ? "Bundled"
            : "Pending";
        const statusClass = src.cached
          ? "text-[#4ade80]"
          : src.bundled
            ? "text-amber-300"
            : "text-neutral-500";
        return `
          <div class="px-2.5 py-2 flex items-center justify-between gap-2 hover:bg-[#1e1e21] transition-colors">
            <div class="min-w-0">
              <div class="text-[11px] font-medium text-neutral-200 truncate">${escapeHtml(src.name)}</div>
              <div class="text-[9px] font-mono text-neutral-500 truncate mt-0.5" title="${escapeHtml(src.url)}">${escapeHtml(src.fileName)}</div>
            </div>
            <span class="text-[10px] font-mono shrink-0 ${statusClass}">${escapeHtml(statusText)}</span>
          </div>
        `;
      })
      .join("");
  }

  function formatLastUpdated(ts?: number | null): string {
    if (!ts || !Number.isFinite(ts)) return "Bundled (Not synced yet)";
    const diffMs = Math.max(0, Date.now() - ts);
    if (diffMs < 60_000) return "Just now";
    const d = new Date(ts);
    const sameDay = d.toDateString() === new Date().toDateString();
    const timeStr = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    if (sameDay) return `Today, ${timeStr}`;
    const dateStr = d.toLocaleDateString([], { month: "short", day: "numeric" });
    return `${dateStr}, ${timeStr}`;
  }

  function applyStatsMeta(lastUpdated?: number | null, sources?: ShieldSourceInfo[]) {
    if (lastUpdatedEl) {
      lastUpdatedEl.textContent = formatLastUpdated(lastUpdated);
    }
    if (sources) {
      renderSources(sources);
    }
  }

  function setSyncStatus(text: string, tone: "ok" | "error" | "info") {
    if (!syncStatusEl) return;
    if (!text) {
      syncStatusEl.classList.add("hidden");
      syncStatusEl.textContent = "";
      return;
    }
    syncStatusEl.classList.remove("hidden", "text-[#4ade80]", "text-[#f87171]", "text-neutral-400");
    syncStatusEl.classList.add(
      tone === "ok" ? "text-[#4ade80]" : tone === "error" ? "text-[#f87171]" : "text-neutral-400"
    );
    syncStatusEl.textContent = text;
  }

  // Initialize initial state from backend
  ipc
    .getShieldStats()
    .then((stats) => {
      isShieldEnabled = stats.enabled;
      if (toggleInput) toggleInput.checked = stats.enabled;
      if (optTrackers) optTrackers.checked = stats.block_trackers;
      if (optHttps) optHttps.checked = stats.upgrade_https;
      if (optSandbox) optSandbox.checked = stats.aggressive_sandbox;
      applyStatsMeta(stats.last_updated, stats.sources);
      updateVisualState();
    })
    .catch((e) => {
      console.warn("getShieldStats failed:", e);
    });

  function updateVisualState() {
    if (toggleInput) {
      toggleInput.checked = isShieldEnabled;
    }

    if (statusBadge) {
      if (isShieldEnabled) {
        statusBadge.textContent = "SHIELDS UP";
        statusBadge.className =
          "px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-[#e95420]/20 text-[#e95420] border border-[#e95420]/30";
      } else {
        statusBadge.textContent = "SHIELDS DOWN";
        statusBadge.className =
          "px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-neutral-800 text-neutral-400 border border-neutral-700";
      }
    }

    if (optionsContainer) {
      if (isShieldEnabled) {
        optionsContainer.classList.remove("opacity-40", "pointer-events-none");
      } else {
        optionsContainer.classList.add("opacity-40", "pointer-events-none");
      }
    }

    if (optTrackers) optTrackers.disabled = !isShieldEnabled;
    if (optHttps) optHttps.disabled = !isShieldEnabled;
    if (optSandbox) optSandbox.disabled = !isShieldEnabled;

    const total = isShieldEnabled ? currentBreakdown.total : 0;

    if (isShieldEnabled) {
      shieldIcon.textContent = "shield";
      if (total > 0) {
        shieldBtn.className =
          "h-7 min-w-[28px] px-1.5 rounded-lg flex items-center justify-center gap-1 text-[#f85e2a] hover:text-[#ff7e4f] hover:bg-[#28282b] active:scale-95 transition-all cursor-pointer select-none no-drag shrink-0";
        countBadge.classList.remove("hidden");
        countBadge.textContent = total.toString();
      } else {
        shieldBtn.className =
          "w-7 h-7 rounded-lg flex items-center justify-center text-[#f85e2a] hover:text-[#ff7e4f] hover:bg-[#28282b] active:scale-95 transition-all cursor-pointer select-none no-drag shrink-0";
        countBadge.classList.add("hidden");
      }
      shieldBtn.title = total > 0 ? `YoonShield - Shields UP (${total} blocked)` : "YoonShield - Shields UP";
    } else {
      shieldBtn.className =
        "w-7 h-7 rounded-lg flex items-center justify-center text-[#716f6d] hover:text-[#9c9a98] hover:bg-[#28282b] active:scale-95 transition-all cursor-pointer select-none no-drag shrink-0";
      shieldIcon.textContent = "shield";
      countBadge.classList.add("hidden");
      shieldBtn.title = "YoonShield - Shields DOWN";
    }

    if (statCountEl) {
      statCountEl.textContent = total.toString();
    }

    if (statTrackersEl) {
      statTrackersEl.textContent = (isShieldEnabled ? currentBreakdown.trackers : 0).toString();
    }
    if (statAdsEl) {
      statAdsEl.textContent = (isShieldEnabled ? currentBreakdown.ads : 0).toString();
    }
    if (statMinersEl) {
      statMinersEl.textContent = (isShieldEnabled ? currentBreakdown.miners : 0).toString();
    }
  }

  // Master Shield Toggle
  toggleInput?.addEventListener("change", async () => {
    const nextState = toggleInput.checked;
    isShieldEnabled = await ipc.toggleShield(nextState);
    updateVisualState();
    onReload?.();
  });

  // Sub-features Toggles
  const bindSubToggle = (el: HTMLInputElement | null, fn: (enabled: boolean) => Promise<boolean>) => {
    el?.addEventListener("change", async () => {
      el.checked = await fn(el.checked);
      onReload?.();
    });
  };
  bindSubToggle(optTrackers, (v) => ipc.toggleShieldTrackers(v));
  bindSubToggle(optHttps, (v) => ipc.toggleShieldHttps(v));
  bindSubToggle(optSandbox, (v) => ipc.toggleShieldSandbox(v));

  sourcesToggleBtn?.addEventListener("click", () => {
    isSourcesOpen = !isSourcesOpen;
    sourcesToggleBtn.setAttribute("aria-expanded", String(isSourcesOpen));
    if (sourcesDropdown) {
      sourcesDropdown.classList.toggle("hidden", !isSourcesOpen);
      if (isSourcesOpen) {
        requestAnimationFrame(() => {
          sourcesDropdown.scrollIntoView({ block: "nearest", behavior: "smooth" });
        });
      }
    }
    if (sourcesChevron) {
      sourcesChevron.classList.toggle("rotate-180", isSourcesOpen);
    }
  });

  syncBtn?.addEventListener("click", async () => {
    if (isSyncing) return;
    isSyncing = true;
    syncBtn.disabled = true;
    syncIcon?.classList.add("animate-spin");
    if (syncLabel) syncLabel.textContent = "Syncing...";
    setSyncStatus("Fetching Brave, EasyList & uBlock databases...", "info");

    try {
      const res = await ipc.syncShieldDatabase();
      applyStatsMeta(res.last_updated, res.sources);
      if (sidebar.classList.contains("hidden")) {
        setSyncStatus("", "info");
      } else if (res.ok) {
        setSyncStatus(
          res.updated
            ? `Updated & reloaded (${res.fetched_count}/${res.total_count} sources)`
            : `Up to date (${res.fetched_count}/${res.total_count} sources)`,
          "ok"
        );
      } else {
        setSyncStatus(res.error || "Sync failed — using existing lists.", "error");
      }
    } finally {
      isSyncing = false;
      syncBtn.disabled = false;
      syncIcon?.classList.remove("animate-spin");
      if (syncLabel) syncLabel.textContent = "Sync All";
    }
  });

  async function openPopover() {
    sidebar.classList.remove("hidden");
    onToggle?.(true);
    try {
      const stats = await ipc.getShieldStats();
      isShieldEnabled = stats.enabled;
      if (toggleInput) toggleInput.checked = stats.enabled;
      if (optTrackers) optTrackers.checked = stats.block_trackers;
      if (optHttps) optHttps.checked = stats.upgrade_https;
      if (optSandbox) optSandbox.checked = stats.aggressive_sandbox;
      applyStatsMeta(stats.last_updated, stats.sources);

      if (activeTabId) {
        const tabBreakdown = await ipc.getTabShieldBreakdown(activeTabId);
        currentBreakdown = { ...tabBreakdown };
      }
      updateVisualState();
    } catch {}
  }

  function closePopover() {
    sidebar.classList.add("hidden");
    if (!isSyncing) {
      setSyncStatus("", "info");
    }
    onToggle?.(false);
  }

  function togglePopover() {
    if (sidebar.classList.contains("hidden")) {
      openPopover();
    } else {
      closePopover();
    }
  }

  shieldBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    togglePopover();
  });

  closeBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    closePopover();
  });

  document.addEventListener("click", (e) => {
    if (!sidebar.classList.contains("hidden")) {
      const target = e.target as HTMLElement;
      if (!sidebar.contains(target) && !shieldBtn.contains(target)) {
        closePopover();
      }
    }
  });

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !sidebar.classList.contains("hidden")) {
      closePopover();
    }
  });

  return {
    updateBreakdown: (breakdown: TabBreakdown) => {
      currentBreakdown = { ...breakdown };
      updateVisualState();
    },
    setDomain: (domain: string) => {
      if (siteDomainEl) {
        siteDomainEl.textContent = domain || "Current Website";
      }
    },
    setTabId: (tabId: string | null) => {
      activeTabId = tabId;
    },
    closePopover,
  };
}
