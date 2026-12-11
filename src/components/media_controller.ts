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
import type { MinimizedTab } from "../types";
import { escapeHtml } from "../utils/html";

export interface WebviewMediaState {
  tabId?: string;
  hasMedia: boolean;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  title: string;
  artist: string;
  artwork?: string;
}

export interface MediaController {
  element: HTMLElement;
  show: () => void;
  hide: () => void;
  toggle: () => void;
  isOpen: () => boolean;
  setLeftOffset: (offset: number) => void;
  updateActiveTab: (tab: MinimizedTab | null) => void;
  updateMediaState: (state: WebviewMediaState) => void;
  destroy: () => void;
}

interface QuickApp {
  name: string;
  url: string;
  icon: string;
  color: string;
  desc: string;
  custom?: boolean;
}

const CUSTOM_APPS_STORAGE_KEY = "yoonspace_custom_quick_apps";

const DEFAULT_QUICK_APPS: QuickApp[] = [
  {
    name: "YouTube",
    url: "https://www.youtube.com",
    icon: "smart_display",
    color: "#ff0000",
    desc: "Watch videos, music & live streams",
  },
];

function loadCustomApps(): QuickApp[] {
  try {
    const raw = localStorage.getItem(CUSTOM_APPS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is QuickApp =>
        Boolean(item && typeof item.name === "string" && typeof item.url === "string")
    );
  } catch {
    return [];
  }
}

function saveCustomApps(apps: QuickApp[]): void {
  try {
    localStorage.setItem(CUSTOM_APPS_STORAGE_KEY, JSON.stringify(apps));
  } catch {}
}

