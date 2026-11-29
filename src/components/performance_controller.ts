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
  let isOptimizing = false;

  sidebar.innerHTML = `
    <!-- Header -->
    <div class="flex items-center justify-between px-4 py-3 border-b border-[#2e2e30] bg-[#1a1a1c] shrink-0">
      <div class="flex items-center gap-2.5">
        <div id="perf-header-icon-box" class="w-7 h-7 rounded-lg bg-[#28282b] flex items-center justify-center text-[#38bdf8] transition-colors">
          <span class="material-symbols-outlined text-[18px]">speed</span>
        </div>
        <div>
          <h2 class="text-sm font-semibold text-white tracking-tight flex items-center gap-1.5">
            Yoon Performance
            <span class="text-[9px] font-bold tracking-wider uppercase px-1.5 py-0.5 rounded bg-[#28282b] text-[#f85e2a] border border-[#3e3e42]">Linux</span>
          </h2>
          <p id="perf-header-sub" class="text-[11px] text-neutral-400 font-mono mt-0.5 truncate max-w-[200px]">Active preset: Balanced</p>
        </div>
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
    <div class="flex-1 overflow-y-auto px-4 py-3.5 space-y-4">
      <!-- Section: Presets -->
      <div>
        <div class="flex items-center justify-between mb-2">
          <span class="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">Power &amp; Performance Presets</span>
          <span id="perf-driver-badge" class="text-[10px] font-mono text-neutral-500 truncate max-w-[150px]"></span>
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
                  <span class="text-xs font-semibold text-white flex items-center gap-1.5">
                    Battery
                    <span class="perf-active-badge hidden text-[9px] font-bold px-1.5 py-0.2 rounded-full bg-[#4ade80]/20 text-[#4ade80] border border-[#4ade80]/40">ACTIVE</span>
                  </span>
                  <span class="text-[10px] font-mono text-[#4ade80]">Power Saver</span>
                </div>
                <p class="text-[11px] text-neutral-400 mt-0.5 leading-tight">
                  Maximizes battery life, minimizes thermal output, and limits CPU frequency ceiling.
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
                  <span class="text-xs font-semibold text-white flex items-center gap-1.5">
                    Balanced
                    <span class="perf-active-badge hidden text-[9px] font-bold px-1.5 py-0.2 rounded-full bg-[#38bdf8]/20 text-[#38bdf8] border border-[#38bdf8]/40">ACTIVE</span>
                  </span>
                  <span class="text-[10px] font-mono text-[#38bdf8]">Dynamic</span>
                </div>
                <p class="text-[11px] text-neutral-400 mt-0.5 leading-tight">
                  Dynamic scaling that balances smooth responsiveness and energy efficiency for daily workflows.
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
              <div class="w-8 h-8 rounded-lg bg-[#351a14] border border-[#6b2c1d] text-[#f85e2a] flex items-center justify-center shrink-0 mt-0.5 group-hover:scale-105 transition-transform">
                <span class="material-symbols-outlined text-[20px]">speed</span>
              </div>
              <div class="flex-1 min-w-0">
                <div class="flex items-center justify-between">
                  <span class="text-xs font-semibold text-white flex items-center gap-1.5">
                    Performance
                    <span class="perf-active-badge hidden text-[9px] font-bold px-1.5 py-0.2 rounded-full bg-[#f85e2a]/20 text-[#f85e2a] border border-[#f85e2a]/40">ACTIVE</span>
                  </span>
                  <span class="text-[10px] font-mono text-[#f85e2a]">Maximum</span>
                </div>
                <p class="text-[11px] text-neutral-400 mt-0.5 leading-tight">
                  High-frequency CPU boost, uncapped rendering scheduler, and prioritized execution.
                </p>
              </div>
            </div>
          </button>
        </div>
      </div>

      <!-- Section: System Telemetry & Hardware -->
      <div class="rounded-xl border border-[#2b2b2e] bg-[#1a1a1c] p-3 space-y-3">
        <div class="flex items-center justify-between">
          <span class="text-[11px] font-semibold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
            <span class="material-symbols-outlined text-[15px] text-[#ffb59e]">analytics</span>
            Live Diagnostics
          </span>
          <span id="perf-battery-badge" class="text-[10px] font-mono text-neutral-400 flex items-center gap-1">
            <span class="material-symbols-outlined text-[13px] text-neutral-400">power</span>
            AC Power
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
          <div class="flex items-center justify-between text-[10px] text-neutral-500 font-mono">
            <span id="perf-cpu-cores">Cores: --</span>
            <span id="perf-cpu-gov">Governor: --</span>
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
          <div class="flex items-center justify-between text-[10px] text-neutral-500 font-mono">
            <span>YoonSpace RAM: <strong id="perf-yoon-ram" class="text-neutral-300">-- MB</strong></span>
            <span id="perf-ram-percent">--% used</span>
          </div>
        </div>
      </div>

      <!-- Section: Linux System Optimizations -->
      <div class="rounded-xl border border-[#2b2b2e] bg-[#1a1a1c] p-3 space-y-3">
        <span class="text-[11px] font-semibold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
          <span class="material-symbols-outlined text-[15px] text-[#4ade80]">tune</span>
          Performance Actions
        </span>

        <!-- One-click RAM Cleanup -->
        <div class="flex items-center justify-between gap-3">
          <div class="min-w-0">
            <div class="text-xs font-semibold text-white">Optimize Memory</div>
            <div class="text-[11px] text-neutral-400 leading-tight mt-0.5">Purges WebKit caches &amp; trims heap to kernel</div>
          </div>
          <button
            type="button"
            id="btn-optimize-ram"
            class="px-3 py-1.5 rounded-lg bg-[#28282b] hover:bg-[#323236] text-xs font-medium text-white flex items-center gap-1.5 border border-[#3e3e42] hover:border-[#525258] transition-all cursor-pointer shrink-0 active:scale-95"
          >
            <span id="icon-optimize-ram" class="material-symbols-outlined text-[16px] text-[#4ade80]">cleaning_services</span>
            <span>Trim RAM</span>
          </button>
        </div>
        <div id="perf-optimize-result" class="hidden text-[10px] font-mono text-[#4ade80] bg-[#14291e]/50 border border-[#235338] px-2.5 py-1.5 rounded-lg"></div>

        <!-- Tab Energy Saver Switch -->
        <div class="flex items-center justify-between gap-3 pt-2 border-t border-[#26262a]">
          <div class="min-w-0">
            <div class="text-xs font-semibold text-white">Background Tab Throttling</div>
            <div class="text-[11px] text-neutral-400 leading-tight mt-0.5">Reduces CPU wakes on inactive web tabs</div>
          </div>
          <label class="relative inline-flex items-center cursor-pointer shrink-0">
            <input type="checkbox" id="perf-toggle-tab-saver" class="sr-only peer" checked>
            <div class="w-8 h-4.5 bg-[#2b2b2e] peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3.5 after:w-3.5 after:transition-all peer-checked:bg-[#f85e2a]"></div>
          </label>
        </div>
      </div>
    </div>
  `;

  // UI Element references
  const headerIconBox = sidebar.querySelector("#perf-header-icon-box") as HTMLElement;
  const headerSub = sidebar.querySelector("#perf-header-sub") as HTMLElement;
  const driverBadge = sidebar.querySelector("#perf-driver-badge") as HTMLElement;
  const cpuName = sidebar.querySelector("#perf-cpu-name") as HTMLElement;
  const cpuUsageVal = sidebar.querySelector("#perf-cpu-usage-val") as HTMLElement;
  const cpuProgress = sidebar.querySelector("#perf-cpu-progress") as HTMLElement;
  const cpuCores = sidebar.querySelector("#perf-cpu-cores") as HTMLElement;
  const cpuGov = sidebar.querySelector("#perf-cpu-gov") as HTMLElement;
  const ramUsageVal = sidebar.querySelector("#perf-ram-usage-val") as HTMLElement;
  const ramProgress = sidebar.querySelector("#perf-ram-progress") as HTMLElement;
  const ramPercent = sidebar.querySelector("#perf-ram-percent") as HTMLElement;
  const yoonRam = sidebar.querySelector("#perf-yoon-ram") as HTMLElement;
  const batteryBadge = sidebar.querySelector("#perf-battery-badge") as HTMLElement;
  const btnOptimizeRam = sidebar.querySelector("#btn-optimize-ram") as HTMLButtonElement;
  const iconOptimizeRam = sidebar.querySelector("#icon-optimize-ram") as HTMLElement;
  const optimizeResult = sidebar.querySelector("#perf-optimize-result") as HTMLElement;
  const toggleTabSaver = sidebar.querySelector("#perf-toggle-tab-saver") as HTMLInputElement;

  function updatePresetUI(preset: PerformancePreset) {
    const buttons = sidebar.querySelectorAll(".perf-preset-btn");
    buttons.forEach((btn) => {
      const p = btn.getAttribute("data-preset") as PerformancePreset;
      const badge = btn.querySelector(".perf-active-badge");
      if (p === preset) {
        btn.classList.add("ring-1");
        if (p === "battery") {
          btn.classList.add("ring-[#4ade80]", "bg-[#18261e]/70", "border-[#235338]");
          btn.classList.remove("border-[#2b2b2e]", "bg-[#1a1a1c]");
        } else if (p === "balanced") {
          btn.classList.add("ring-[#38bdf8]", "bg-[#132838]/70", "border-[#1e4868]");
          btn.classList.remove("border-[#2b2b2e]", "bg-[#1a1a1c]");
        } else {
          btn.classList.add("ring-[#f85e2a]", "bg-[#351a14]/70", "border-[#6b2c1d]");
          btn.classList.remove("border-[#2b2b2e]", "bg-[#1a1a1c]");
        }
        badge?.classList.remove("hidden");
      } else {
        btn.classList.remove(
          "ring-1",
          "ring-[#4ade80]",
          "ring-[#38bdf8]",
          "ring-[#f85e2a]",
          "bg-[#18261e]/70",
          "bg-[#132838]/70",
          "bg-[#351a14]/70",
          "border-[#235338]",
          "border-[#1e4868]",
          "border-[#6b2c1d]"
        );
        btn.classList.add("border-[#2b2b2e]", "bg-[#1a1a1c]");
        badge?.classList.add("hidden");
      }
    });

    if (headerSub) {
      const cap = preset.charAt(0).toUpperCase() + preset.slice(1);
      headerSub.textContent = `Active preset: ${cap}`;
    }

    if (headerIconBox) {
      if (preset === "battery") {
        headerIconBox.className = "w-7 h-7 rounded-lg bg-[#14291e] flex items-center justify-center text-[#4ade80] transition-colors";
      } else if (preset === "balanced") {
        headerIconBox.className = "w-7 h-7 rounded-lg bg-[#132838] flex items-center justify-center text-[#38bdf8] transition-colors";
      } else {
        headerIconBox.className = "w-7 h-7 rounded-lg bg-[#351a14] flex items-center justify-center text-[#f85e2a] transition-colors";
      }
    }
  }

  function renderInfo(info: PerformanceInfo) {
    currentInfo = info;
    updatePresetUI(info.current_preset);

    if (driverBadge && info.driver_info) {
      driverBadge.textContent = `Driver: ${info.driver_info}`;
    }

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
    if (cpuCores) {
      cpuCores.textContent = `${info.cpu_cores} Cores @ ${info.cpu_freq_mhz > 0 ? (info.cpu_freq_mhz / 1000).toFixed(1) + " GHz" : "Dynamic"}`;
    }
    if (cpuGov) {
      const epp = info.cpu_epp ? ` (${info.cpu_epp})` : "";
      cpuGov.textContent = `${info.cpu_governor}${epp}`;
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
    if (ramPercent) {
      ramPercent.textContent = `${ramPct}% used`;
    }
    if (yoonRam) {
      yoonRam.textContent = `${info.yoonspace_ram_mb.toFixed(1)} MB`;
    }

    // Battery / AC
    if (batteryBadge) {
      if (info.battery_supported && typeof info.battery_percent === "number") {
        const isCharging = info.battery_status?.toLowerCase().includes("charging") || info.battery_status?.toLowerCase().includes("full");
        const icon = isCharging ? "battery_charging_full" : "battery_std";
        const stat = info.battery_status ? ` (${info.battery_status})` : "";
        batteryBadge.innerHTML = `
          <span class="material-symbols-outlined text-[13px] text-[#4ade80]">${icon}</span>
          ${info.battery_percent}%${stat}
        `;
      } else {
        batteryBadge.innerHTML = `
          <span class="material-symbols-outlined text-[13px] text-neutral-400">power</span>
          AC Power
        `;
      }
    }

    if (toggleTabSaver) {
      toggleTabSaver.checked = info.tab_saver_enabled;
    }
  }

  async function loadData() {
    try {
      const info = await tauriIpc.getPerformanceInfo();
      renderInfo(info);
    } catch (e) {
      console.warn("Failed to fetch performance info:", e);
    }
  }

  function startPolling() {
    stopPolling();
    loadData();
    refreshTimer = window.setInterval(() => {
      if (isDrawerVisible) {
        loadData();
      }
    }, 3000);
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
        const updated = await tauriIpc.setPerformancePreset(preset);
        renderInfo(updated);
        onPresetChange?.(preset);
      } catch (e) {
        console.error("Error setting performance preset:", e);
      }
    });
  });

  btnOptimizeRam?.addEventListener("click", async () => {
    if (isOptimizing) return;
    isOptimizing = true;
    btnOptimizeRam.disabled = true;
    if (iconOptimizeRam) {
      iconOptimizeRam.classList.add("animate-spin");
    }

    try {
      const res = await tauriIpc.optimizeSystemMemory();
      if (optimizeResult) {
        optimizeResult.classList.remove("hidden");
        optimizeResult.textContent = `✓ Freed ${res.freed_mb.toFixed(1)} MB RAM. YoonSpace RSS: ${res.after_mb.toFixed(1)} MB`;
        setTimeout(() => {
          optimizeResult.classList.add("hidden");
        }, 5000);
      }
      loadData();
    } catch (e) {
      console.error("Memory optimization failed:", e);
    } finally {
      isOptimizing = false;
      btnOptimizeRam.disabled = false;
      if (iconOptimizeRam) {
        iconOptimizeRam.classList.remove("animate-spin");
      }
    }
  });

  toggleTabSaver?.addEventListener("change", async () => {
    try {
      await tauriIpc.setTabSaverMode(toggleTabSaver.checked);
    } catch (e) {
      console.error("Failed to update tab saver mode:", e);
    }
  });

  const controller: PerformanceController = {
    element: sidebar,
    show() {
      if (!sidebar.parentElement) {
        document.body.appendChild(sidebar);
      }
      isDrawerVisible = true;
      sidebar.classList.remove("hidden");
      startPolling();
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
      sidebar.remove();
    },
  };

  // Initial load
  loadData();

  return controller;
}
