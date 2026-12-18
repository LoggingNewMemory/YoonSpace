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
import type { BookmarkItem, MinimizedTab } from "../types";
import {
  getCachedFaviconSync,
  getDomain,
  normalizeUrlForCache,
  onFaviconCached,
  primeFaviconCacheFromBookmarks,
  resolveAndCacheFavicon,
} from "../utils/favicon";
import { escapeHtml, renderSiteLogoHtml } from "../utils/html";

export interface BookmarksController {
  element: HTMLElement;
  show: () => void;
  hide: () => void;
  toggle: () => void;
  isOpen: () => boolean;
  setLeftOffset: (offset: number) => void;
  updateActiveSite: (tab: MinimizedTab | null, isViewOpen: boolean) => void;
  refresh: () => Promise<void>;
  getBookmarks: () => BookmarkItem[];
  focusCustomInput: () => void;
  destroy: () => void;
}

function normalizeCompareUrl(raw: string): string {
  try {
    const u = new URL(normalizeUrlForCache(raw));
    const path = u.pathname === "/" ? "" : u.pathname.replace(/\/+$/, "");
    return `${u.protocol}//${u.host.toLowerCase()}${path}${u.search}`;
  } catch {
    return raw.trim().toLowerCase();
  }
}

export function createBookmarksController(
  onClose?: () => void,
  onOpenBookmark?: (url: string, title?: string) => void,
  onBookmarksChanged?: (bookmarks: BookmarkItem[]) => void
): BookmarksController {
  const sidebar = document.createElement("aside");
  sidebar.id = "yoonspace-bookmarks-sidebar";
  sidebar.className =
    "hidden fixed top-[80px] bottom-0 z-40 w-[360px] flex flex-col border-r border-[#2e2e30] bg-[#161618] text-[#e5e2e1] shadow-2xl select-none overflow-hidden transition-[left] duration-200 ease-out";
  sidebar.style.left = "64px";

  let isDrawerVisible = false;
  let bookmarks: BookmarkItem[] = [];
  let activeTab: MinimizedTab | null = null;
  let activeViewOpen = false;
  let searchQuery = "";
  let editingId: string | null = null;
  let isSubmittingCustom = false;
  let currentFolderId: string | null = null;

  sidebar.innerHTML = `
    <!-- Header -->
    <div class="flex items-center justify-between px-4 py-3 border-b border-[#2e2e30] bg-[#1a1a1c] shrink-0">
      <div class="flex items-center gap-2.5">
        <div class="w-7 h-7 rounded-lg bg-[#28282b] flex items-center justify-center text-[#f85e2a]">
          <span class="material-symbols-outlined text-[18px]">bookmarks</span>
        </div>
        <div class="flex items-center gap-2">
          <h2 class="text-sm font-semibold text-white tracking-tight">Bookmarks</h2>
        </div>
      </div>

      <div class="flex items-center gap-1">
        <button
          type="button"
          id="btn-new-bookmark-folder"
          aria-label="New Folder"
          title="New Folder"
          class="w-7 h-7 rounded-lg flex items-center justify-center text-[#9c9a98] hover:text-[#e5e2e1] hover:bg-[#28282b] active:scale-95 transition-all cursor-pointer select-none"
        >
          <span class="material-symbols-outlined text-[18px]">create_new_folder</span>
        </button>
        <button
          type="button"
          id="btn-close-bookmarks"
          aria-label="Close Bookmarks"
          title="Close Bookmarks"
          class="w-7 h-7 rounded-lg flex items-center justify-center text-[#9c9a98] hover:text-[#e5e2e1] hover:bg-[#28282b] active:scale-95 transition-all cursor-pointer select-none"
        >
          <span class="material-symbols-outlined text-[18px]">close</span>
        </button>
      </div>
    </div>

    <!-- Scrollable Body -->
    <div class="flex-1 overflow-y-auto px-4 py-4 space-y-4 custom-scrollbar" style="scrollbar-width: thin;">
      <!-- 1. Current Site Quick-Bookmark Card (Visible when a web page is open) -->
      <section id="bookmarks-current-site-section" class="hidden space-y-2">
        <div class="flex items-center justify-between px-0.5">
          <span class="text-[11px] font-mono font-semibold uppercase tracking-wider text-neutral-400">Current Site</span>
        </div>
        <div id="bookmarks-current-site-card" class="space-y-2"></div>
      </section>

      <!-- 2. Simply Add Custom Site Form -->
      <section class="space-y-2">
        <div class="flex items-center justify-between px-0.5">
          <span class="text-[11px] font-mono font-semibold uppercase tracking-wider text-neutral-400">Add Custom Site</span>
        </div>

        <form id="bookmarks-custom-form" class="p-3 rounded-xl bg-[#1a1a1d] border border-[#2c2c30] space-y-2.5">
          <div class="space-y-2">
            <div class="relative">
              <input
                type="text"
                id="bookmark-custom-url"
                placeholder="Site URL (e.g. github.com)"
                required
                autocomplete="off"
                spellcheck="false"
                class="w-full px-2.5 py-1.5 rounded-lg bg-[#121214] border border-[#2c2c30] focus:border-[#f85e2a] outline-none text-xs text-white placeholder-neutral-500 selection:bg-[#f85e2a] selection:text-white"
              />
            </div>
            <input
              type="text"
              id="bookmark-custom-title"
              placeholder="Name (optional, auto-detected)"
              autocomplete="off"
              class="w-full px-2.5 py-1.5 rounded-lg bg-[#121214] border border-[#2c2c30] focus:border-[#f85e2a] outline-none text-xs text-white placeholder-neutral-500 selection:bg-[#f85e2a] selection:text-white"
            />
          </div>

          <div id="bookmark-custom-error" class="hidden text-[11px] text-[#ffb4ab]"></div>

          <button
            type="submit"
            id="bookmark-custom-submit"
            class="w-full py-1.5 px-3 rounded-lg bg-[#f85e2a] hover:bg-[#ff7240] text-black text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-[0.99]"
          >
            <span class="material-symbols-outlined text-[16px]">bookmark_add</span>
            <span id="bookmark-custom-submit-label">Add Bookmark</span>
          </button>
        </form>
      </section>

      <!-- 3. Saved Bookmarks List -->
      <section class="space-y-2.5">
        <div class="flex items-center justify-between px-0.5">
          <span class="text-[11px] font-mono font-semibold uppercase tracking-wider text-neutral-400">Saved Bookmarks</span>
        </div>

        <div id="bookmarks-search-wrap" class="hidden relative">
          <span class="material-symbols-outlined text-[15px] text-neutral-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none">search</span>
          <input
            type="text"
            id="bookmarks-search-input"
            placeholder="Filter bookmarks..."
            autocomplete="off"
            spellcheck="false"
            class="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-[#1a1a1d] border border-[#2c2c30] focus:border-[#f85e2a] outline-none text-xs text-white placeholder-neutral-500"
          />
        </div>

        <div id="bookmarks-list" class="space-y-2"></div>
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

  const countBadge = sidebar.querySelector("#bookmarks-header-count") as HTMLElement;
  const closeBtn = sidebar.querySelector("#btn-close-bookmarks") as HTMLButtonElement;
  const newFolderBtn = sidebar.querySelector("#btn-new-bookmark-folder") as HTMLButtonElement | null;
  newFolderBtn?.addEventListener("click", async () => {
    const folder = await ipc.addBookmarkFolder("New Folder", currentFolderId);
    editingId = folder.id;
    await refresh();
  });
  const currentSiteSection = sidebar.querySelector("#bookmarks-current-site-section") as HTMLElement;
  const currentSiteCard = sidebar.querySelector("#bookmarks-current-site-card") as HTMLElement;
  const customForm = sidebar.querySelector("#bookmarks-custom-form") as HTMLFormElement;
  const customUrlInput = sidebar.querySelector("#bookmark-custom-url") as HTMLInputElement;
  const customTitleInput = sidebar.querySelector("#bookmark-custom-title") as HTMLInputElement;
  const customErrorEl = sidebar.querySelector("#bookmark-custom-error") as HTMLElement;
  const customSubmitBtn = sidebar.querySelector("#bookmark-custom-submit") as HTMLButtonElement;
  const customSubmitLabel = sidebar.querySelector("#bookmark-custom-submit-label") as HTMLElement;
  const searchWrap = sidebar.querySelector("#bookmarks-search-wrap") as HTMLElement;
  const searchInput = sidebar.querySelector("#bookmarks-search-input") as HTMLInputElement;
  const listContainer = sidebar.querySelector("#bookmarks-list") as HTMLElement;

  const findBookmarkForUrl = (url: string): BookmarkItem | undefined => {
    const target = normalizeCompareUrl(url);
    return bookmarks.find((b) => normalizeCompareUrl(b.url) === target);
  };

  const notifyBookmarksChanged = () => {
    if (countBadge) {
      countBadge.textContent = String(bookmarks.length);
    }
    if (searchWrap) {
      if (bookmarks.length > 3) {
        searchWrap.classList.remove("hidden");
      } else {
        searchWrap.classList.add("hidden");
      }
    }
    onBookmarksChanged?.(bookmarks);
  };

  const renderCurrentSite = () => {
    if (!currentSiteSection || !currentSiteCard) return;

    const sites: { label: string; title: string; url: string }[] = [];
    if (activeViewOpen && activeTab) {
      if (activeTab.isSplit) {
        if (activeTab.leftUrl && /^https?:\/\//i.test(activeTab.leftUrl)) {
          sites.push({
            label: "Left Pane",
            title: activeTab.leftTitle || getDomain(activeTab.leftUrl) || "Left View",
            url: activeTab.leftUrl,
          });
        }
        if (activeTab.rightUrl && /^https?:\/\//i.test(activeTab.rightUrl)) {
          sites.push({
            label: "Right Pane",
            title: activeTab.rightTitle || getDomain(activeTab.rightUrl) || "Right View",
            url: activeTab.rightUrl,
          });
        }
      } else if (activeTab.url && /^https?:\/\//i.test(activeTab.url)) {
        sites.push({
          label: "Active Tab",
          title: activeTab.title || getDomain(activeTab.url) || "Current Site",
          url: activeTab.url,
        });
      }
    }

    if (sites.length === 0) {
      currentSiteSection.classList.add("hidden");
      currentSiteCard.innerHTML = "";
      return;
    }

    currentSiteSection.classList.remove("hidden");
    currentSiteCard.innerHTML = sites
      .map((site, idx) => {
        const existing = findBookmarkForUrl(site.url);
        const displayUrl = site.url.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/+$/, "") || site.url;
        const cachedLogo = existing?.icon_data_url || getCachedFaviconSync(site.url);
        if (!cachedLogo) {
          void resolveAndCacheFavicon(site.url, undefined, site.title);
        }

        return `
          <div class="p-3 rounded-xl bg-gradient-to-br from-[#231d1b] via-[#1c1c20] to-[#17171a] border border-[#382d29] shadow-sm space-y-2.5">
            ${
              sites.length > 1
                ? `<div class="text-[10px] font-mono uppercase tracking-wider text-[#ffb59e]">${escapeHtml(site.label)}</div>`
                : ""
            }
            <div class="flex items-center gap-2.5 min-w-0">
              ${renderSiteLogoHtml(site.url, cachedLogo, "w-9 h-9", "20px")}
              <div class="flex-1 min-w-0">
                <div class="text-xs font-semibold text-white truncate" title="${escapeHtml(site.title)}">${escapeHtml(site.title)}</div>
                <div class="text-[11px] text-[#aa8a80] font-mono truncate" title="${escapeHtml(site.url)}">${escapeHtml(displayUrl)}</div>
              </div>
            </div>

            <div class="flex items-center gap-2">
              ${
                existing
                  ? `
                  <button
                    type="button"
                    data-current-idx="${idx}"
                    data-remove-id="${escapeHtml(existing.id)}"
                    class="btn-remove-current-bookmark flex-1 py-1.5 px-2.5 rounded-lg bg-[#242429] hover:bg-[#93000a]/40 border border-[#3a3a42] hover:border-[#ff5449]/60 text-[#71d98d] hover:text-[#ffb4ab] text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                  >
                    <span class="material-symbols-outlined text-[15px]">bookmark_added</span>
                    <span>Bookmarked (Remove)</span>
                  </button>
                `
                  : `
                  <button
                    type="button"
                    data-current-idx="${idx}"
                    class="btn-save-current-bookmark flex-1 py-1.5 px-2.5 rounded-lg bg-[#f85e2a] hover:bg-[#ff7240] text-black text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-[0.99]"
                  >
                    <span class="material-symbols-outlined text-[16px]">bookmark_add</span>
                    <span>Bookmark Current Site</span>
                  </button>
                `
              }
            </div>
          </div>
        `;
      })
      .join("");

    currentSiteCard.querySelectorAll(".btn-save-current-bookmark").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const idx = parseInt(btn.getAttribute("data-current-idx") || "0", 10);
        const site = sites[idx];
        if (!site) return;
        const el = btn as HTMLButtonElement;
        el.disabled = true;
        el.innerHTML = `<span class="material-symbols-outlined text-[15px] animate-spin">progress_activity</span><span>Saving...</span>`;
        try {
          const added = await ipc.addBookmark(site.url, site.title);
          if (added.icon_data_url) {
            primeFaviconCacheFromBookmarks([added]);
          }
          await refresh();
        } catch (err) {
          console.error("Failed to bookmark current site:", err);
          el.disabled = false;
          renderCurrentSite();
        }
      });
    });

    currentSiteCard.querySelectorAll(".btn-remove-current-bookmark").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-remove-id");
        if (!id) return;
        try {
          await ipc.deleteBookmark(id);
          await refresh();
        } catch (err) {
          console.error("Failed to remove bookmark:", err);
        }
      });
    });
  };

  const renderBookmarksList = () => {
    if (!listContainer) return;
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? bookmarks.filter(
          (b) =>
            b.title.toLowerCase().includes(q) ||
            b.url.toLowerCase().includes(q) ||
            getDomain(b.url).includes(q)
        )
      : bookmarks
          .filter((b) => (b.parent_id ?? null) === currentFolderId)
          .sort((a, b) => {
            const aIsFolder = (a.type ?? "bookmark") === "folder" ? 0 : 1;
            const bIsFolder = (b.type ?? "bookmark") === "folder" ? 0 : 1;
            return aIsFolder - bIsFolder;
          });

    const currentFolder = currentFolderId
      ? bookmarks.find((b) => b.id === currentFolderId && b.type === "folder")
      : null;
    if (currentFolderId && !currentFolder) {
      currentFolderId = null;
    }

    const breadcrumbHtml =
      !q && currentFolder
        ? `
        <div class="flex items-center gap-1.5 px-2 py-1.5 mb-2 rounded-lg bg-[#1d1d20] border border-[#2c2c32] text-xs">
          <button
            type="button"
            id="btn-folder-back"
            class="flex items-center gap-1 text-[#ffb59e] hover:text-white transition-colors cursor-pointer"
          >
            <span class="material-symbols-outlined text-[16px]">arrow_back</span>
            <span>Bookmarks</span>
          </button>
          <span class="text-[#6b6967]">/</span>
          <span class="font-semibold text-white truncate">${escapeHtml(currentFolder.title)}</span>
        </div>
      `
        : "";

    if (bookmarks.length === 0) {
      listContainer.innerHTML = `
        <div class="flex flex-col items-center justify-center py-10 text-center text-[#8e8d91] gap-2 select-none rounded-xl border border-dashed border-[#2c2c32] bg-[#141416]/60 px-4">
          <div class="w-10 h-10 rounded-xl bg-[#202024] border border-[#2e2e34] flex items-center justify-center text-[#aa8a80]">
            <span class="material-symbols-outlined text-[22px]">bookmark_add</span>
          </div>
          <div class="text-xs font-semibold text-neutral-300 mt-0.5">No bookmarks yet</div>
          <p class="text-[11px] text-[#7c7b80] leading-relaxed">
            Bookmark the active site above or add any custom site URL. Logos are cached locally.
          </p>
        </div>
      `;
      return;
    }

    if (filtered.length === 0) {
      listContainer.innerHTML =
        breadcrumbHtml +
        (q
          ? `<div class="py-6 text-center text-xs text-neutral-500">No bookmarks match "${escapeHtml(searchQuery)}"</div>`
          : `<div class="py-6 text-center text-xs text-neutral-500">This folder is empty</div>`);
      listContainer.querySelector("#btn-folder-back")?.addEventListener("click", () => {
        currentFolderId = currentFolder?.parent_id ?? null;
        renderBookmarksList();
      });
      return;
    }

    listContainer.innerHTML = breadcrumbHtml;
    const folderBackBtn = listContainer.querySelector("#btn-folder-back") as HTMLElement | null;
    folderBackBtn?.addEventListener("click", () => {
      currentFolderId = currentFolder?.parent_id ?? null;
      renderBookmarksList();
    });
    const breadcrumbBar = folderBackBtn?.parentElement;
    if (breadcrumbBar && currentFolder) {
      breadcrumbBar.addEventListener("dragover", (e) => {
        e.preventDefault();
        breadcrumbBar.classList.add("border-[#f85e2a]", "bg-[#2a2220]");
      });
      breadcrumbBar.addEventListener("dragleave", () => {
        breadcrumbBar.classList.remove("border-[#f85e2a]", "bg-[#2a2220]");
      });
      breadcrumbBar.addEventListener("drop", async (e) => {
        e.preventDefault();
        breadcrumbBar.classList.remove("border-[#f85e2a]", "bg-[#2a2220]");
        const draggedId = (e as DragEvent).dataTransfer?.getData("text/plain");
        if (!draggedId) return;
        const dragged = bookmarks.find((x) => x.id === draggedId);
        if (!dragged) return;
        await ipc.updateBookmark(dragged.id, dragged.url, dragged.title, false, currentFolder.parent_id ?? null);
        await refresh();
      });
    }

    for (const bm of filtered) {
      const card = document.createElement("div");

      if (bm.type === "folder" && editingId !== bm.id) {
        const childCount = bookmarks.filter((x) => (x.parent_id ?? null) === bm.id).length;
        card.className =
          "group flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-[#1a1a1d] hover:bg-[#222226] border border-[#2c2c30] hover:border-[#3c3c42] transition-all cursor-pointer";
        card.innerHTML = `
          <div class="flex items-center gap-2.5 min-w-0 flex-1">
            <div class="w-8 h-8 rounded-lg bg-[#28282b] flex items-center justify-center shrink-0 text-[#f85e2a] border border-[#35353c]">
              <span class="material-symbols-outlined text-[18px]">folder</span>
            </div>
            <div class="flex flex-col min-w-0 flex-1">
              <span class="text-xs font-semibold text-white truncate">${escapeHtml(bm.title)}</span>
              <span class="text-[11px] text-[#8e8d91]">${childCount} ${childCount === 1 ? "item" : "items"}</span>
            </div>
          </div>
          <div class="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
            <button type="button" class="btn-edit-bm w-6 h-6 rounded-md hover:bg-[#323238] text-[#8e8d91] hover:text-white flex items-center justify-center cursor-pointer" title="Rename folder">
              <span class="material-symbols-outlined text-[15px]">edit</span>
            </button>
            <button type="button" class="btn-del-bm w-6 h-6 rounded-md hover:bg-[#323238] text-[#8e8d91] hover:text-[#ff5449] flex items-center justify-center cursor-pointer" title="Delete folder">
              <span class="material-symbols-outlined text-[15px]">delete</span>
            </button>
          </div>
        `;
        card.addEventListener("dragover", (e) => {
          e.preventDefault();
          card.classList.add("border-[#f85e2a]", "bg-[#2a2220]");
        });
        card.addEventListener("dragleave", () => {
          card.classList.remove("border-[#f85e2a]", "bg-[#2a2220]");
        });
        card.addEventListener("drop", async (e) => {
          e.preventDefault();
          card.classList.remove("border-[#f85e2a]", "bg-[#2a2220]");
          const draggedId = e.dataTransfer?.getData("text/plain");
          if (!draggedId || draggedId === bm.id) return;
          const dragged = bookmarks.find((x) => x.id === draggedId);
          if (!dragged) return;
          await ipc.updateBookmark(dragged.id, dragged.url, dragged.title, false, bm.id);
          await refresh();
        });
        card.addEventListener("click", (e) => {
          if ((e.target as HTMLElement).closest("button")) return;
          currentFolderId = bm.id;
          renderBookmarksList();
        });
        card.querySelector(".btn-edit-bm")?.addEventListener("click", (e) => {
          e.stopPropagation();
          editingId = bm.id;
          renderBookmarksList();
        });
        card.querySelector(".btn-del-bm")?.addEventListener("click", async (e) => {
          e.stopPropagation();
          await ipc.deleteBookmark(bm.id);
          await refresh();
        });
        listContainer.appendChild(card);
        continue;
      }

      if (editingId === bm.id) {
        const isFolder = (bm.type ?? "bookmark") === "folder";
        card.className = "p-3 rounded-xl bg-[#1e1e22] border border-[#f85e2a]/50 space-y-2.5";
        card.innerHTML = `
          <form class="bookmark-edit-form space-y-2">
            <input
              type="text"
              class="edit-bm-title w-full px-2.5 py-1.5 rounded-lg bg-[#121214] border border-[#2c2c30] focus:border-[#f85e2a] outline-none text-xs text-white"
              value="${escapeHtml(bm.title)}"
              placeholder="${isFolder ? "Folder name" : "Bookmark name"}"
              required
            />
            ${
              isFolder
                ? ""
                : `
            <input
              type="text"
              class="edit-bm-url w-full px-2.5 py-1.5 rounded-lg bg-[#121214] border border-[#2c2c30] focus:border-[#f85e2a] outline-none text-xs text-white font-mono"
              value="${escapeHtml(bm.url)}"
              placeholder="https://..."
              required
            />
            <label class="flex items-center gap-2 text-[11px] text-neutral-400 cursor-pointer select-none">
              <input type="checkbox" class="edit-bm-refresh accent-[#f85e2a]" />
              <span>Re-detect &amp; refresh cached site logo</span>
            </label>
            `
            }
            <div class="flex items-center justify-end gap-1.5 pt-1">
              <button
                type="button"
                class="btn-cancel-edit px-2.5 py-1 rounded-lg bg-[#26262b] hover:bg-[#323238] text-xs text-neutral-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                class="px-3 py-1 rounded-lg bg-[#f85e2a] hover:bg-[#ff7240] text-black text-xs font-semibold cursor-pointer"
              >
                Save
              </button>
            </div>
          </form>
        `;

        card.querySelector(".btn-cancel-edit")?.addEventListener("click", () => {
          editingId = null;
          renderBookmarksList();
        });

        card.querySelector(".bookmark-edit-form")?.addEventListener("submit", async (e) => {
          e.preventDefault();
          const newTitle = (card.querySelector(".edit-bm-title") as HTMLInputElement).value.trim();
          if (isFolder) {
            if (!newTitle) return;
            try {
              await ipc.updateBookmark(bm.id, "", newTitle, false);
              editingId = null;
              await refresh();
            } catch (err) {
              console.error("Failed to rename folder:", err);
            }
            return;
          }
          const newUrl = (card.querySelector(".edit-bm-url") as HTMLInputElement).value.trim();
          const refreshIcon = (card.querySelector(".edit-bm-refresh") as HTMLInputElement).checked;
          if (!newUrl) return;
          try {
            await ipc.updateBookmark(bm.id, newUrl, newTitle, refreshIcon);
            editingId = null;
            await refresh();
          } catch (err) {
            console.error("Failed to update bookmark:", err);
          }
        });
      } else {
        const displayUrl = bm.url.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/+$/, "") || bm.url;
        const cachedDataUrl = bm.icon_data_url || getCachedFaviconSync(bm.url);
        if (!cachedDataUrl) {
          void resolveAndCacheFavicon(bm.url, bm.icon_url, bm.title);
        }

        card.className =
          "p-2.5 rounded-xl bg-[#1a1a1d] hover:bg-[#222227] border border-[#2c2c30] hover:border-[#3e3e46] transition-all flex items-center justify-between gap-2.5 group cursor-pointer shadow-sm";
        card.title = `${bm.title}\n${bm.url}`;
        card.draggable = true;
        card.addEventListener("dragstart", (e) => {
          e.dataTransfer?.setData("text/plain", bm.id);
          card.classList.add("opacity-50");
        });
        card.addEventListener("dragend", () => {
          card.classList.remove("opacity-50");
        });

        card.innerHTML = `
          <div class="flex items-center gap-2.5 min-w-0 flex-1">
            ${renderSiteLogoHtml(bm.url, cachedDataUrl, "w-8 h-8", "18px")}
            <div class="min-w-0 flex-1">
              <div class="text-xs font-semibold text-[#e5e2e1] group-hover:text-white truncate">${escapeHtml(bm.title)}</div>
              <div class="text-[11px] text-[#8e8a88] font-mono truncate">${escapeHtml(displayUrl)}</div>
            </div>
          </div>

          <div class="flex items-center gap-1 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
            <button
              type="button"
              class="btn-edit-bm w-6 h-6 rounded-md hover:bg-[#32323a] text-[#9c9a98] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              title="Edit bookmark"
            >
              <span class="material-symbols-outlined text-[14px]">edit</span>
            </button>
            <button
              type="button"
              class="btn-delete-bm w-6 h-6 rounded-md hover:bg-[#93000a]/50 text-[#9c9a98] hover:text-[#ffb4ab] flex items-center justify-center transition-colors cursor-pointer"
              title="Delete bookmark"
            >
              <span class="material-symbols-outlined text-[14px]">delete</span>
            </button>
          </div>
        `;

        card.addEventListener("dragover", (e) => {
          e.preventDefault();
          const rect = card.getBoundingClientRect();
          const isAfter = e.clientY >= rect.top + rect.height / 2;
          card.classList.toggle("border-t-2", !isAfter);
          card.classList.toggle("border-t-[#f85e2a]", !isAfter);
          card.classList.toggle("border-b-2", isAfter);
          card.classList.toggle("border-b-[#f85e2a]", isAfter);
        });
        card.addEventListener("dragleave", () => {
          card.classList.remove("border-t-2", "border-t-[#f85e2a]", "border-b-2", "border-b-[#f85e2a]");
        });
        card.addEventListener("drop", async (e) => {
          e.preventDefault();
          const rect = card.getBoundingClientRect();
          const position: "before" | "after" = e.clientY >= rect.top + rect.height / 2 ? "after" : "before";
          card.classList.remove("border-t-2", "border-t-[#f85e2a]", "border-b-2", "border-b-[#f85e2a]");
          const draggedId = e.dataTransfer?.getData("text/plain");
          if (!draggedId || draggedId === bm.id) return;
          const dragged = bookmarks.find((x) => x.id === draggedId);
          if (!dragged) return;
          await ipc.reorderBookmark(dragged.id, bm.id, position);
          await refresh();
        });
        card.addEventListener("click", (e) => {
          const target = e.target as HTMLElement;
          if (target.closest(".btn-edit-bm, .btn-delete-bm")) return;
          onOpenBookmark?.(bm.url, bm.title);
        });

        card.querySelector(".btn-edit-bm")?.addEventListener("click", (e) => {
          e.stopPropagation();
          editingId = bm.id;
          renderBookmarksList();
        });

        card.querySelector(".btn-delete-bm")?.addEventListener("click", async (e) => {
          e.stopPropagation();
          try {
            await ipc.deleteBookmark(bm.id);
            await refresh();
          } catch (err) {
            console.error("Failed to delete bookmark:", err);
          }
        });
      }

      listContainer.appendChild(card);
    }
  };

  async function refresh(): Promise<void> {
    try {
      bookmarks = await ipc.listBookmarks();
      primeFaviconCacheFromBookmarks(bookmarks);
      notifyBookmarksChanged();
      renderCurrentSite();
      renderBookmarksList();
    } catch (e) {
      console.warn("Failed to refresh bookmarks:", e);
    }
  }

  customForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (isSubmittingCustom) return;

    const rawUrl = customUrlInput?.value.trim() || "";
    const rawTitle = customTitleInput?.value.trim() || "";
    if (!rawUrl) return;

    customErrorEl.classList.add("hidden");
    isSubmittingCustom = true;
    customSubmitBtn.disabled = true;
    customSubmitLabel.textContent = "Detecting & caching...";

    try {
      const added = await ipc.addBookmark(rawUrl, rawTitle || undefined);
      if (added.icon_data_url) {
        primeFaviconCacheFromBookmarks([added]);
      }
      customForm.reset();
      await refresh();
    } catch (err: any) {
      customErrorEl.textContent = typeof err === "string" ? err : "Could not add site URL.";
      customErrorEl.classList.remove("hidden");
    } finally {
      isSubmittingCustom = false;
      customSubmitBtn.disabled = false;
      customSubmitLabel.textContent = "Add Bookmark";
    }
  });

  searchInput?.addEventListener("input", () => {
    searchQuery = searchInput.value;
    renderBookmarksList();
  });

  closeBtn?.addEventListener("click", () => {
    hide();
    onClose?.();
  });

  // Update rendered icons whenever background logo caching finishes
  const unsubscribeFavicon = onFaviconCached(() => {
    if (isDrawerVisible) {
      renderCurrentSite();
      renderBookmarksList();
    }
  });

  function show() {
    isDrawerVisible = true;
    sidebar.classList.remove("hidden");
    void refresh();
  }

  function hide() {
    isDrawerVisible = false;
    editingId = null;
    sidebar.classList.add("hidden");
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

  function updateActiveSite(tab: MinimizedTab | null, isViewOpen: boolean) {
    activeTab = tab;
    activeViewOpen = isViewOpen;
    renderCurrentSite();
  }

  function focusCustomInput() {
    customUrlInput?.focus();
    customUrlInput?.select();
  }

  // Initial load on startup (populates cache + welcome screen)
  void refresh();

  return {
    element: sidebar,
    show,
    hide,
    toggle,
    isOpen: () => isDrawerVisible,
    setLeftOffset,
    updateActiveSite,
    refresh,
    getBookmarks: () => bookmarks,
    focusCustomInput,
    destroy: () => {
      unsubscribeFavicon();
      sidebar.remove();
    },
  };
}

export function createWelcomeBookmarksSection(
  onOpenBookmark: (url: string, title?: string) => void,
  onOpenBookmarksDrawer: () => void,
  onBookmarksChanged?: () => void
) {
  const section = document.createElement("section");
  section.id = "welcome-bookmarks-section";
  section.className = "w-full flex flex-col mt-1 hidden";

  const folderTimers = new WeakMap<HTMLElement, number>();
  const tileFlipTimers = new WeakMap<HTMLElement, number>();

  const animateGridTilesFlip = (mutateLayout: () => void) => {
    const tiles = Array.from(
      section.querySelectorAll<HTMLElement>(".welcome-folder-card, .welcome-bookmark-card")
    );
    const firstRects = new Map<HTMLElement, DOMRect>();
    for (const tile of tiles) {
      firstRects.set(tile, tile.getBoundingClientRect());
    }

    // Clear any in-flight transform before measuring final layout positions
    for (const tile of tiles) {
      const prevTimer = tileFlipTimers.get(tile);
      if (prevTimer) window.clearTimeout(prevTimer);
      tile.style.transition = "none";
      tile.style.transform = "";
    }

    mutateLayout();

    const movedTiles: HTMLElement[] = [];
    for (const tile of tiles) {
      const first = firstRects.get(tile);
      if (!first) continue;
      const last = tile.getBoundingClientRect();
      const dx = first.left - last.left;
      const dy = first.top - last.top;
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
        tile.style.willChange = "transform";
        tile.style.position = "relative";
        tile.style.zIndex = "10";
        tile.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
        movedTiles.push(tile);
      } else {
        tile.style.transition = "";
      }
    }

    if (movedTiles.length === 0) return;

    void section.offsetHeight;

    for (const tile of movedTiles) {
      tile.style.transition = "transform 280ms cubic-bezier(0.22, 1, 0.36, 1)";
      tile.style.transform = "translate3d(0, 0, 0)";
      const timer = window.setTimeout(() => {
        tile.style.transition = "";
        tile.style.transform = "";
        tile.style.willChange = "";
        tile.style.position = "";
        tile.style.zIndex = "";
        tileFlipTimers.delete(tile);
      }, 300);
      tileFlipTimers.set(tile, timer);
    }
  };

  const setFolderButtonState = (btn: HTMLElement | null, isOpen: boolean) => {
    if (!btn) return;
    const arrow = btn.querySelector<HTMLElement>(".welcome-folder-arrow");
    const icon = btn.querySelector<HTMLElement>(".welcome-folder-icon");
    if (arrow) {
      arrow.classList.toggle("rotate-180", isOpen);
      arrow.classList.toggle("text-[#f85e2a]", isOpen);
      arrow.classList.toggle("text-[#8e8d91]", !isOpen);
    }
    if (icon) {
      icon.textContent = isOpen ? "folder_open" : "folder";
    }
    btn.classList.toggle("border-[#f85e2a]/60", isOpen);
    btn.classList.toggle("bg-[#262324]", isOpen);
  };

  const openFolderMenu = (menu: HTMLElement, btn: HTMLElement | null) => {
    const prevTimer = folderTimers.get(menu);
    if (prevTimer) window.clearTimeout(prevTimer);

    menu.dataset.open = "true";
    setFolderButtonState(btn, true);

    let targetHeight = 0;
    animateGridTilesFlip(() => {
      menu.classList.remove("hidden");
      menu.style.transition = "none";
      menu.style.height = "0px";
      menu.style.opacity = "0";
      menu.style.transform = "translateY(-6px) scale(0.985)";
      targetHeight = menu.scrollHeight;
    });

    void menu.offsetHeight;

    menu.style.transition =
      "height 240ms cubic-bezier(0.22, 1, 0.36, 1), opacity 190ms ease-out, transform 240ms cubic-bezier(0.22, 1, 0.36, 1)";
    menu.style.height = `${targetHeight}px`;
    menu.style.opacity = "1";
    menu.style.transform = "translateY(0) scale(1)";

    const timer = window.setTimeout(() => {
      if (menu.dataset.open === "true") {
        menu.style.height = "auto";
        menu.style.transform = "";
        menu.style.transition = "";
      }
      folderTimers.delete(menu);
    }, 250);
    folderTimers.set(menu, timer);
  };

  const closeFolderMenu = (menu: HTMLElement, btn: HTMLElement | null) => {
    if (menu.classList.contains("hidden") && menu.dataset.open !== "true") {
      setFolderButtonState(btn, false);
      return;
    }

    const prevTimer = folderTimers.get(menu);
    if (prevTimer) window.clearTimeout(prevTimer);

    menu.dataset.open = "false";
    setFolderButtonState(btn, false);

    const currentHeight = menu.getBoundingClientRect().height;
    menu.style.transition = "none";
    menu.style.height = `${currentHeight}px`;
    void menu.offsetHeight;

    menu.style.transition =
      "height 160ms cubic-bezier(0.4, 0, 0.2, 1), opacity 130ms ease-in, transform 160ms cubic-bezier(0.4, 0, 0.2, 1)";
    menu.style.height = "0px";
    menu.style.opacity = "0";
    menu.style.transform = "translateY(-6px) scale(0.985)";

    const timer = window.setTimeout(() => {
      if (menu.dataset.open === "false") {
        animateGridTilesFlip(() => {
          menu.classList.add("hidden");
          menu.style.height = "";
          menu.style.opacity = "";
          menu.style.transform = "";
          menu.style.transition = "";
        });
      }
      folderTimers.delete(menu);
    }, 170);
    folderTimers.set(menu, timer);
  };

  const closeAllFolderMenusInstant = () => {
    section.querySelectorAll<HTMLElement>("[data-folder-menu]").forEach((m) => {
      const prevTimer = folderTimers.get(m);
      if (prevTimer) {
        window.clearTimeout(prevTimer);
        folderTimers.delete(m);
      }
      m.dataset.open = "false";
      m.classList.add("hidden");
      m.style.height = "";
      m.style.opacity = "";
      m.style.transform = "";
      m.style.transition = "";
      const fid = m.getAttribute("data-folder-menu");
      const btn = fid
        ? section.querySelector<HTMLElement>(`.welcome-folder-card[data-folder-id="${CSS.escape(fid)}"]`)
        : null;
      setFolderButtonState(btn, false);
    });
  };

  const closeAllFolderMenus = (exceptMenu?: HTMLElement | null) => {
    section.querySelectorAll<HTMLElement>("[data-folder-menu]").forEach((m) => {
      if (m === exceptMenu) return;
      const fid = m.getAttribute("data-folder-menu");
      const btn = fid
        ? section.querySelector<HTMLElement>(`.welcome-folder-card[data-folder-id="${CSS.escape(fid)}"]`)
        : null;
      closeFolderMenu(m, btn);
    });
  };

  document.addEventListener("click", () => {
    if (section.offsetParent === null) {
      closeAllFolderMenusInstant();
    } else {
      closeAllFolderMenus();
    }
  });

  const render = (bookmarks: BookmarkItem[]) => {
    if (!bookmarks || bookmarks.length === 0) {
      section.classList.add("hidden");
      section.innerHTML = "";
      return;
    }

    const openFolderId =
      section
        .querySelector<HTMLElement>('[data-folder-menu][data-open="true"]')
        ?.getAttribute("data-folder-menu") ?? null;

    section.classList.remove("hidden");
    section.innerHTML = `
      <div class="w-full flex flex-col gap-2.5">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-2">
            <span class="material-symbols-outlined text-[#f85e2a] text-[19px]">bookmarks</span>
            <h2 class="text-sm font-semibold text-[#e5e2e1] tracking-tight">Bookmarks</h2>
          </div>
          <button
            type="button"
            id="btn-welcome-manage-bookmarks"
            class="text-[11px] font-medium text-[#aa8a80] hover:text-[#ffb59e] flex items-center gap-1 transition-colors cursor-pointer"
          >
            <span class="material-symbols-outlined text-[14px]">add</span>
            <span>Add / Manage</span>
          </button>
        </div>

        <div id="welcome-bookmarks-grid" class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 transition-colors rounded-xl">
          ${bookmarks
            .filter((b) => (b.parent_id ?? null) === null)
            .sort((a, b) => {
              const af = (a.type ?? "bookmark") === "folder" ? 0 : 1;
              const bf = (b.type ?? "bookmark") === "folder" ? 0 : 1;
              return af - bf;
            })
            .map((bm) => {
              if ((bm.type ?? "bookmark") === "folder") {
                const count = bookmarks.filter((x) => (x.parent_id ?? null) === bm.id).length;
                return `
                  <div class="welcome-folder-wrapper contents">
                    <button
                      type="button"
                      draggable="true"
                      data-folder-id="${escapeHtml(bm.id)}"
                      title="${escapeHtml(bm.title)} (${count} items)"
                      class="welcome-folder-card w-full flex items-center gap-2.5 p-2.5 rounded-xl bg-[#202020] hover:bg-[#2a2a2e] border border-[#353535]/50 hover:border-[#f85e2a]/50 transition-all cursor-pointer text-left group shadow-sm min-w-0"
                    >
                      <div class="w-7 h-7 rounded-lg bg-[#28282b] flex items-center justify-center shrink-0 text-[#f85e2a]">
                        <span class="welcome-folder-icon material-symbols-outlined text-[16px]">folder</span>
                      </div>
                      <div class="min-w-0 flex-1">
                        <div class="text-xs font-semibold text-[#e5e2e1] group-hover:text-white truncate">${escapeHtml(bm.title)}</div>
                      </div>
                      <span class="welcome-folder-arrow material-symbols-outlined text-[16px] text-[#8e8d91] shrink-0 transition-transform duration-200">keyboard_arrow_down</span>
                    </button>
                    <div
                      data-folder-menu="${escapeHtml(bm.id)}"
                      class="hidden col-span-full -mx-[5px] overflow-hidden origin-top"
                    >
                      <div class="rounded-xl bg-[#171718] border border-[#2e2e30] shadow-xl p-2">
                      ${
                        count === 0
                          ? `<div class="px-2.5 py-3 text-[11px] text-[#8e8d91] text-center">Empty folder</div>`
                          : `<div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                              ${bookmarks
                                .filter((x) => (x.parent_id ?? null) === bm.id && (x.type ?? "bookmark") === "bookmark")
                                .map((child) => {
                                  const childLogo = child.icon_data_url || getCachedFaviconSync(child.url);
                                  return `
                                    <button
                                      type="button"
                                      draggable="true"
                                      data-bm-id="${escapeHtml(child.id)}"
                                      data-parent-id="${escapeHtml(bm.id)}"
                                      data-bm-url="${escapeHtml(child.url)}"
                                      data-bm-title="${escapeHtml(child.title)}"
                                      class="welcome-folder-item flex items-center gap-2.5 py-1.5 px-2.5 rounded-xl bg-[#202020] hover:bg-[#2a2a2e] border border-[#353535]/50 hover:border-[#f85e2a]/50 text-left transition-all cursor-pointer min-w-0"
                                    >
                                      ${renderSiteLogoHtml(child.url, childLogo, "w-6 h-6", "14px")}
                                      <span class="text-xs font-semibold text-[#e5e2e1] truncate flex-1">${escapeHtml(child.title)}</span>
                                    </button>
                                  `;
                                })
                                .join("")}
                            </div>`
                      }
                      </div>
                    </div>
                  </div>
                `;
              }
              const cachedLogo = bm.icon_data_url || getCachedFaviconSync(bm.url);
              return `
                <button
                  type="button"
                  draggable="true"
                  data-bm-id="${escapeHtml(bm.id)}"
                  data-bm-url="${escapeHtml(bm.url)}"
                  data-bm-title="${escapeHtml(bm.title)}"
                  title="${escapeHtml(bm.title)} (${escapeHtml(bm.url)})"
                  class="welcome-bookmark-card flex items-center gap-2.5 p-2.5 rounded-xl bg-[#202020] hover:bg-[#2a2a2e] border border-[#353535]/50 hover:border-[#f85e2a]/50 transition-all cursor-pointer text-left group shadow-sm min-w-0"
                >
                  ${renderSiteLogoHtml(bm.url, cachedLogo, "w-7 h-7", "16px")}
                  <div class="min-w-0 flex-1">
                    <div class="text-xs font-semibold text-[#e5e2e1] group-hover:text-white truncate">${escapeHtml(bm.title)}</div>
                  </div>
                </button>
              `;
            })
            .join("")}
        </div>
      </div>
    `;

    section.querySelector("#btn-welcome-manage-bookmarks")?.addEventListener("click", () => {
      onOpenBookmarksDrawer();
    });

    section.querySelectorAll(".welcome-bookmark-card, .welcome-folder-item").forEach((card) => {
      card.addEventListener("click", () => {
        const url = card.getAttribute("data-bm-url");
        const title = card.getAttribute("data-bm-title") || undefined;
        if (url) {
          closeAllFolderMenusInstant();
          onOpenBookmark(url, title);
        }
      });
    });

    let draggingId: string | null = null;
    let draggingIsFolder = false;
    let draggingFromFolder = false;
    const gridEl = section.querySelector<HTMLElement>("#welcome-bookmarks-grid");

    const clearRootDropHighlight = () => {
      gridEl?.classList.remove("ring-1", "ring-[#f85e2a]/60", "bg-[#f85e2a]/5");
    };

    const clearReorderHighlight = (el: Element) => {
      el.classList.remove("border-l-2", "border-l-[#f85e2a]", "border-r-2", "border-r-[#f85e2a]");
    };

    const applyReorderHighlight = (el: Element, isAfter: boolean) => {
      el.classList.toggle("border-l-2", !isAfter);
      el.classList.toggle("border-l-[#f85e2a]", !isAfter);
      el.classList.toggle("border-r-2", isAfter);
      el.classList.toggle("border-r-[#f85e2a]", isAfter);
    };

    const clearFolderMenuDropHighlight = (menu: Element) => {
      menu.querySelector(":scope > div")?.classList.remove("ring-1", "ring-[#f85e2a]/60");
    };

    const clearAllDragHighlights = () => {
      clearRootDropHighlight();
      section
        .querySelectorAll(".welcome-bookmark-card, .welcome-folder-item, .welcome-folder-card")
        .forEach((el) => {
          clearReorderHighlight(el);
          el.classList.remove("border-[#f85e2a]", "bg-[#2a2220]");
        });
      section.querySelectorAll<HTMLElement>("[data-folder-menu]").forEach((m) => {
        clearFolderMenuDropHighlight(m);
      });
    };

    section.querySelectorAll(".welcome-bookmark-card, .welcome-folder-item").forEach((card) => {
      card.addEventListener("dragstart", (e) => {
        const id = card.getAttribute("data-bm-id");
        if (id) {
          const de = e as DragEvent;
          if (de.dataTransfer) {
            de.dataTransfer.effectAllowed = "move";
            de.dataTransfer.setData("text/plain", id);
          }
          draggingId = id;
          draggingIsFolder = false;
          draggingFromFolder = Boolean(card.getAttribute("data-parent-id"));
          card.classList.add("opacity-50");
        }
      });
      card.addEventListener("dragend", () => {
        draggingId = null;
        draggingIsFolder = false;
        draggingFromFolder = false;
        card.classList.remove("opacity-50");
        clearAllDragHighlights();
      });
      card.addEventListener("dragover", (e) => {
        if (draggingIsFolder) return;
        const targetId = card.getAttribute("data-bm-id");
        if (!targetId || draggingId === targetId) return;
        e.preventDefault();
        e.stopPropagation();
        const de = e as DragEvent;
        if (de.dataTransfer) de.dataTransfer.dropEffect = "move";
        clearRootDropHighlight();
        const parentMenu = card.closest("[data-folder-menu]");
        if (parentMenu) clearFolderMenuDropHighlight(parentMenu);
        const rect = card.getBoundingClientRect();
        const isAfter = de.clientX >= rect.left + rect.width / 2;
        applyReorderHighlight(card, isAfter);
      });
      card.addEventListener("dragleave", () => {
        clearReorderHighlight(card);
      });
      card.addEventListener("drop", async (e) => {
        clearReorderHighlight(card);
        if (draggingIsFolder) return;
        const targetId = card.getAttribute("data-bm-id");
        const de = e as DragEvent;
        const draggedId = de.dataTransfer?.getData("text/plain") || draggingId;
        if (!targetId || !draggedId || draggedId === targetId) return;
        e.preventDefault();
        e.stopPropagation();
        clearAllDragHighlights();
        const dragged = bookmarks.find((x) => x.id === draggedId);
        if (!dragged || (dragged.type ?? "bookmark") === "folder") return;
        const rect = card.getBoundingClientRect();
        const position: "before" | "after" =
          de.clientX >= rect.left + rect.width / 2 ? "after" : "before";
        const targetParentId = card.getAttribute("data-parent-id") || null;
        if ((dragged.parent_id ?? null) !== targetParentId) {
          await ipc.updateBookmark(dragged.id, dragged.url, dragged.title, false, targetParentId);
        }
        const updated = await ipc.reorderBookmark(dragged.id, targetId, position);
        render(updated);
        onBookmarksChanged?.();
      });
    });

    section.querySelectorAll(".welcome-folder-card").forEach((btn) => {
      btn.addEventListener("dragstart", (e) => {
        const folderId = btn.getAttribute("data-folder-id");
        if (folderId) {
          const de = e as DragEvent;
          if (de.dataTransfer) {
            de.dataTransfer.effectAllowed = "move";
            de.dataTransfer.setData("text/plain", folderId);
          }
          draggingId = folderId;
          draggingIsFolder = true;
          draggingFromFolder = false;
          btn.classList.add("opacity-50");
        }
      });
      btn.addEventListener("dragend", () => {
        draggingId = null;
        draggingIsFolder = false;
        draggingFromFolder = false;
        btn.classList.remove("opacity-50");
        clearAllDragHighlights();
      });
      btn.addEventListener("dragover", (e) => {
        const folderId = btn.getAttribute("data-folder-id");
        if (!folderId || draggingId === folderId) return;
        e.preventDefault();
        e.stopPropagation();
        const de = e as DragEvent;
        if (de.dataTransfer) de.dataTransfer.dropEffect = "move";
        clearRootDropHighlight();
        if (draggingIsFolder) {
          const rect = btn.getBoundingClientRect();
          const isAfter = de.clientX >= rect.left + rect.width / 2;
          applyReorderHighlight(btn, isAfter);
        } else {
          btn.classList.add("border-[#f85e2a]", "bg-[#2a2220]");
        }
      });
      btn.addEventListener("dragleave", () => {
        btn.classList.remove("border-[#f85e2a]", "bg-[#2a2220]");
        clearReorderHighlight(btn);
      });
      btn.addEventListener("drop", async (e) => {
        e.preventDefault();
        e.stopPropagation();
        clearAllDragHighlights();
        const folderId = btn.getAttribute("data-folder-id");
        const de = e as DragEvent;
        const draggedId = de.dataTransfer?.getData("text/plain") || draggingId;
        if (!folderId || !draggedId || draggedId === folderId) return;
        const dragged = bookmarks.find((x) => x.id === draggedId);
        if (!dragged) return;
        if ((dragged.type ?? "bookmark") === "folder") {
          const rect = btn.getBoundingClientRect();
          const position: "before" | "after" =
            de.clientX >= rect.left + rect.width / 2 ? "after" : "before";
          const updated = await ipc.reorderBookmark(dragged.id, folderId, position);
          render(updated);
          onBookmarksChanged?.();
          return;
        }
        if ((dragged.parent_id ?? null) === folderId) return;
        await ipc.updateBookmark(dragged.id, dragged.url, dragged.title, false, folderId);
        const updated = await ipc.listBookmarks();
        render(updated);
        onBookmarksChanged?.();
      });
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const folderId = btn.getAttribute("data-folder-id");
        const menu = folderId
          ? section.querySelector<HTMLElement>(`[data-folder-menu="${CSS.escape(folderId)}"]`)
          : null;
        if (!menu) return;
        const isCurrentlyOpen = menu.dataset.open === "true";
        closeAllFolderMenus(menu);
        if (isCurrentlyOpen) {
          closeFolderMenu(menu, btn as HTMLElement);
        } else {
          openFolderMenu(menu, btn as HTMLElement);
        }
      });
    });

    section.querySelectorAll<HTMLElement>("[data-folder-menu]").forEach((menu) => {
      menu.addEventListener("click", (e) => {
        e.stopPropagation();
      });
      menu.addEventListener("dragover", (e) => {
        if (draggingIsFolder || !draggingId) return;
        e.preventDefault();
        e.stopPropagation();
        const de = e as DragEvent;
        if (de.dataTransfer) de.dataTransfer.dropEffect = "move";
        clearRootDropHighlight();
        menu.querySelector(":scope > div")?.classList.add("ring-1", "ring-[#f85e2a]/60");
      });
      menu.addEventListener("dragleave", (e) => {
        if (!menu.contains(e.relatedTarget as Node | null)) {
          clearFolderMenuDropHighlight(menu);
        }
      });
      menu.addEventListener("drop", async (e) => {
        clearFolderMenuDropHighlight(menu);
        if (draggingIsFolder) return;
        const folderId = menu.getAttribute("data-folder-menu");
        const de = e as DragEvent;
        const draggedId = de.dataTransfer?.getData("text/plain") || draggingId;
        if (!folderId || !draggedId) return;
        const dragged = bookmarks.find((x) => x.id === draggedId);
        if (!dragged || (dragged.type ?? "bookmark") === "folder") return;
        e.preventDefault();
        e.stopPropagation();
        clearAllDragHighlights();

        const siblings = bookmarks.filter(
          (x) => (x.parent_id ?? null) === folderId && (x.type ?? "bookmark") === "bookmark" && x.id !== dragged.id
        );
        if ((dragged.parent_id ?? null) !== folderId) {
          await ipc.updateBookmark(dragged.id, dragged.url, dragged.title, false, folderId);
        }
        let updated: BookmarkItem[];
        if (siblings.length > 0) {
          updated = await ipc.reorderBookmark(dragged.id, siblings[siblings.length - 1].id, "after");
        } else {
          updated = await ipc.listBookmarks();
        }
        render(updated);
        onBookmarksChanged?.();
      });
    });

    const handleRootDragOver = (e: DragEvent) => {
      if (!draggingFromFolder) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-folder-menu]") || target?.closest(".welcome-folder-card")) return;
      e.preventDefault();
      gridEl?.classList.add("ring-1", "ring-[#f85e2a]/60", "bg-[#f85e2a]/5");
    };

    const handleRootDrop = async (e: DragEvent) => {
      if (!draggingFromFolder) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-folder-menu]") || target?.closest(".welcome-folder-card")) return;
      e.preventDefault();
      clearAllDragHighlights();
      draggingFromFolder = false;
      const draggedId = e.dataTransfer?.getData("text/plain") || draggingId;
      if (!draggedId) return;
      const dragged = bookmarks.find((x) => x.id === draggedId);
      if (!dragged || !dragged.parent_id) return;
      await ipc.updateBookmark(dragged.id, dragged.url, dragged.title, false, null);
      const updated = await ipc.listBookmarks();
      render(updated);
      onBookmarksChanged?.();
    };

    gridEl?.addEventListener("dragover", handleRootDragOver);
    gridEl?.addEventListener("dragleave", (e) => {
      if (gridEl && !gridEl.contains(e.relatedTarget as Node | null)) {
        clearRootDropHighlight();
      }
    });
    gridEl?.addEventListener("drop", handleRootDrop);

    if (openFolderId) {
      const menu = section.querySelector<HTMLElement>(
        `[data-folder-menu="${CSS.escape(openFolderId)}"]`
      );
      const btn = section.querySelector<HTMLElement>(
        `.welcome-folder-card[data-folder-id="${CSS.escape(openFolderId)}"]`
      );
      if (menu) {
        menu.dataset.open = "true";
        menu.classList.remove("hidden");
        setFolderButtonState(btn, true);
      }
    }
  };

  return { element: section, render };
}
