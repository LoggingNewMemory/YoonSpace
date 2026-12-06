// YoonSpace - A lightweight browser for Engineers
// Copyright (C) 2026 Kana Wesley Yamada
//
// This program is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.

import { ipc } from "../services/ipc";
import type { ExtensionItem } from "../types";
import { escapeHtml } from "../utils/html";

export interface ExtensionsPageController {
  element: HTMLElement;
  show: () => void;
  hide: (onDone?: () => void, immediate?: boolean) => void;
  isOpen: () => boolean;
  setLeftOffset: (offset: number) => void;
  destroy: () => void;
}

export function createExtensionsPage(onBackToSettings: () => void): ExtensionsPageController {
  const container = document.createElement("div");
  container.id = "yoonspace-extensions-page";
  container.className =
    "hidden fixed top-[80px] right-0 bottom-0 z-30 bg-[#0d0d0f] text-[#e5e2e1] overflow-y-auto custom-scrollbar select-none transition-[left,opacity] duration-200 ease-out opacity-0";
  container.style.left = "64px";

  let isVisible = false;
  let hideTimer: number | null = null;

  container.innerHTML = `
    <div class="max-w-4xl mx-auto px-6 py-8 pb-20 space-y-6">
      <!-- Header -->
      <div class="flex items-center justify-between gap-4 border-b border-[#242428] pb-5">
        <div class="flex items-center gap-3">
          <button
            type="button"
            id="btn-extensions-back"
            title="Back to Settings"
            class="w-9 h-9 rounded-xl bg-[#1a1a1e] hover:bg-[#26262c] border border-[#2c2c34] flex items-center justify-center text-[#c4c2c0] hover:text-white transition-all cursor-pointer shrink-0"
          >
            <span class="material-symbols-outlined text-[20px]">arrow_back</span>
          </button>
          <div>
            <h1 class="text-xl font-bold text-white tracking-tight flex items-center gap-2">
              <span class="material-symbols-outlined text-[#f85e2a] text-[22px]">extension</span>
              <span>Chrome Extensions</span>
            </h1>
            <p class="text-xs text-[#9c9a98] mt-0.5">
              Install Chrome Web Store extensions, load unpacked folders, and manage enabled extensions.
            </p>
          </div>
        </div>

        <button
          type="button"
          id="btn-ext-page-load-unpacked"
          class="px-3.5 py-2 rounded-xl bg-[#202025] hover:bg-[#2c2c34] text-[#e2bfb4] hover:text-white border border-[#32323c] text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer shadow-sm shrink-0"
        >
          <span class="material-symbols-outlined text-base text-[#f85e2a]">folder_open</span>
          <span>Load Unpacked</span>
        </button>
      </div>

      <!-- Install Card -->
      <div class="bg-[#18181b] border border-[#28282e] rounded-2xl p-5 space-y-3 shadow-sm">
        <div class="text-xs font-semibold text-[#e5e2e1]">Install from Chrome Web Store</div>
        <form id="ext-page-install-form" class="flex items-center gap-2">
          <input
            type="text"
            id="ext-page-url-input"
            placeholder="https://chromewebstore.google.com/detail/dark-reader/eimadpbcbfnmbkopoojfekhnkhdbieeh"
            autocomplete="off"
            spellcheck="false"
            class="flex-1 px-3.5 py-2.5 rounded-xl bg-[#121214] border border-[#353535] focus:border-[#f85e2a] focus:ring-1 focus:ring-[#f85e2a] text-xs text-[#e5e2e1] placeholder-[#78655e] outline-none transition-colors"
          />
          <button
            type="submit"
            id="btn-ext-page-install"
            class="px-4 py-2.5 rounded-xl bg-[#f85e2a] hover:bg-[#ff7d47] text-[#521300] hover:text-black font-semibold text-xs transition-all flex items-center gap-1.5 cursor-pointer shadow-sm shrink-0"
          >
            <span class="material-symbols-outlined text-base">download</span>
            <span>Install</span>
          </button>
        </form>
        <p id="ext-page-status" class="hidden text-xs font-medium"></p>
      </div>

      <!-- Installed Extensions List -->
      <div class="space-y-3">
        <div class="flex items-center justify-between px-1">
          <span class="text-xs font-bold uppercase tracking-wider text-[#aa8a80]">Installed Extensions</span>
          <span id="ext-page-count" class="text-xs font-mono text-[#9c9a98]">0 installed</span>
        </div>
        <div id="ext-page-list" class="grid grid-cols-1 md:grid-cols-2 gap-3"></div>
      </div>
    </div>
  `;

  const backBtn = container.querySelector("#btn-extensions-back") as HTMLButtonElement | null;
  const loadUnpackedBtn = container.querySelector("#btn-ext-page-load-unpacked") as HTMLButtonElement | null;
  const installForm = container.querySelector("#ext-page-install-form") as HTMLFormElement | null;
  const urlInput = container.querySelector("#ext-page-url-input") as HTMLInputElement | null;
  const installBtn = container.querySelector("#btn-ext-page-install") as HTMLButtonElement | null;
  const statusEl = container.querySelector("#ext-page-status") as HTMLElement | null;
  const countEl = container.querySelector("#ext-page-count") as HTMLElement | null;
  const listEl = container.querySelector("#ext-page-list") as HTMLElement | null;

  const setStatus = (msg: string, isError = false) => {
    if (!statusEl) return;
    if (!msg) {
      statusEl.classList.add("hidden");
      statusEl.textContent = "";
      return;
    }
    statusEl.classList.remove("hidden");
    statusEl.textContent = msg;
    statusEl.className = `text-xs font-medium ${isError ? "text-[#ff5449]" : "text-[#71d98d]"}`;
  };

  const renderList = async () => {
    if (!listEl) return;
    const items: ExtensionItem[] = await ipc.listExtensions();
    if (countEl) {
      countEl.textContent = `${items.length} installed`;
    }
    if (items.length === 0) {
      listEl.innerHTML = `
        <div class="col-span-full flex flex-col items-center justify-center py-12 text-center rounded-2xl border border-dashed border-[#2c2c32] bg-[#141416]/60 px-4 gap-2">
          <span class="material-symbols-outlined text-3xl text-[#78655e]">extension</span>
          <div class="text-sm font-semibold text-neutral-300">No extensions installed yet</div>
          <p class="text-xs text-[#8e8d91]">Paste a Chrome Web Store URL above or load an unpacked extension folder.</p>
        </div>
      `;
      return;
    }

    listEl.innerHTML = items
      .map((ext) => {
        const iconHtml = ext.icon_data_url
          ? `<img src="${ext.icon_data_url}" alt="${escapeHtml(ext.name)}" class="w-9 h-9 rounded-lg object-contain bg-[#202024] p-1 border border-[#2e2e34] shrink-0" />`
          : `<div class="w-9 h-9 rounded-lg bg-[#202024] border border-[#2e2e34] flex items-center justify-center text-[#f85e2a] shrink-0"><span class="material-symbols-outlined text-[20px]">extension</span></div>`;
        return `
          <div class="p-4 rounded-2xl bg-[#18181b] border border-[#28282e] flex flex-col justify-between gap-3">
            <div class="flex items-start gap-3">
              ${iconHtml}
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-2">
                  <span class="text-sm font-semibold text-white truncate">${escapeHtml(ext.name)}</span>
                  <span class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#24242a] text-[#9c9a98]">v${escapeHtml(ext.version)}</span>
                </div>
                <p class="text-xs text-[#9c9a98] mt-1 line-clamp-2">${escapeHtml(ext.description || "Chrome extension")}</p>
              </div>
            </div>
            <div class="flex items-center justify-between gap-2 pt-2 border-t border-[#24242a]">
              <div class="flex items-center gap-1.5">
                <button type="button" data-ext-toggle="${escapeHtml(ext.id)}" class="px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${ext.enabled ? "bg-[#f85e2a]/20 text-[#f85e2a] border border-[#f85e2a]/30" : "bg-[#24242a] text-[#9c9a98] border border-[#32323a]"}">
                  ${ext.enabled ? "Enabled" : "Disabled"}
                </button>
                ${
                  ext.has_popup || ext.has_options
                    ? `<button type="button" data-ext-pin="${escapeHtml(ext.id)}" class="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-[#202025] hover:bg-[#2a2a30] text-[#c4c2c0] border border-[#303038] cursor-pointer transition-colors">${ext.pinned ? "Unpin" : "Pin"}</button>`
                    : ""
                }
                ${
                  ext.has_options
                    ? `<button type="button" data-ext-options="${escapeHtml(ext.id)}" class="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-[#202025] hover:bg-[#2a2a30] text-[#c4c2c0] border border-[#303038] cursor-pointer transition-colors">Options</button>`
                    : ""
                }
              </div>
              <button type="button" data-ext-remove="${escapeHtml(ext.id)}" class="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-[#261a1a] hover:bg-[#3a2020] text-[#ff5449] border border-[#4a2626] cursor-pointer transition-colors">
                Remove
              </button>
            </div>
          </div>
        `;
      })
      .join("");

    listEl.querySelectorAll("[data-ext-toggle]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-ext-toggle");
        const item = items.find((x) => x.id === id);
        if (!id || !item) return;
        await ipc.toggleExtension(id, !item.enabled);
        await renderList();
      });
    });

    listEl.querySelectorAll("[data-ext-pin]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-ext-pin");
        const item = items.find((x) => x.id === id);
        if (!id || !item) return;
        await ipc.setExtensionPinned(id, !item.pinned);
        await renderList();
      });
    });

    listEl.querySelectorAll("[data-ext-options]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-ext-options");
        if (id) await ipc.openExtensionPopup(id, "options");
      });
    });

    listEl.querySelectorAll("[data-ext-remove]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-ext-remove");
        if (!id) return;
        await ipc.removeExtension(id);
        await renderList();
      });
    });
  };

  backBtn?.addEventListener("click", onBackToSettings);

  loadUnpackedBtn?.addEventListener("click", async () => {
    setStatus("Selecting unpacked extension folder...");
    try {
      const ext = await ipc.installUnpackedExtension();
      if (ext) {
        setStatus("Extension loaded successfully.");
        await renderList();
      } else {
        setStatus("");
      }
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Failed to load unpacked extension.", true);
    }
  });

  installForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const val = urlInput?.value.trim();
    if (!val) return;
    if (installBtn) installBtn.disabled = true;
    setStatus("Installing extension...");
    try {
      await ipc.installWebStoreExtension(val);
      if (urlInput) urlInput.value = "";
      setStatus("Extension installed successfully.");
      await renderList();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Failed to install extension.", true);
    } finally {
      if (installBtn) installBtn.disabled = false;
    }
  });

  const unsub = ipc.listen("extensions-changed", () => {
    if (isVisible) void renderList();
  });

  function show() {
    if (hideTimer !== null) {
      window.clearTimeout(hideTimer);
      hideTimer = null;
    }
    isVisible = true;
    container.classList.remove("hidden");
    void renderList();
    requestAnimationFrame(() => {
      container.classList.remove("opacity-0");
      container.classList.add("opacity-100");
    });
  }

  function hide(onDone?: () => void, immediate = false) {
    if (hideTimer !== null) {
      window.clearTimeout(hideTimer);
      hideTimer = null;
    }
    isVisible = false;
    container.classList.remove("opacity-100");
    container.classList.add("opacity-0");
    if (immediate) {
      container.classList.add("hidden");
      onDone?.();
    } else {
      hideTimer = window.setTimeout(() => {
        container.classList.add("hidden");
        hideTimer = null;
        onDone?.();
      }, 200);
    }
  }

  return {
    element: container,
    show,
    hide,
    isOpen: () => isVisible,
    setLeftOffset: (offset: number) => {
      container.style.left = `${offset}px`;
    },
    destroy: () => {
      void unsub.then((fn) => fn());
      container.remove();
    },
  };
}
