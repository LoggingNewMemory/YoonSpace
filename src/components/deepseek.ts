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

export interface DeepSeekController {
  closePopover: () => void;
  isOpen: () => boolean;
}

export const DEEPSEEK_FISH_SVG = `<svg viewBox="0 0 24 24" class="w-[17px] h-[17px] pointer-events-none" aria-hidden="true">
  <path fill="currentColor" d="M21.2 11.8c-1.5 3.9-5.2 6.6-9.6 6.6-4 0-7.5-2.2-9.1-5.4h4.3l-2.4-3c1.6-2.4 4.1-3.8 7.2-3.8 4.3 0 8 2.7 9.6 5.6Z"/>
  <path fill="currentColor" d="M21.2 11.8 23 8.3v7.2l-1.8-3.7Z"/>
  <circle cx="8.4" cy="10.7" r="1.05" fill="#171718"/>
  <path d="M4.9 15.4c.9 1.7 2.4 3 4.2 3.8" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" fill="none" opacity="0.7"/>
</svg>`;

export function initDeepSeekUI(
  button: HTMLButtonElement,
  onToggle?: (isOpen: boolean) => void
): DeepSeekController {
  const sidebar = document.createElement("aside");
  sidebar.id = "yoonspace-deepseek-sidebar";
  sidebar.className =
    "hidden fixed right-0 top-[80px] bottom-0 z-40 w-[360px] flex flex-col border-l border-[#2e2e30] bg-[#171718] text-[#e5e2e1] shadow-2xl select-none overflow-hidden";
  sidebar.style.top = "80px";

  sidebar.innerHTML = `
    <!-- Header -->
    <div class="h-12 px-4 flex items-center justify-between border-b border-[#2e2e30] bg-[#1a1a1c] shrink-0">
      <div class="flex items-center gap-2.5 min-w-0">
        <h2 class="text-sm font-semibold text-white tracking-tight">DeepSeek</h2>
      </div>
      <div class="flex items-center gap-1 shrink-0">
        <button
          type="button"
          id="btn-deepseek-reload"
          aria-label="Reload DeepSeek website"
          title="Reload DeepSeek website"
          class="w-7 h-7 rounded-lg flex items-center justify-center text-[#9c9a98] hover:text-[#e5e2e1] hover:bg-[#28282b] active:scale-95 transition-all cursor-pointer"
        >
          <span id="deepseek-reload-icon" class="material-symbols-outlined text-[18px]">refresh</span>
        </button>
        <button
          type="button"
          id="btn-close-deepseek"
          aria-label="Close DeepSeek"
          title="Close DeepSeek"
          class="w-7 h-7 rounded-lg flex items-center justify-center text-[#9c9a98] hover:text-[#e5e2e1] hover:bg-[#28282b] active:scale-95 transition-all cursor-pointer"
        >
          <span class="material-symbols-outlined text-[18px]">close</span>
        </button>
      </div>
    </div>

    <!-- Ask bar -->
    <div class="px-3 pt-2.5 pb-0.5 border-b border-[#2a2a2e] bg-[#1a1a1c] space-y-2.5 shrink-0">
      <div class="flex items-center gap-2">
        <input
          id="deepseek-ask-input"
          type="text"
          autocomplete="off"
          spellcheck="false"
          placeholder="Ask DeepSeek about this page..."
          class="flex-1 min-w-0 h-8 px-3 rounded-lg bg-[#171719] border border-[#34343a] focus:border-[#4D6BFE] focus:ring-1 focus:ring-[#4D6BFE] outline-none text-xs text-[#e5e2e1] placeholder-neutral-600"
        />
        <button
          type="button"
          id="btn-deepseek-ask"
          title="Send to DeepSeek"
          aria-label="Send to DeepSeek"
          class="h-8 w-8 rounded-lg bg-[#4D6BFE] hover:bg-[#3f5be8] active:scale-95 text-white flex items-center justify-center shrink-0 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <span id="deepseek-ask-icon" class="material-symbols-outlined text-[17px]">arrow_upward</span>
        </button>
      </div>
      <button
        type="button"
        id="btn-deepseek-summarize"
        title="Summarize the current page with DeepSeek"
        class="w-full h-8 px-3 rounded-lg bg-[#4D6BFE]/15 hover:bg-[#4D6BFE]/25 border border-[#4D6BFE]/30 text-xs font-semibold text-[#9db0ff] hover:text-white flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
      >
        Summarize
      </button>
      <div id="deepseek-notice" class="hidden text-[10px] leading-snug px-0.5"></div>
    </div>

    <!-- Embedded DeepSeek website view is positioned over this area -->
    <div id="deepseek-webview-spacer" class="flex-1 min-h-0 bg-[#171718] flex items-center justify-center overflow-hidden">
      <span class="text-[11px] text-neutral-500">Loading DeepSeek…</span>
    </div>
  `;

  if (document.body) {
    document.body.appendChild(sidebar);
  } else {
    window.addEventListener("DOMContentLoaded", () => document.body.appendChild(sidebar));
  }

  const summarizeBtn = sidebar.querySelector("#btn-deepseek-summarize") as HTMLButtonElement;
  const reloadBtn = sidebar.querySelector("#btn-deepseek-reload") as HTMLButtonElement;
  const reloadIcon = sidebar.querySelector("#deepseek-reload-icon") as HTMLElement;
  const closeBtn = sidebar.querySelector("#btn-close-deepseek") as HTMLButtonElement;
  const askInput = sidebar.querySelector("#deepseek-ask-input") as HTMLInputElement;
  const askBtn = sidebar.querySelector("#btn-deepseek-ask") as HTMLButtonElement;
  const askIcon = sidebar.querySelector("#deepseek-ask-icon") as HTMLElement;
  const noticeEl = sidebar.querySelector("#deepseek-notice") as HTMLElement;
  const spacer = sidebar.querySelector("#deepseek-webview-spacer") as HTMLElement;

  let isAsking = false;
  let noticeTimer: number | null = null;
  let boundsFrame = 0;

  function setNotice(text: string, tone: "ok" | "error" | "info" = "info", autoHideMs = 0) {
    if (noticeTimer !== null) {
      window.clearTimeout(noticeTimer);
      noticeTimer = null;
    }
    if (!text) {
      noticeEl.classList.add("hidden");
      noticeEl.textContent = "";
      scheduleSyncBounds();
      return;
    }
    const toneClass =
      tone === "error" ? "text-[#f87171]" : tone === "ok" ? "text-[#8ea2ff]" : "text-neutral-400";
    noticeEl.className = `text-[10px] leading-snug px-0.5 ${toneClass}`;
    noticeEl.textContent = text;
    scheduleSyncBounds();
    if (autoHideMs > 0) {
      noticeTimer = window.setTimeout(() => {
        noticeTimer = null;
        noticeEl.classList.add("hidden");
        noticeEl.textContent = "";
        scheduleSyncBounds();
      }, autoHideMs);
    }
  }

  function currentSpacerRect(): { x: number; y: number; width: number; height: number } {
    const rect = spacer.getBoundingClientRect();
    return { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
  }

  function scheduleSyncBounds() {
    if (boundsFrame) {
      window.cancelAnimationFrame(boundsFrame);
      boundsFrame = 0;
    }
    boundsFrame = window.requestAnimationFrame(() => {
      boundsFrame = 0;
      if (sidebar.classList.contains("hidden")) return;
      const rect = currentSpacerRect();
      if (rect.width < 10 || rect.height < 10) return;
      void ipc.showDeepSeekView(rect);
    });
  }

  async function getActiveTabIds(): Promise<string[]> {
    const tabs = await ipc.listDeepSeekTabs();
    const active = tabs.find((tab) => tab.active) || tabs[0];
    return active ? [active.id] : [];
  }

  async function performAsk(promptOverride?: string) {
    if (isAsking) return;
    const text = (promptOverride ?? askInput.value).trim();
    if (!text) {
      askInput.focus();
      return;
    }

    const activeTabIds = await getActiveTabIds();

    isAsking = true;
    askInput.disabled = true;
    askBtn.disabled = true;
    askIcon.textContent = "progress_activity";
    askIcon.classList.add("animate-spin");

    const result = await ipc.deepseekAsk({
      prompt: text,
      tabIds: activeTabIds,
    });

    isAsking = false;
    askInput.disabled = false;
    askBtn.disabled = false;
    askIcon.textContent = "arrow_upward";
    askIcon.classList.remove("animate-spin");

    if (result.ok) {
      if (!promptOverride) askInput.value = "";
      const attached = result.attached_tabs ?? 0;
      setNotice(
        attached > 0
          ? `Sent to DeepSeek with ${attached} tab${attached === 1 ? "" : "s"} attached.`
          : "Sent to DeepSeek.",
        "ok",
        3500
      );
    } else {
      setNotice(result.error || "Could not send to DeepSeek.", "error");
    }
  }

  async function summarizeCurrentPage() {
    if (isAsking) return;
    await performAsk("Summarize this page. Give a concise overview and the key points.");
  }

  function openPopover() {
    sidebar.classList.remove("hidden");
    onToggle?.(true);
    scheduleSyncBounds();
  }

  function closePopover() {
    if (sidebar.classList.contains("hidden")) return;
    sidebar.classList.add("hidden");
    void ipc.hideDeepSeekView();
    onToggle?.(false);
  }

  function togglePopover() {
    if (sidebar.classList.contains("hidden")) openPopover();
    else closePopover();
  }

  button.addEventListener("click", (e) => {
    e.stopPropagation();
    togglePopover();
  });

  closeBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    closePopover();
  });

  reloadBtn.addEventListener("click", () => {
    reloadIcon.classList.add("animate-spin");
    void ipc.reloadDeepSeekView().finally(() => {
      window.setTimeout(() => reloadIcon.classList.remove("animate-spin"), 400);
    });
  });

  summarizeBtn.addEventListener("click", () => void summarizeCurrentPage());
  askBtn.addEventListener("click", () => void performAsk());
  askInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      if (!isAsking) void performAsk();
    }
  });
  askInput.addEventListener("input", () => {
    if (!noticeEl.classList.contains("hidden")) {
      const current = noticeEl.className;
      if (current.includes("text-[#f87171]")) {
        setNotice("", "info");
      }
    }
  });

  document.addEventListener("click", (e) => {
    if (sidebar.classList.contains("hidden")) return;
    const target = e.target as Node;
    if (!sidebar.contains(target) && !button.contains(target)) {
      closePopover();
    }
  });

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !sidebar.classList.contains("hidden")) {
      closePopover();
    }
  });

  window.addEventListener("resize", () => {
    if (!sidebar.classList.contains("hidden")) scheduleSyncBounds();
  });
  window.visualViewport?.addEventListener("resize", () => {
    if (!sidebar.classList.contains("hidden")) scheduleSyncBounds();
  });
  if (typeof ResizeObserver !== "undefined") {
    const observer = new ResizeObserver(() => {
      if (!sidebar.classList.contains("hidden")) scheduleSyncBounds();
    });
    observer.observe(sidebar);
    observer.observe(spacer);
  }

  return {
    closePopover,
    isOpen: () => !sidebar.classList.contains("hidden"),
  };
}
