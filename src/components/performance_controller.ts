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
import type { PerformanceInfo, PerformancePreset } from "../types";

export interface PerformanceController {
  element: HTMLElement;
  show: () => void;
  hide: () => void;
  toggle: () => void;
  isOpen: () => boolean;
  setLeftOffset: (offset: number) => void;
  getCurrentPreset: () => PerformancePreset;
  destroy: () => void;
}

export function createPerformanceController(
  onClose?: () => void,
  onPresetChange?: (preset: PerformancePreset) => void
): PerformanceController {
  const sidebar = document.createElement("aside");
  sidebar.id = "yoonspace-performance-sidebar";
  sidebar.className =
    "hidden fixed top-[80px] bottom-0 z-40 w-[360px] flex flex-col border-r border-[#2e2e30] bg-[#161618] text-[#e5e2e1] shadow-2xl select-none overflow-hidden transition-[left] duration-200 ease-out";
  sidebar.style.left = "64px";

  let isDrawerVisible = false;
  let refreshTimer: number | null = null;
  let currentInfo: PerformanceInfo | null = null;

  sidebar.innerHTML = `
    <!-- Header -->
    <div class="flex items-center justify-between px-4 py-3 border-b border-[#2e2e30] bg-[#1a1a1c] shrink-0">
      <div>
        <h2 class="text-sm font-semibold text-white tracking-tight">
          Yoon Performance
        </h2>
      </div>

      <button
        type="button"
        id="btn-close-performance"
        aria-label="Close Performance"
        title="Close Performance"
        class="w-7 h-7 rounded-lg flex items-center justify-center text-[#9c9a98] hover:text-[#e5e2e1] hover:bg-[#28282b] active:scale-95 transition-all cursor-pointer select-none"
      >
        <span class="material-symbols-outlined text-[18px]">close</span>
      </button>
    </div>

    <!-- Scrollable Body -->
    <div class="flex-1 overflow-y-auto px-4 py-3 space-y-2.5 custom-scrollbar" style="scrollbar-width: thin;">
      <!-- Section: Presets -->
      <div class="space-y-2">
        <div>
          <span class="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">Power &amp; Performance Presets</span>
        </div>

        <!-- Battery Status Row (Top) -->
        <div class="p-2.5 rounded-xl border border-[#2b2b2e] bg-[#1a1a1c] flex items-center justify-between">
          <div class="flex items-center gap-2 text-neutral-300">
            <span id="perf-battery-icon" class="material-symbols-outlined text-[20px] text-[#4ade80]">battery_std</span>
            <span class="text-xs font-semibold text-neutral-200">Battery</span>
          </div>
          <span id="perf-battery-badge" class="text-xs font-mono font-bold text-white">--%</span>
        </div>

        <div class="grid grid-cols-1 gap-2" id="perf-presets-container">
          <!-- Preset 1: Battery -->
          <button
            type="button"
            data-preset="battery"
            class="perf-preset-btn w-full p-3 rounded-xl border border-[#2b2b2e] bg-[#1a1a1c] hover:bg-[#222225] hover:border-[#3d3d42] text-left transition-all cursor-pointer group relative overflow-hidden"
          >
            <div class="flex items-start gap-3">
              <div class="w-8 h-8 rounded-lg bg-[#14291e] border border-[#235338] text-[#4ade80] flex items-center justify-center shrink-0 mt-0.5 group-hover:scale-105 transition-transform">
                <span class="material-symbols-outlined text-[20px]">battery_saver</span>
              </div>
              <div class="flex-1 min-w-0">
                <div class="flex items-center justify-between">
                  <span class="text-xs font-semibold text-white">
                    Battery
                  </span>
                </div>
                <p class="text-[11px] text-neutral-400 mt-0.5 leading-tight">
                  Maximizes battery life and limits CPU power.
                </p>
              </div>
            </div>
          </button>

          <!-- Preset 2: Balanced -->
          <button
            type="button"
            data-preset="balanced"
            class="perf-preset-btn w-full p-3 rounded-xl border border-[#2b2b2e] bg-[#1a1a1c] hover:bg-[#222225] hover:border-[#3d3d42] text-left transition-all cursor-pointer group relative overflow-hidden"
          >
            <div class="flex items-start gap-3">
              <div class="w-8 h-8 rounded-lg bg-[#132838] border border-[#1e4868] text-[#38bdf8] flex items-center justify-center shrink-0 mt-0.5 group-hover:scale-105 transition-transform">
                <span class="material-symbols-outlined text-[20px]">balance</span>
              </div>
              <div class="flex-1 min-w-0">
                <div class="flex items-center justify-between">
                  <span class="text-xs font-semibold text-white">
                    Balanced
                  </span>
                </div>
                <p class="text-[11px] text-neutral-400 mt-0.5 leading-tight">
                  Balances responsiveness and power efficiency.
                </p>
              </div>
            </div>
          </button>

          <!-- Preset 3: Performance -->
          <button
            type="button"
            data-preset="performance"
            class="perf-preset-btn w-full p-3 rounded-xl border border-[#2b2b2e] bg-[#1a1a1c] hover:bg-[#222225] hover:border-[#3d3d42] text-left transition-all cursor-pointer group relative overflow-hidden"
          >
            <div class="flex items-start gap-3">
              <div class="w-8 h-8 rounded-lg bg-[#f85e2a]/15 border border-[#f85e2a]/40 text-[#f85e2a] flex items-center justify-center shrink-0 mt-0.5 group-hover:scale-105 transition-transform">
                <span class="material-symbols-outlined text-[20px]">speed</span>
              </div>
              <div class="flex-1 min-w-0">
                <div class="flex items-center justify-between">
                  <span class="text-xs font-semibold text-white">
                    Performance
                  </span>
                </div>
                <p class="text-[11px] text-neutral-400 mt-0.5 leading-tight">
                  Maximum CPU speed and highest responsiveness.
                </p>
              </div>
            </div>
          </button>
        </div>
      </div>

      <!-- Section: System Telemetry & Hardware -->
      <div class="rounded-xl border border-[#2b2b2e] bg-[#1a1a1c] p-3 space-y-3">
        <div class="flex items-center justify-between">
          <span class="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
            Live Diagnostics
          </span>
        </div>

        <!-- CPU Stats -->
        <div class="space-y-1.5">
          <div class="flex items-center justify-between text-xs">
            <span class="text-neutral-300 font-medium truncate max-w-[200px]" id="perf-cpu-name">CPU</span>
            <span id="perf-cpu-usage-val" class="font-mono text-[#38bdf8] font-semibold">0%</span>
          </div>
          <div class="w-full h-1.5 rounded-full bg-[#26262a] overflow-hidden">
            <div id="perf-cpu-progress" class="h-full bg-gradient-to-r from-[#38bdf8] to-[#f85e2a] rounded-full transition-all duration-500" style="width: 0%"></div>
          </div>
        </div>

        <!-- RAM Stats -->
        <div class="space-y-1.5 pt-1 border-t border-[#26262a]">
          <div class="flex items-center justify-between text-xs">
            <span class="text-neutral-300 font-medium">Memory (RAM)</span>
            <span id="perf-ram-usage-val" class="font-mono text-neutral-300">-- / --</span>
          </div>
          <div class="w-full h-1.5 rounded-full bg-[#26262a] overflow-hidden">
            <div id="perf-ram-progress" class="h-full bg-[#f85e2a] rounded-full transition-all duration-500" style="width: 0%"></div>
          </div>
        </div>
      </div>
    </div>
  `;

  // UI Element references
  const cpuName = sidebar.querySelector("#perf-cpu-name") as HTMLElement;
  const cpuUsageVal = sidebar.querySelector("#perf-cpu-usage-val") as HTMLElement;
  const cpuProgress = sidebar.querySelector("#perf-cpu-progress") as HTMLElement;
  const ramUsageVal = sidebar.querySelector("#perf-ram-usage-val") as HTMLElement;
  const ramProgress = sidebar.querySelector("#perf-ram-progress") as HTMLElement;
  const batteryIcon = sidebar.querySelector("#perf-battery-icon") as HTMLElement;
  const batteryBadge = sidebar.querySelector("#perf-battery-badge") as HTMLElement;

  const ACTIVE_PRESET_CLASSES = ["bg-[#222226]", "border-[#f85e2a]", "ring-1", "ring-[#f85e2a]"];

  function updatePresetUI(preset: PerformancePreset) {
    sidebar.querySelectorAll(".perf-preset-btn").forEach((btn) => {
      const p = btn.getAttribute("data-preset") as PerformancePreset;
      btn.classList.remove(...ACTIVE_PRESET_CLASSES, "border-[#2b2b2e]", "bg-[#1a1a1c]");
      if (p === preset) {
        btn.classList.add(...ACTIVE_PRESET_CLASSES);
      } else {
        btn.classList.add("border-[#2b2b2e]", "bg-[#1a1a1c]");
      }
    });
  }

  function renderInfo(info: PerformanceInfo) {
    currentInfo = info;
    updatePresetUI(info.current_preset);

    if (cpuName) {
      cpuName.textContent = info.cpu_model;
      cpuName.title = info.cpu_model;
    }
    if (cpuUsageVal) {
      cpuUsageVal.textContent = `${info.cpu_usage_pct.toFixed(1)}%`;
    }
    if (cpuProgress) {
      cpuProgress.style.width = `${Math.min(100, Math.max(2, info.cpu_usage_pct))}%`;
    }

    // RAM
    const usedGb = (info.ram_used_mb / 1024).toFixed(1);
    const totalGb = (info.ram_total_mb / 1024).toFixed(1);
    const ramPct = info.ram_total_mb > 0 ? Math.round((info.ram_used_mb / info.ram_total_mb) * 100) : 0;
    if (ramUsageVal) {
      ramUsageVal.textContent = `${usedGb} / ${totalGb} GB`;
    }
    if (ramProgress) {
      ramProgress.style.width = `${Math.min(100, ramPct)}%`;
    }

    // Battery / AC
    if (batteryBadge) {
      if (info.battery_supported && typeof info.battery_percent === "number") {
        const isCharging = info.battery_status?.toLowerCase().includes("charging") || info.battery_status?.toLowerCase().includes("full");
        if (batteryIcon) {
          batteryIcon.textContent = isCharging ? "battery_charging_full" : "battery_std";
          batteryIcon.className = "material-symbols-outlined text-[20px] text-[#4ade80]";
        }
        batteryBadge.textContent = `${info.battery_percent}%`;
      } else {
        if (batteryIcon) {
          batteryIcon.textContent = "power";
          batteryIcon.className = "material-symbols-outlined text-[20px] text-neutral-400";
        }
        batteryBadge.textContent = "AC Power";
      }
    }
  }

  async function loadData() {
    try {
      const info = await ipc.getPerformanceInfo();
      renderInfo(info);
    } catch (e) {
      console.warn("Failed to fetch performance info:", e);
    }
  }

  function stopPolling() {
    if (refreshTimer !== null) {
      clearInterval(refreshTimer);
      refreshTimer = null;
    }
  }

  // Event handlers
  sidebar.querySelector("#btn-close-performance")?.addEventListener("click", () => {
    controller.hide();
    onClose?.();
  });

  sidebar.querySelectorAll(".perf-preset-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const preset = btn.getAttribute("data-preset") as PerformancePreset;
      if (!preset) return;
      try {
        updatePresetUI(preset);
        const updated = await ipc.setPerformancePreset(preset);
        renderInfo(updated);
        onPresetChange?.(preset);
      } catch (e) {
        console.error("Error setting performance preset:", e);
      }
    });
  });

  // Event-driven sync when system power profile changes outside YoonSpace (e.g. GNOME/KDE/powerprofilesctl)
  let unsubscribePresetSync: (() => void) | null = null;
  void ipc
    .listen<{ preset?: PerformancePreset; system_profile?: string }>(
      "performance-preset-changed",
      (event) => {
        const preset = event.payload?.preset;
        if (!preset) return;
        if (currentInfo) {
          currentInfo.current_preset = preset;
          if (event.payload?.system_profile) {
            currentInfo.system_profile = event.payload.system_profile;
          }
        }
        updatePresetUI(preset);
        onPresetChange?.(preset);
        if (isDrawerVisible) {
          void loadData();
        }
      }
    )
    .then((unlisten) => {
      unsubscribePresetSync = unlisten;
    });

  // Prime performance data once in background so opening the drawer is instant
  void loadData();

  const controller: PerformanceController = {
    element: sidebar,
    show() {
      if (!sidebar.parentElement) {
        document.body.appendChild(sidebar);
      }
      isDrawerVisible = true;
      if (currentInfo) {
        renderInfo(currentInfo);
      }
      sidebar.classList.remove("hidden");
      stopPolling();
      refreshTimer = window.setInterval(() => {
        if (isDrawerVisible) {
          void loadData();
        }
      }, 3000);
      requestAnimationFrame(() => {
        if (isDrawerVisible) void loadData();
      });
    },
    hide() {
      isDrawerVisible = false;
      sidebar.classList.add("hidden");
      stopPolling();
    },
    toggle() {
      if (isDrawerVisible) {
        controller.hide();
        onClose?.();
      } else {
        controller.show();
      }
    },
    isOpen() {
      return isDrawerVisible;
    },
    setLeftOffset(offset: number) {
      sidebar.style.left = `${offset}px`;
    },
    getCurrentPreset() {
      return currentInfo?.current_preset || "balanced";
    },
    destroy() {
      stopPolling();
      unsubscribePresetSync?.();
      unsubscribePresetSync = null;
      sidebar.remove();
    },
  };

  return controller;
}