export function createMediaController(
  onClose?: () => void,
  onOpenUrl?: (url: string, title?: string) => void,
  onActivateTab?: (tabId: string) => void,
  onMediaStateChange?: (isPlaying: boolean) => void,
  initialVolumePct = 100,
  onVolumeChange?: (volumePct: number) => void
): MediaController {
  const sidebar = document.createElement("aside");
  sidebar.id = "yoonspace-media-sidebar";
  sidebar.className =
    "hidden fixed top-[80px] bottom-0 z-40 w-[360px] flex flex-col border-r border-[#2e2e30] bg-[#161618] text-[#e5e2e1] shadow-2xl select-none overflow-hidden transition-[left] duration-200 ease-out";
  sidebar.style.left = "64px";

  const clampedInitialPct = Math.max(
    0,
    Math.min(100, Math.round(Number.isFinite(initialVolumePct) ? initialVolumePct : 100))
  );

  let isDrawerVisible = false;
  let activeTabReference: MinimizedTab | null = null;
  let mediaSourceTabId: string | null = null;
  let activeSection: "now-playing" | "apps" = "now-playing";

  function getMediaTargetTabId(): string | undefined {
    return mediaSourceTabId || activeTabReference?.id;
  }
  let customApps: QuickApp[] = loadCustomApps();

  // Tab media playback state
  let isTabMediaPlaying = false;
  let isTabMediaMuted = clampedInitialPct === 0;
  let tabMediaVolume = clampedInitialPct / 100;
  let tabMediaSeek = 0;
  let tabMediaDuration = 0;
  let isSeeking = false;
  let isAdjustingVolume = false;
  let volumePersistTimer: number | null = null;

  function formatTime(totalSeconds: number): string {
    if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return "0:00";
    const s = Math.floor(totalSeconds);
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    if (hrs > 0) {
      return `${hrs}:${mins < 10 ? "0" : ""}${mins}:${secs < 10 ? "0" : ""}${secs}`;
    }
    return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
  }

  sidebar.innerHTML = `
    <!-- Header -->
    <div class="flex items-center justify-between px-4 py-3 border-b border-[#2e2e30] bg-[#1a1a1c]">
      <div class="flex items-center gap-2.5">
        <div class="w-7 h-7 rounded-lg bg-[#28282b] flex items-center justify-center text-[#f85e2a]">
          <span id="media-header-icon" class="material-symbols-outlined text-[18px]">music_note</span>
        </div>
        <div>
          <h2 class="text-sm font-semibold text-white tracking-tight">Music &amp; Media</h2>
          <p id="media-header-sub" class="text-[11px] text-neutral-400 font-mono mt-0.5 truncate max-w-[200px]">Tab control &amp; playback</p>
        </div>
      </div>

      <button
        type="button"
        id="btn-close-media"
        aria-label="Close Media Control"
        title="Close Media Control"
        class="w-7 h-7 rounded-lg flex items-center justify-center text-[#9c9a98] hover:text-[#e5e2e1] hover:bg-[#28282b] active:scale-95 transition-all cursor-pointer select-none"
      >
        <span class="material-symbols-outlined text-[18px]">close</span>
      </button>
    </div>

    <!-- Navigation Tabs -->
    <div class="flex items-center px-3 pt-2.5 pb-2 border-b border-[#28282a] bg-[#141416] gap-1.5 shrink-0">
      <button
        type="button"
        id="tab-btn-now-playing"
        class="media-nav-tab flex-1 py-1.5 px-2 rounded-lg text-xs font-medium transition-all text-center cursor-pointer bg-[#242428] text-white shadow-sm flex items-center justify-center gap-1.5"
      >
        <span class="material-symbols-outlined text-[15px]">play_circle</span>
        <span>Now Playing</span>
      </button>

      <button
        type="button"
        id="tab-btn-apps"
        class="media-nav-tab flex-1 py-1.5 px-2 rounded-lg text-xs font-medium transition-all text-center cursor-pointer text-neutral-400 hover:text-white hover:bg-[#202022] flex items-center justify-center gap-1.5"
      >
        <span class="material-symbols-outlined text-[15px]">apps</span>
        <span>Quick Apps</span>
      </button>
    </div>

    <!-- Scrollable Content Body -->
    <div id="media-content-scroll" class="flex-1 overflow-y-auto px-4 py-4 space-y-4 custom-scrollbar" style="scrollbar-width: thin;">
      <!-- 1. NOW PLAYING SECTION -->
      <section id="section-now-playing" class="space-y-4">
        <!-- Media Visual Card -->
        <div class="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#222226] via-[#1c1c1f] to-[#161618] border border-[#2e2e32] p-4 shadow-lg">
          <!-- Top Row: Domain / Source Badge & Jump Button -->
          <div class="flex items-center justify-between mb-3 relative z-10">
            <div class="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[#141416]/90 border border-[#38383c] text-[11px] font-mono text-neutral-300">
              <span id="now-playing-icon" class="material-symbols-outlined text-[14px] text-neutral-300">web</span>
              <span id="now-playing-domain" class="truncate max-w-[170px]">Browser Media</span>
            </div>

            <button
              type="button"
              id="btn-media-jump-tab"
              title="Jump to active tab"
              class="w-6 h-6 rounded-md flex items-center justify-center text-neutral-400 hover:text-white hover:bg-[#2e2e34] transition-colors cursor-pointer"
            >
              <span class="material-symbols-outlined text-[15px]">open_in_new</span>
            </button>
          </div>

          <!-- Artwork / Equalizer Banner -->
          <div class="flex items-center gap-3.5 mb-3.5 relative z-10">
            <div id="now-playing-artwork" class="w-14 h-14 rounded-xl bg-[#2b2b30] border border-[#3f3f46] flex items-center justify-center text-neutral-300 shadow-inner shrink-0 relative overflow-hidden">
              <img id="now-playing-artwork-img" class="hidden absolute inset-0 w-full h-full object-cover object-center z-10 select-none pointer-events-none" alt="" draggable="false" />
              <span id="now-playing-artwork-icon" class="material-symbols-outlined text-[24px] transition-colors">music_note</span>
            </div>

            <div class="flex-1 min-w-0">
              <h3 id="now-playing-title" class="text-sm font-semibold text-white tracking-tight truncate leading-tight">
                No active tab media
              </h3>
              <p id="now-playing-sub" class="text-xs text-neutral-400 truncate mt-1">
                Open any media site
              </p>
            </div>
          </div>

          <!-- Timeline Slider -->
          <div class="space-y-1.5 relative z-10">
            <div class="relative w-full flex items-center">
              <input
                type="range"
                id="media-seek-slider"
                min="0"
                max="100"
                value="0"
                class="w-full h-1.5 bg-[#333338] rounded-lg appearance-none cursor-pointer accent-white"
              />
            </div>
            <div class="flex items-center justify-between text-[10px] font-mono text-neutral-400">
              <span id="media-time-current">0:00</span>
              <span id="media-time-total">--:--</span>
            </div>
          </div>

          <!-- Playback Controls -->
          <div class="flex items-center justify-center gap-3 mt-3.5 pt-2 border-t border-[#2e2e34]/70 relative z-10">
            <!-- Prev Button -->
            <button
              type="button"
              id="btn-media-prev"
              title="Previous Track (Seek -10s)"
              class="w-9 h-9 rounded-xl flex items-center justify-center text-[#e5e2e1] hover:text-white hover:bg-[#2f2f35] active:scale-95 transition-all cursor-pointer"
            >
              <span class="material-symbols-outlined text-[20px]">skip_previous</span>
            </button>

            <!-- Play / Pause Main Button -->
            <button
              type="button"
              id="btn-media-play-pause"
              title="Play / Pause"
              class="w-12 h-12 rounded-full bg-[#e5e2e1] hover:bg-white text-black shadow-lg shadow-black/30 flex items-center justify-center active:scale-95 transition-all cursor-pointer font-bold"
            >
              <span id="media-play-icon" class="material-symbols-outlined text-[28px]">play_arrow</span>
            </button>

            <!-- Next Button -->
            <button
              type="button"
              id="btn-media-next"
              title="Next Track (Seek +10s)"
              class="w-9 h-9 rounded-xl flex items-center justify-center text-[#e5e2e1] hover:text-white hover:bg-[#2f2f35] active:scale-95 transition-all cursor-pointer"
            >
              <span class="material-symbols-outlined text-[20px]">skip_next</span>
            </button>
          </div>
        </div>

        <!-- Rust Cava Audio Visualizer -->
        <canvas
          id="media-visualizer-canvas"
          class="w-full h-[56px] block"
        ></canvas>

        <!-- Volume Bar -->
        <div class="rounded-xl bg-[#1b1b1e] border border-[#2b2b2e] p-3">
          <div class="flex items-center gap-2.5">
            <button
              type="button"
              id="btn-media-mute"
              title="Mute / Unmute"
              class="text-neutral-400 hover:text-white transition-colors cursor-pointer"
            >
              <span id="media-volume-icon" class="material-symbols-outlined text-[19px]">${
                clampedInitialPct === 0
                  ? "volume_off"
                  : clampedInitialPct < 50
                    ? "volume_down"
                    : "volume_up"
              }</span>
            </button>
            <input
              type="range"
              id="media-volume-slider"
              min="0"
              max="100"
              value="${clampedInitialPct}"
              class="flex-1 h-1.5 bg-[#333338] rounded-lg appearance-none cursor-pointer accent-[#f85e2a]"
            />
            <span id="media-volume-label" class="text-[11px] font-mono text-neutral-400 w-8 text-right">${clampedInitialPct}%</span>
          </div>
        </div>

        <!-- Picture-in-Picture Button -->
        <button
          type="button"
          id="btn-media-pip"
          title="Picture-in-Picture"
          class="w-full rounded-xl bg-[#1b1b1e] hover:bg-[#242429] border border-[#2b2b2e] hover:border-[#f85e2a]/50 px-3 py-2.5 flex items-center justify-between text-xs font-medium text-[#e5e2e1] transition-all cursor-pointer active:scale-[0.99]"
        >
          <span class="material-symbols-outlined text-[18px] text-[#ffb59e]">picture_in_picture_alt</span>
          <span>Picture-in-Picture</span>
        </button>
      </section>

      <!-- 2. QUICK STREAMING APPS SECTION -->
      <section id="section-apps" class="space-y-3 hidden">
        <div class="flex items-center justify-between px-1">
          <label class="text-[11px] font-mono font-semibold uppercase tracking-wider text-neutral-400">Launch Apps</label>
          <button
            type="button"
            id="btn-add-quick-app"
            title="Add custom app"
            class="w-6 h-6 rounded-md bg-[#242428] hover:bg-[#f85e2a] hover:text-black text-neutral-300 flex items-center justify-center transition-all cursor-pointer active:scale-95"
          >
            <span class="material-symbols-outlined text-[16px]">add</span>
          </button>
        </div>

        <!-- Add Custom App Inline Form -->
        <form id="add-quick-app-form" class="hidden p-3 rounded-xl bg-[#1a1a1d] border border-[#2c2c30] space-y-2.5">
          <div class="space-y-1.5">
            <input
              type="text"
              id="quick-app-name-input"
              placeholder="App name (e.g. Spotify)"
              required
              class="w-full px-2.5 py-1.5 rounded-lg bg-[#121214] border border-[#2c2c30] focus:border-[#f85e2a] outline-none text-xs text-white placeholder-neutral-500"
            />
            <input
              type="text"
              id="quick-app-url-input"
              placeholder="URL (e.g. open.spotify.com)"
              required
              class="w-full px-2.5 py-1.5 rounded-lg bg-[#121214] border border-[#2c2c30] focus:border-[#f85e2a] outline-none text-xs text-white placeholder-neutral-500"
            />
          </div>
          <div class="flex items-center justify-end gap-2">
            <button
              type="button"
              id="btn-cancel-quick-app"
              class="px-2.5 py-1 rounded-lg bg-[#242428] hover:bg-[#2d2d32] text-xs text-neutral-300 cursor-pointer transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              class="px-3 py-1 rounded-lg bg-[#f85e2a] hover:bg-[#ff7240] text-black text-xs font-semibold cursor-pointer transition-colors"
            >
              Add
            </button>
          </div>
        </form>

        <div class="grid grid-cols-1 gap-2.5" id="streaming-apps-list">
          <!-- Dynamically populated -->
        </div>
      </section>
    </div>
  `;

  if (document.body) {
    document.body.appendChild(sidebar);
  } else {
    window.addEventListener("DOMContentLoaded", () => {
      document.body.appendChild(sidebar);
    });
  }

  // Element selectors
  const btnClose = sidebar.querySelector("#btn-close-media") as HTMLButtonElement;
  const headerIcon = sidebar.querySelector("#media-header-icon") as HTMLElement;
  const headerSub = sidebar.querySelector("#media-header-sub") as HTMLElement;

  // Nav buttons
  const tabBtnNowPlaying = sidebar.querySelector("#tab-btn-now-playing") as HTMLButtonElement;
  const tabBtnApps = sidebar.querySelector("#tab-btn-apps") as HTMLButtonElement;

  // Sections
  const secNowPlaying = sidebar.querySelector("#section-now-playing") as HTMLElement;
  const secApps = sidebar.querySelector("#section-apps") as HTMLElement;

  // Now Playing Controls
  const npTitle = sidebar.querySelector("#now-playing-title") as HTMLElement;
  const npSub = sidebar.querySelector("#now-playing-sub") as HTMLElement;
  const npDomain = sidebar.querySelector("#now-playing-domain") as HTMLElement;
  const npIcon = sidebar.querySelector("#now-playing-icon") as HTMLElement;
  const artworkImg = sidebar.querySelector("#now-playing-artwork-img") as HTMLImageElement | null;
  const artworkIcon = sidebar.querySelector("#now-playing-artwork-icon") as HTMLElement | null;

  const applyArtworkUI = (artwork?: string) => {
    const nextUrl = artwork?.trim() || "";
    if (!artworkImg || !artworkIcon) return;
    if (!nextUrl) {
      artworkImg.classList.add("hidden");
      artworkImg.removeAttribute("src");
      artworkIcon.style.display = "";
      return;
    }
    if (artworkImg.getAttribute("src") !== nextUrl) {
      artworkImg.src = nextUrl;
    }
    artworkImg.classList.remove("hidden");
    artworkIcon.style.display = "none";
  };

  artworkImg?.addEventListener("error", () => {
    artworkImg.classList.add("hidden");
    if (artworkIcon) artworkIcon.style.display = "";
  });
  const btnJumpTab = sidebar.querySelector("#btn-media-jump-tab") as HTMLButtonElement;
  const seekSlider = sidebar.querySelector("#media-seek-slider") as HTMLInputElement;
  const timeCurrent = sidebar.querySelector("#media-time-current") as HTMLElement;
  const timeTotal = sidebar.querySelector("#media-time-total") as HTMLElement;
  const btnPlayPause = sidebar.querySelector("#btn-media-play-pause") as HTMLButtonElement;
  const playIcon = sidebar.querySelector("#media-play-icon") as HTMLElement;
  const btnPrev = sidebar.querySelector("#btn-media-prev") as HTMLButtonElement;
  const btnNext = sidebar.querySelector("#btn-media-next") as HTMLButtonElement;
  const btnMute = sidebar.querySelector("#btn-media-mute") as HTMLButtonElement;
  const btnPip = sidebar.querySelector("#btn-media-pip") as HTMLButtonElement | null;
  const volumeIcon = sidebar.querySelector("#media-volume-icon") as HTMLElement;
  const volumeSlider = sidebar.querySelector("#media-volume-slider") as HTMLInputElement;
  const volumeLabel = sidebar.querySelector("#media-volume-label") as HTMLElement;

  // Streaming apps list & add form
  const appsList = sidebar.querySelector("#streaming-apps-list") as HTMLElement;
  const btnAddQuickApp = sidebar.querySelector("#btn-add-quick-app") as HTMLButtonElement;
  const addQuickAppForm = sidebar.querySelector("#add-quick-app-form") as HTMLFormElement;
  const quickAppNameInput = sidebar.querySelector("#quick-app-name-input") as HTMLInputElement;
  const quickAppUrlInput = sidebar.querySelector("#quick-app-url-input") as HTMLInputElement;
  const btnCancelQuickApp = sidebar.querySelector("#btn-cancel-quick-app") as HTMLButtonElement;

  // Render Quick Apps List
  function renderStreamingApps() {
    if (!appsList) return;
    const allApps: QuickApp[] = [...DEFAULT_QUICK_APPS, ...customApps];
    appsList.innerHTML = allApps.map((app, index) => {
      const customIdx = index - DEFAULT_QUICK_APPS.length;
      const safeName = escapeHtml(app.name);
      const safeUrl = escapeHtml(app.url);
      const safeDesc = escapeHtml(app.desc);
      return `
      <div class="p-3 rounded-xl bg-[#1a1a1d] border border-[#2c2c30] hover:border-[#3e3e44] transition-all flex items-center justify-between group">
        <div class="flex items-center gap-3 min-w-0">
          <div class="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 bg-[#242428] text-white shadow-sm" style="color: ${escapeHtml(app.color)};">
            <span class="material-symbols-outlined text-[20px]">${escapeHtml(app.icon)}</span>
          </div>
          <div class="min-w-0">
            <h4 class="text-xs font-semibold text-white tracking-tight truncate">${safeName}</h4>
            <p class="text-[11px] text-neutral-400 mt-0.5 truncate max-w-[155px]">${safeDesc}</p>
          </div>
        </div>

        <div class="flex items-center gap-1.5 shrink-0">
          ${
            app.custom
              ? `<button
                  type="button"
                  data-remove-idx="${customIdx}"
                  title="Remove app"
                  class="btn-remove-app w-7 h-7 rounded-lg text-neutral-500 hover:text-red-400 hover:bg-[#27272b] flex items-center justify-center transition-colors cursor-pointer"
                >
                  <span class="material-symbols-outlined text-[15px]">delete</span>
                </button>`
              : ""
          }
          <button
            type="button"
            data-app-url="${safeUrl}"
            data-app-name="${safeName}"
            class="btn-launch-app px-2.5 py-1.5 rounded-lg bg-[#27272b] hover:bg-[#f85e2a] hover:text-black text-xs font-medium text-neutral-200 transition-all cursor-pointer flex items-center gap-1 active:scale-95"
          >
            <span>Open</span>
            <span class="material-symbols-outlined text-[14px]">arrow_forward</span>
          </button>
        </div>
      </div>
    `;
    }).join("");

    appsList.querySelectorAll(".btn-launch-app").forEach((btn) => {
      btn.addEventListener("click", () => {
        const url = btn.getAttribute("data-app-url");
        const name = btn.getAttribute("data-app-name");
        if (url) {
          onOpenUrl?.(url, name || "Music");
        }
      });
    });

    appsList.querySelectorAll(".btn-remove-app").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idxStr = btn.getAttribute("data-remove-idx");
        if (idxStr === null) return;
        const idx = parseInt(idxStr, 10);
        if (!Number.isNaN(idx) && idx >= 0 && idx < customApps.length) {
          customApps.splice(idx, 1);
          saveCustomApps(customApps);
          renderStreamingApps();
        }
      });
    });
  }

  btnAddQuickApp?.addEventListener("click", () => {
    if (!addQuickAppForm) return;
    const isHidden = addQuickAppForm.classList.contains("hidden");
    if (isHidden) {
      addQuickAppForm.classList.remove("hidden");
      quickAppNameInput?.focus();
    } else {
      addQuickAppForm.classList.add("hidden");
    }
  });

  btnCancelQuickApp?.addEventListener("click", () => {
    addQuickAppForm?.classList.add("hidden");
    addQuickAppForm?.reset();
  });

  addQuickAppForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    const name = quickAppNameInput?.value.trim();
    let url = quickAppUrlInput?.value.trim();
    if (!name || !url) return;

    if (!/^https?:\/\//i.test(url)) {
      url = `https://${url}`;
    }

    let desc = url;
    try {
      desc = new URL(url).hostname.replace(/^www\./, "");
    } catch {}

    customApps.push({
      name,
      url,
      icon: "language",
      color: "#f85e2a",
      desc,
      custom: true,
    });
    saveCustomApps(customApps);
    renderStreamingApps();
    addQuickAppForm.reset();
    addQuickAppForm.classList.add("hidden");
  });

  // Navigation tab switcher
  function switchTab(section: "now-playing" | "apps") {
    activeSection = section;
    if (headerSub) {
      headerSub.textContent =
        activeSection === "now-playing" ? "Tab control & playback" : "Quick app shortcuts";
    }
    const tabs = [
      { id: "now-playing", btn: tabBtnNowPlaying, sec: secNowPlaying },
      { id: "apps", btn: tabBtnApps, sec: secApps },
    ];

    tabs.forEach((t) => {
      if (t.id === section) {
        t.btn.classList.add("bg-[#242428]", "text-white", "shadow-sm");
        t.btn.classList.remove("text-neutral-400", "hover:text-white", "hover:bg-[#202022]");
        t.sec.classList.remove("hidden");
      } else {
        t.btn.classList.remove("bg-[#242428]", "text-white", "shadow-sm");
        t.btn.classList.add("text-neutral-400", "hover:text-white", "hover:bg-[#202022]");
        t.sec.classList.add("hidden");
      }
    });
    syncVisualizerLifecycle();
  }

  tabBtnNowPlaying?.addEventListener("click", () => switchTab("now-playing"));
  tabBtnApps?.addEventListener("click", () => switchTab("apps"));

  // Overall Media State Notification (updates dock indicator)
  function notifyOverallMediaState() {
    const isAnyPlaying = isTabMediaPlaying;
    onMediaStateChange?.(isAnyPlaying);

    if (artworkIcon) {
      artworkIcon.classList.toggle("text-[#f85e2a]", isAnyPlaying);
    }

    if (headerIcon) {
      headerIcon.textContent = "music_note";
      headerIcon.classList.toggle("text-[#f85e2a]", isAnyPlaying);
    }
  }

  function syncVolumeUI(volumeNorm: number, muted: boolean) {
    const volPct = Math.round(Math.max(0, Math.min(1, volumeNorm)) * 100);
    const displayedPct = muted ? 0 : volPct;
    if (volumeSlider) volumeSlider.value = String(displayedPct);
    if (volumeLabel) volumeLabel.textContent = `${displayedPct}%`;
    if (volumeIcon) {
      volumeIcon.textContent =
        muted || volPct === 0
          ? "volume_off"
          : volPct < 50
            ? "volume_down"
            : "volume_up";
    }
  }

  function schedulePersistVolume(volPct: number) {
    if (volumePersistTimer !== null) {
      window.clearTimeout(volumePersistTimer);
    }
    volumePersistTimer = window.setTimeout(() => {
      volumePersistTimer = null;
      onVolumeChange?.(volPct);
      void ipc.setMediaVolume(volPct, true);
    }, 250);
  }

  // Tab Playback Control Event Handlers
  btnPlayPause?.addEventListener("click", async () => {
    isTabMediaPlaying = !isTabMediaPlaying;
    if (playIcon) {
      playIcon.textContent = isTabMediaPlaying ? "pause" : "play_arrow";
    }
    await ipc.mediaCommand("play_pause", getMediaTargetTabId());
    notifyOverallMediaState();
  });

  btnPrev?.addEventListener("click", async () => {
    await ipc.mediaCommand("prev", getMediaTargetTabId());
  });

  btnNext?.addEventListener("click", async () => {
    await ipc.mediaCommand("next", getMediaTargetTabId());
  });

  seekSlider?.addEventListener("pointerdown", () => {
    isSeeking = true;
  });
  seekSlider?.addEventListener("pointerup", () => {
    isSeeking = false;
  });
  seekSlider?.addEventListener("change", () => {
    isSeeking = false;
  });

  seekSlider?.addEventListener("input", async () => {
    const val = parseFloat(seekSlider.value) / 100;
    tabMediaSeek = val;
    if (timeCurrent) {
      const refDuration = tabMediaDuration > 0 ? tabMediaDuration : 180;
      timeCurrent.textContent = formatTime(tabMediaSeek * refDuration);
    }
    if (timeTotal && timeTotal.textContent === "--:--" && tabMediaDuration > 0) {
      timeTotal.textContent = formatTime(tabMediaDuration);
    }
    await ipc.mediaCommand("seek", getMediaTargetTabId(), val);
  });

  btnMute?.addEventListener("click", async () => {
    isTabMediaMuted = !isTabMediaMuted;
    syncVolumeUI(tabMediaVolume, isTabMediaMuted);
    await ipc.mediaCommand("mute", getMediaTargetTabId());
  });

  btnPip?.addEventListener("click", async () => {
    await ipc.mediaCommand("pip", getMediaTargetTabId());
  });

  volumeSlider?.addEventListener("pointerdown", () => {
    isAdjustingVolume = true;
  });
  volumeSlider?.addEventListener("pointerup", () => {
    isAdjustingVolume = false;
  });
  volumeSlider?.addEventListener("change", async () => {
    isAdjustingVolume = false;
    const val = Math.max(0, Math.min(100, parseInt(volumeSlider.value, 10) || 0));
    if (volumePersistTimer !== null) {
      window.clearTimeout(volumePersistTimer);
      volumePersistTimer = null;
    }
    onVolumeChange?.(val);
    await ipc.setMediaVolume(val, true);
  });

  volumeSlider?.addEventListener("input", async () => {
    const val = Math.max(0, Math.min(100, parseInt(volumeSlider.value, 10) || 0));
    tabMediaVolume = val / 100;
    isTabMediaMuted = val === 0;
    syncVolumeUI(tabMediaVolume, isTabMediaMuted);
    schedulePersistVolume(val);
    await ipc.mediaCommand("volume", getMediaTargetTabId(), tabMediaVolume);
  });

  btnJumpTab?.addEventListener("click", () => {
    const targetId = getMediaTargetTabId();
    if (targetId) {
      onActivateTab?.(targetId);
    }
  });

  btnClose?.addEventListener("click", () => {
    hide();
    onClose?.();
  });

  function resetMediaProgressUI() {
    isTabMediaPlaying = false;
    tabMediaDuration = 0;
    tabMediaSeek = 0;
    isTabMediaMuted = tabMediaVolume === 0;
    applyArtworkUI("");
    if (playIcon) playIcon.textContent = "play_arrow";
    if (seekSlider && !isSeeking) seekSlider.value = "0";
    if (timeCurrent) timeCurrent.textContent = "0:00";
    if (timeTotal) timeTotal.textContent = "--:--";
    if (!isAdjustingVolume) {
      syncVolumeUI(tabMediaVolume, isTabMediaMuted);
    }
    notifyOverallMediaState();
  }

  function updateMediaState(state: WebviewMediaState) {
    if (!state.hasMedia) {
      if (!state.tabId || state.tabId === mediaSourceTabId) {
        mediaSourceTabId = null;
        resetMediaProgressUI();
        updateTabInfo(activeTabReference);
      }
      return;
    }

    if (state.tabId) {
      mediaSourceTabId = state.tabId;
    }
    isTabMediaPlaying = state.isPlaying;
    isTabMediaMuted = state.muted;
    tabMediaDuration = state.duration > 0 ? state.duration : 0;

    if (playIcon) {
      playIcon.textContent = isTabMediaPlaying ? "pause" : "play_arrow";
    }

    if (!isSeeking) {
      const pct =
        tabMediaDuration > 0
          ? Math.max(0, Math.min(100, (state.currentTime / tabMediaDuration) * 100))
          : 0;
      if (seekSlider) seekSlider.value = pct.toFixed(1);
      if (timeCurrent) timeCurrent.textContent = formatTime(state.currentTime);
    }

    if (timeTotal) {
      timeTotal.textContent = tabMediaDuration > 0 ? formatTime(tabMediaDuration) : "--:--";
    }

    if (!isAdjustingVolume) {
      syncVolumeUI(tabMediaVolume, isTabMediaMuted);
    }

    if (state.title && npTitle) {
      npTitle.textContent = state.title;
    }
    if (state.artist && npSub) {
      npSub.textContent = state.artist;
    }
    applyArtworkUI(state.artwork);

    notifyOverallMediaState();
  }

  function updateTabInfo(tab: MinimizedTab | null) {
    activeTabReference = tab;
    if (mediaSourceTabId) {
      return;
    }
    if (!tab) {
      if (npTitle) npTitle.textContent = "No active tab media";
      if (npSub) npSub.textContent = "Open any media site";
      if (npDomain) npDomain.textContent = "Browser Media";
      if (npIcon) npIcon.textContent = "web";
      return;
    }

    const title = tab.title || "Untitled Tab";
    const url = tab.url || tab.leftUrl || "";

    if (npTitle) npTitle.textContent = title;

    try {
      const parsed = new URL(url);
      const host = parsed.hostname.replace(/^www\./, "");
      if (npDomain) npDomain.textContent = host;

      if (host.includes("youtube") || host.includes("youtu.be")) {
        if (npIcon) npIcon.textContent = "smart_display";
        if (npSub) npSub.textContent = "YouTube Video Playback";
      } else if (host.includes("spotify")) {
        if (npIcon) npIcon.textContent = "library_music";
        if (npSub) npSub.textContent = "Spotify Web Player";
      } else if (host.includes("soundcloud")) {
        if (npIcon) npIcon.textContent = "cloud";
        if (npSub) npSub.textContent = "SoundCloud Audio Stream";
      } else {
        if (npIcon) npIcon.textContent = "language";
        if (npSub) npSub.textContent = `${host} Web Media`;
      }
    } catch {
      if (npDomain) npDomain.textContent = "Active Tab";
      if (npSub) npSub.textContent = title;
    }
  }

  // =========================================================================
  // Rust Cava-Style Audio Spectrum Visualizer
  // =========================================================================
  const VIZ_BAR_COUNT = 28;
  const vizCanvas = sidebar.querySelector("#media-visualizer-canvas") as HTMLCanvasElement | null;

  let vizRunning = false;
  let vizRafId: number | null = null;
  let vizFetching = false;
  let vizBars: number[] = new Array(VIZ_BAR_COUNT).fill(0);
  let vizPeaks: number[] = new Array(VIZ_BAR_COUNT).fill(0);

  function resolveVizColors(): { accent: string; accentMid: string; accentSoft: string } {
    const root = document.documentElement;
    if (root.dataset.forbidden === "true") {
      return { accent: "#a855f7", accentMid: "#c084fc", accentSoft: "#e9d5ff" };
    }
    const cs = getComputedStyle(root);
    const accent = cs.getPropertyValue("--yt-accent").trim() || "#f85e2a";
    const accentMid = cs.getPropertyValue("--yt-accent-2").trim() || "#ff7843";
    const accentSoft = cs.getPropertyValue("--yt-accent-soft").trim() || "#ffb59e";
    return { accent, accentMid, accentSoft };
  }

  function drawRoundedRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ) {
    const radius = Math.min(r, w / 2, h / 2);
    if (radius <= 0) {
      ctx.fillRect(x, y, w, h);
      return;
    }
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
    ctx.fill();
  }

  function renderVisualizerFrame() {
    if (!vizCanvas) return;
    const rect = vizCanvas.getBoundingClientRect();
    const cssW = Math.max(120, Math.round(rect.width || 296));
    const cssH = Math.max(40, Math.round(rect.height || 64));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);

    if (vizCanvas.width !== targetW || vizCanvas.height !== targetH) {
      vizCanvas.width = targetW;
      vizCanvas.height = targetH;
    }

    const ctx = vizCanvas.getContext("2d");
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cssW, cssH);

    const { accent, accentMid, accentSoft } = resolveVizColors();
    const padX = 4;
    const padY = 4;
    const usableW = cssW - padX * 2;
    const usableH = cssH - padY * 2;
    const count = vizBars.length || VIZ_BAR_COUNT;
    const gap = 3;
    const barW = Math.max(2, (usableW - gap * (count - 1)) / count);

    const grad = ctx.createLinearGradient(0, cssH - padY, 0, padY);
    grad.addColorStop(0, accent);
    grad.addColorStop(0.6, accentMid);
    grad.addColorStop(1, accentSoft);

    for (let i = 0; i < count; i++) {
      const v = Math.max(0, Math.min(1, vizBars[i] ?? 0));
      // Smooth falling peak cap
      if (v >= vizPeaks[i]) {
        vizPeaks[i] = v;
      } else {
        vizPeaks[i] = Math.max(v, vizPeaks[i] - 0.012);
      }

      const x = padX + i * (barW + gap);
      const barH = Math.max(2.5, v * usableH);
      const y = cssH - padY - barH;
      ctx.fillStyle = v > 0.02 ? grad : "rgba(255, 255, 255, 0.09)";
      drawRoundedRect(ctx, x, y, barW, barH, Math.min(3, barW / 2));

      // Floating peak cap
      if (vizPeaks[i] > 0.04) {
        const capY = Math.max(padY, cssH - padY - vizPeaks[i] * usableH - 2.5);
        ctx.fillStyle = accentSoft;
        ctx.globalAlpha = 0.78;
        drawRoundedRect(ctx, x, capY, barW, 2, 1);
        ctx.globalAlpha = 1;
      }
    }

    ctx.restore();
  }

  function visualizerTick() {
    if (!vizRunning) return;

    if (!vizFetching) {
      vizFetching = true;
      void ipc
        .visualizerGetFrame()
        .then((frame) => {
          if (Array.isArray(frame?.bars) && frame.bars.length > 0) {
            if (vizBars.length !== frame.bars.length) {
              vizBars = new Array(frame.bars.length).fill(0);
              vizPeaks = new Array(frame.bars.length).fill(0);
            }
            for (let i = 0; i < frame.bars.length; i++) {
              vizBars[i] = frame.bars[i];
            }
          }
        })
        .catch(() => {})
        .finally(() => {
          vizFetching = false;
        });
    }

    renderVisualizerFrame();
    vizRafId = window.requestAnimationFrame(visualizerTick);
  }

  function startVisualizer() {
    if (vizRunning) return;
    vizRunning = true;
    void ipc.visualizerStart(VIZ_BAR_COUNT);
    renderVisualizerFrame();
    vizRafId = window.requestAnimationFrame(visualizerTick);
  }

  function stopVisualizer() {
    if (!vizRunning) return;
    vizRunning = false;
    if (vizRafId !== null) {
      window.cancelAnimationFrame(vizRafId);
      vizRafId = null;
    }
    vizFetching = false;
    vizBars.fill(0);
    vizPeaks.fill(0);
    void ipc.visualizerStop();
  }

  function syncVisualizerLifecycle() {
    if (isDrawerVisible && activeSection === "now-playing") {
      startVisualizer();
    } else {
      stopVisualizer();
    }
  }

  function show() {
    isDrawerVisible = true;
    sidebar.classList.remove("hidden");
    syncVisualizerLifecycle();
  }

  function hide() {
    isDrawerVisible = false;
    sidebar.classList.add("hidden");
    syncVisualizerLifecycle();
  }

  function toggle() {
    if (isDrawerVisible) {
      hide();
    } else {
      show();
    }
  }

  function setLeftOffset(offset: number) {
    sidebar.style.left = `${offset}px`;
  }

  // Initial render of quick apps
  renderStreamingApps();

  return {
    element: sidebar,
    show,
    hide,
    toggle,
    isOpen: () => isDrawerVisible,
    setLeftOffset,
    updateActiveTab: updateTabInfo,
    updateMediaState,
    destroy: () => {
      stopVisualizer();
      if (volumePersistTimer !== null) {
        window.clearTimeout(volumePersistTimer);
      }
      sidebar.remove();
    },
  };
}
