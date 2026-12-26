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

import "./styles/main.css";
import { ipc } from "./services/ipc";
import { createTitlebar, type TitlebarElement } from "./components/titlebar";
import { createDock, type DockController } from "./components/dock";
import { createWebBar, type WebBarController } from "./components/web_bar";
import { createWelcomeScreen, type WelcomeScreenElement } from "./components/welcome";
import { createForbiddenHome, type ForbiddenHomeElement } from "./components/forbidden_home";
import {
  playForbiddenAnimationById,
  resolveForbiddenAnimationStyle,
} from "./components/forbidden_animations_registry";
import { createSplitPresetsSection } from "./components/split_presets";
import type {
  AppConfig,
  DownloadItem,
  MinimizedTab,
  SplitBounds,
  SplitPreset,
  SplitRatioChangedEvent,
} from "./types";
import {
  normalizeUrl as normalizeUrlHelper,
  deriveTitleFromInput,
  getTabEffectiveUrl,
  getTabEffectiveTitle,
} from "./utils/url";
import {
  normalizeUrlForCache,
  onFaviconCached,
} from "./utils/favicon";
import { recordSearchHistory } from "./utils/autocomplete";
import {
  createDragSplitOverlay,
  type DragSplitOverlayController,
} from "./components/split/drag_overlay";
import {
  createSettingsPage,
  type SettingsPageController,
} from "./components/settings_page";
import {
  createMediaController,
  type MediaController,
} from "./components/media_controller";
import {
  createPerformanceController,
  type PerformanceController,
} from "./components/performance_controller";
import {
  createBookmarksController,
  createWelcomeBookmarksSection,
  type BookmarksController,
} from "./components/bookmarks";
import {
  createHistoryPage,
  type HistoryPageController,
} from "./components/history";
import {
  createSitePermissionsPage,
  type SitePermissionsPageController,
} from "./components/site_permissions";
import {
  createExtensionsPage,
  type ExtensionsPageController,
} from "./components/extensions_page";
import {
  createForbiddenAnimationsPage,
  type ForbiddenAnimationsPageController,
} from "./components/forbidden_animations_page";
import {
  createThemesPage,
  type ThemesPageController,
} from "./components/themes_page";
import { applyYoonSpaceTheme } from "./components/themes_registry";
import { createHomepageWallpaper, type HomepageWallpaperController } from "./components/wallpaper";
import type { HistoryItem } from "./types";

let currentConfig: AppConfig;
let isViewOpen = false;
let activeTab: MinimizedTab | null = null;
let activeSplitPane: "left" | "right" = "left";
let dock: DockController;
let titlebar: TitlebarElement;
let webBar: WebBarController;
let isShieldOpen = false;
let isDeepSeekOpen = false;
let isDownloadOpen = false;
let isMediaOpen = false;
let isBookmarkOpen = false;
let isHistoryOpen = false;
let isSitePermissionsOpen = false;
let isExtensionsOpen = false;
let isForbiddenAnimationsOpen = false;
let isThemesOpen = false;
let isPerformanceOpen = false;
let mediaController: MediaController;
let bookmarksController: BookmarksController;
let historyPage: HistoryPageController;
let sitePermissionsPage: SitePermissionsPageController;
let extensionsPage: ExtensionsPageController;
let forbiddenAnimationsPage: ForbiddenAnimationsPageController;
let themesPage: ThemesPageController;
let cachedRecentHistory: HistoryItem[] = [];
let performanceController: PerformanceController;
let isSpawning = false;
let dragOverlay: DragSplitOverlayController;
let settingsPage: SettingsPageController;
let isSettingsOpen = false;
let previousViewBeforeSettings: "tab" | "welcome" = "welcome";
let previousViewBeforeHistory: "settings" | "tab" | "welcome" = "settings";
let previousViewBeforePermissions: "settings" | "tab" | "welcome" = "settings";
let isDropHandled = false;
let mainWrapper: HTMLElement;
let updateLayoutOffset: () => void = () => {};
let isForbiddenMode = false;
let isForbiddenTransitioning = false;
let wallpaperLayerWasHidden = true;
let wallpaperControlsWereHidden = true;
interface SavedNormalModeState {
  tabs: MinimizedTab[];
  activeTab: MinimizedTab | null;
  activeTabId: string | null;
  wasViewOpen: boolean;
  activeSplitPane: "left" | "right";
}
let savedNormalModeState: SavedNormalModeState | null = null;
const preservedNormalTabIds = new Set<string>();
let forbiddenHomeEl: ForbiddenHomeElement | null = null;
let welcomeScreenEl: WelcomeScreenElement | null = null;
let wallpaperController: HomepageWallpaperController | null = null;
const loadingTabViews = new Set<string>();

function isTabLoading(tab: MinimizedTab | null): boolean {
  if (!tab) return false;
  if (tab.isSplit) {
    return loadingTabViews.has(`${tab.id}_left`) || loadingTabViews.has(`${tab.id}_right`);
  }
  return loadingTabViews.has(tab.id);
}

function syncTitlebarLoadingState() {
  titlebar?.setLoading?.(isViewOpen && isTabLoading(activeTab));
}

function getSplitBounds(): SplitBounds {
  const uiScale = Math.max(0.5, Math.min(2.0, (currentConfig?.ui_scale ?? 100) / 100));
  const dockWidth = dock ? dock.getWidth() : 64;
  const leftOffset = isMediaOpen || isBookmarkOpen || isPerformanceOpen ? 360 : 0;
  const rightOffset = isShieldOpen || isDownloadOpen || isDeepSeekOpen ? 360 : 0;
  const headerHeight = 80;
  const webBarHeight = 28;
  const topOffset = headerHeight + webBarHeight;
  return {
    x: Math.round((dockWidth + leftOffset) * uiScale),
    y: Math.round(topOffset * uiScale),
    width: Math.max(300, Math.round((window.innerWidth - dockWidth - leftOffset - rightOffset) * uiScale)),
    height: Math.max(300, Math.round((window.innerHeight - topOffset) * uiScale)),
    split_ratio: activeTab?.isSplit ? (activeTab.splitRatio ?? 0.5) : undefined,
  };
}

function updateShieldForTab(tab: MinimizedTab | null) {
  mediaController?.updateActiveTab(tab);
  bookmarksController?.updateActiveSite(tab, isViewOpen && Boolean(tab));
  const sc = titlebar?.shieldController;
  if (!sc) return;
  if (!tab) {
    sc.setTabId(null);
    sc.setDomain("YoonSpace");
    sc.updateBreakdown({ total: 0, trackers: 0, ads: 0, miners: 0 });
    return;
  }
  sc.setTabId(tab.id);
  if (tab.isSplit && tab.leftUrl && tab.rightUrl) {
    try {
      const leftDomain = new URL(tab.leftUrl).hostname.replace(/^www\./, "");
      const rightDomain = new URL(tab.rightUrl).hostname.replace(/^www\./, "");
      sc.setDomain(`${leftDomain} | ${rightDomain}`);
    } catch {
      sc.setDomain("Split View");
    }
  } else {
    const targetUrl = tab.url || tab.leftUrl || "";
    try {
      const domain = new URL(targetUrl).hostname.replace(/^www\./, "");
      sc.setDomain(domain);
    } catch {
      sc.setDomain("Current Website");
    }
  }
  ipc.getTabShieldBreakdown(tab.id).then((breakdown) => {
    sc.updateBreakdown(breakdown);
  });
}

function showMainCanvas() {
  titlebar?.setLoading?.(false);
  const mainCanvas = document.getElementById("main-canvas");
  if (!mainCanvas) return;
  mainCanvas.classList.add("transition-opacity", "duration-200", "ease-out", "opacity-0");
  mainCanvas.classList.remove("hidden");
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      mainCanvas.classList.remove("opacity-0");
      mainCanvas.classList.add("opacity-100");
    });
  });
}

function hideMainCanvas() {
  document.getElementById("main-canvas")?.classList.add("hidden");
}

function scheduleTelemetryRefresh() {
  setTimeout(refreshTelemetry, 200);
}

function normalizeUrl(input: string, activeEngineId: string): string {
  return normalizeUrlHelper(input, currentConfig.search_engines, activeEngineId);
}

function setOmnibarText(text: string) {
  if (titlebar?.setOmnibarValue) {
    titlebar.setOmnibarValue(text);
    return;
  }
  const omnibarInput = document.getElementById("global-omnibar-input") as HTMLInputElement | null;
  if (omnibarInput) {
    omnibarInput.value = text;
  }
}

async function handleSpawnPreset(preset: SplitPreset) {
  if (isSettingsOpen) {
    isSettingsOpen = false;
    settingsPage?.hide();
  }
  if (isSpawning) {
    console.warn("[YoonSpace] Spawn ignored: already initializing a view");
    return;
  }
  isSpawning = true;
  const tabId = "preset-" + preset.id;

  let leftTitle = deriveTitleFromInput(preset.left_url) || "Left View";
  let rightTitle = deriveTitleFromInput(preset.right_url) || "Right View";
  if (preset.title.includes("|")) {
    const parts = preset.title.split("|").map((p) => p.trim());
    leftTitle = parts[0] || leftTitle;
    rightTitle = parts[1] || rightTitle;
  }

  const initialZoom = currentConfig.default_zoom || 1.0;
  activeTab = {
    id: tabId,
    title: preset.title,
    url: preset.left_url,
    query: preset.title,
    isSplit: true,
    leftUrl: preset.left_url,
    rightUrl: preset.right_url,
    leftTitle,
    rightTitle,
    splitRatio: 0.5,
    zoomLevel: initialZoom,
    leftZoomLevel: initialZoom,
    rightZoomLevel: initialZoom,
  };

  dock.addTab(activeTab);
  dock.setActiveTabId(activeTab.id);

  const bounds = getSplitBounds();

  try {
    webBar.startProgress("left");
    webBar.startProgress("right");
    titlebar?.setLoading?.(true);

    await ipc.spawnSplit(
      preset.left_url,
      preset.right_url,
      bounds,
      activeTab.id,
      initialZoom,
      initialZoom
    );
    isViewOpen = true;
    hideMainCanvas();
    syncTitlebarLoadingState();

    webBar.setSplitMode(leftTitle, rightTitle, 0.5);
    webBar.setZoomLevel(initialZoom, "left");
    webBar.setZoomLevel(initialZoom, "right");
    webBar.show();
    updateShieldForTab(activeTab);
  } catch (e) {
    console.error("Failed to spawn preset:", e);
  } finally {
    isSpawning = false;
  }
}

async function openNewSingleTab(targetUrl: string, displayTitle: string, omnibarText: string) {
  if (isSpawning) {
    console.warn("[YoonSpace] Spawn single view ignored: already initializing a view");
    return;
  }
  isSpawning = true;

  const initialZoom = currentConfig.default_zoom || 1.0;
  activeTab = {
    id: "tab-" + Date.now(),
    title: displayTitle,
    url: targetUrl,
    query: omnibarText,
    isSplit: false,
    zoomLevel: initialZoom,
  };

  dock.addTab(activeTab);
  dock.setActiveTabId(activeTab.id);

  try {
    webBar.startProgress("single");
    titlebar?.setLoading?.(true);

    await ipc.spawnSingleView(targetUrl, getSplitBounds(), activeTab.id, initialZoom);
    isViewOpen = true;
    hideMainCanvas();
    syncTitlebarLoadingState();

    webBar.setSingleMode(displayTitle);
    webBar.setZoomLevel(initialZoom, "single");
    webBar.show();
    setOmnibarText(omnibarText);
    updateShieldForTab(activeTab);
  } catch (e) {
    console.error("Failed to spawn single view:", e);
  } finally {
    isSpawning = false;
  }
}

function closeOverlayPages() {
  if (isSettingsOpen) {
    isSettingsOpen = false;
    settingsPage?.hide();
  }
  if (isHistoryOpen) {
    historyPage?.hide(undefined, true);
    isHistoryOpen = false;
  }
  if (isSitePermissionsOpen) {
    sitePermissionsPage?.hide(undefined, true);
    isSitePermissionsOpen = false;
  }
  if (isExtensionsOpen) {
    extensionsPage?.hide(undefined, true);
    isExtensionsOpen = false;
  }
  if (isForbiddenAnimationsOpen) {
    forbiddenAnimationsPage?.hide(undefined, true);
    isForbiddenAnimationsOpen = false;
  }
  if (isThemesOpen) {
    themesPage?.hide(undefined, true);
    isThemesOpen = false;
  }
}

function resetWelcomeInput() {
  setOmnibarText("");
  const welcomeInput = document.getElementById("engineerOmniInput") as HTMLInputElement | null;
  if (welcomeInput) {
    welcomeInput.value = "";
    welcomeInput.dispatchEvent(new Event("input", { bubbles: true }));
  }
  forbiddenHomeEl?.clearInput();
}

function showMainCanvasInstant() {
  const mainCanvas = document.getElementById("main-canvas");
  if (!mainCanvas) return;
  mainCanvas.classList.remove("hidden", "opacity-0");
  mainCanvas.classList.add("opacity-100");
}

async function setForbiddenMode(enabled: boolean) {
  if (enabled === isForbiddenMode || isForbiddenTransitioning) return;
  isForbiddenTransitioning = true;
  isForbiddenMode = enabled;
  closeOverlayPages();

  if (enabled) {
    savedNormalModeState = {
      tabs: dock.getTabs().map((tab) => ({ ...tab })),
      activeTab,
      activeTabId: activeTab?.id ?? null,
      wasViewOpen: isViewOpen && Boolean(activeTab),
      activeSplitPane,
    };
  }

  // Native webviews render above the UI layer, so get them out of the way first.
  try {
    await ipc.hideWebviews();
  } catch (e) {
    console.warn("Failed to hide webviews for Forbidden Mode transition:", e);
  }

  // Backend session swap / tab teardown runs while the animation plays.
  const backendSync = ipc.setForbiddenMode(enabled);
  const tabsToRestoreAfterTransition: MinimizedTab[] = [];

  try {
    const animStyle = resolveForbiddenAnimationStyle(currentConfig);
    await playForbiddenAnimationById(
      animStyle,
      enabled,
      () => {
        // Midpoint: screen is fully covered, swap everything underneath.
        if (enabled) {
          dock.replaceTabs([], null, true);
          activeTab = null;
          isViewOpen = false;
        } else {
          const restored = savedNormalModeState;
          savedNormalModeState = null;
          if (restored) {
            const restoredTabs = restored.tabs;
            for (const tab of restoredTabs) {
              preservedNormalTabIds.add(tab.id);
            }
            const restoredActiveTab = restored.activeTabId
              ? restoredTabs.find((tab) => tab.id === restored.activeTabId) ?? restored.activeTab
              : null;
            const restoreView = restored.wasViewOpen && Boolean(restoredActiveTab);
            dock.replaceTabs(restoredTabs, restoreView && restoredActiveTab ? restoredActiveTab.id : null);
            activeTab = restoreView ? restoredActiveTab : null;
            activeSplitPane = restored.activeSplitPane;
            isViewOpen = false;
            if (restoreView && restoredActiveTab) {
              tabsToRestoreAfterTransition.push(restoredActiveTab);
            }
          } else {
            dock.replaceTabs([], null);
            activeTab = null;
            isViewOpen = false;
          }
        }
        webBar.hide();
        updateShieldForTab(null);
        titlebar?.setForbiddenMode?.(enabled);
        dock?.setForbiddenActive(enabled);
        document.documentElement.dataset.forbidden = enabled ? "true" : "false";

        const wpLayer = wallpaperController?.layerElement;
        const wpControls = wallpaperController?.controlsElement;

        if (enabled) {
          wallpaperLayerWasHidden = wpLayer?.classList.contains("hidden") ?? true;
          wallpaperControlsWereHidden = wpControls?.classList.contains("hidden") ?? true;
          welcomeScreenEl?.classList.add("hidden");
          wallpaperController?.setForbiddenMode(true);
          forbiddenHomeEl?.setVisibleInstant(true);
          showMainCanvasInstant();
          setOmnibarText("");
          forbiddenHomeEl?.clearInput();
        } else {
          forbiddenHomeEl?.setVisibleInstant(false);
          welcomeScreenEl?.classList.remove("hidden");
          wallpaperController?.setForbiddenMode(false);
          if (wallpaperLayerWasHidden) wpLayer?.classList.add("hidden");
          if (wallpaperControlsWereHidden) wpControls?.classList.add("hidden");
          showMainCanvasInstant();
          resetWelcomeInput();
        }
      },
      { skipAnimation: Boolean(currentConfig.disable_forbidden_animation) }
    );
    await backendSync;
  } finally {
    isForbiddenTransitioning = false;
    scheduleTelemetryRefresh();
    if (enabled) {
      forbiddenHomeEl?.focusInput();
    } else if (tabsToRestoreAfterTransition.length > 0) {
      await handleRestoreTab(tabsToRestoreAfterTransition[0]);
    }
  }
}

async function handleSearch(query: string, engineId: string, forceNewTab = false) {
  closeOverlayPages();
  const targetUrl = normalizeUrl(query, engineId);
  const displayTitle = deriveTitleFromInput(query);
  if (!isForbiddenMode) {
    recordSearchHistory(query, targetUrl, displayTitle);
  }

  // If a single or split tab is currently active and open, navigate in-place instead of creating a new tab!
  if (!forceNewTab && isViewOpen && activeTab && !activeTab.isSplit) {
    activeTab.url = targetUrl;
    activeTab.query = query;
    activeTab.title = displayTitle;

    dock.updateTabTitle(activeTab.id, displayTitle);
    dock.updateTabUrl(activeTab.id, targetUrl);
    webBar.setSingleMode(displayTitle);
    webBar.startProgress("single");
    titlebar?.setLoading?.(true);
    setOmnibarText(query);

    try {
      await ipc.navigateTab(activeTab.id, targetUrl);
      updateShieldForTab(activeTab);
    } catch (e) {
      console.error("Failed to navigate current tab:", e);
    }
    return;
  }

  if (!forceNewTab && isViewOpen && activeTab && activeTab.isSplit) {
    const pane = activeSplitPane;
    if (pane === "left") {
      activeTab.leftUrl = targetUrl;
      activeTab.leftTitle = displayTitle;
      webBar.setLeftTitle(displayTitle);
    } else {
      activeTab.rightUrl = targetUrl;
      activeTab.rightTitle = displayTitle;
      webBar.setRightTitle(displayTitle);
    }
    const combined = `${activeTab.leftTitle || "Left"} | ${activeTab.rightTitle || "Right"}`;
    activeTab.title = combined;
    dock.updateTabTitle(activeTab.id, combined, activeTab.leftTitle, activeTab.rightTitle);
    dock.updateTabUrl(activeTab.id, targetUrl, pane);
    webBar.startProgress(pane);
    titlebar?.setLoading?.(true);
    setOmnibarText(targetUrl);

    try {
      await ipc.navigateSplit(pane, targetUrl);
      updateShieldForTab(activeTab);
    } catch (e) {
      console.error(`Failed to navigate split ${pane} pane:`, e);
    }
    return;
  }

  await openNewSingleTab(targetUrl, displayTitle, query);
}

async function refreshTelemetry() {
  const ramBadge = document.getElementById("telemetry-ram");
  try {
    const stats = await ipc.getTelemetry();
    if (ramBadge) {
      ramBadge.textContent = `${stats.total_rss_mb.toFixed(0)} MB RAM`;
    }
  } catch {
    // ignore
  }
}

// User clicked Minimize on top web bar -> hides web view and shows workspace without reloading
async function handleMinimizeWeb() {
  await handleHomeClick();
}

// Close a specific tab (from sidebar or top web bar)
async function handleCloseTab(tabId: string) {
  const isClosingActive = activeTab && activeTab.id === tabId;
  preservedNormalTabIds.delete(tabId);
  dock.removeTab(tabId);
  loadingTabViews.delete(tabId);
  loadingTabViews.delete(`${tabId}_left`);
  loadingTabViews.delete(`${tabId}_right`);

  try {
    await ipc.closeTab(tabId);
    scheduleTelemetryRefresh();
  } catch (e) {
    console.error("Failed to close webview on tab close:", e);
  }

  if (isClosingActive) {

    isViewOpen = false;
    activeTab = null;
    webBar.hide();

    // Check if other tabs remain in the sidebar
    const remainingTabs = dock.getTabs();
    if (remainingTabs.length > 0) {
      const nextTab = remainingTabs[remainingTabs.length - 1];
      await handleRestoreTab(nextTab);
      return;
    }

    // No tabs remain: return to Welcome screen
    updateShieldForTab(null);
    showMainCanvas();
    resetWelcomeInput();
    dock.setActiveTabId(null);
  }
}

// User clicked Close on top web bar -> closes active tab
async function handleCloseWeb() {
  if (activeTab) {
    await handleCloseTab(activeTab.id);
  } else {
    await handleMinimizeWeb();
  }
}

async function collapseSplitPane(paneToRemove: "left" | "right", keepRemovedAsTab: boolean) {
  const removedUrl = paneToRemove === "left" ? activeTab?.leftUrl : activeTab?.rightUrl;
  const removedTitle = paneToRemove === "left" ? activeTab?.leftTitle : activeTab?.rightTitle;
  const remainingUrl = paneToRemove === "left" ? activeTab?.rightUrl : activeTab?.leftUrl;
  const remainingTitle = (paneToRemove === "left" ? activeTab?.rightTitle : activeTab?.leftTitle) || "Web View";

  if (!activeTab || !activeTab.isSplit || !remainingUrl || (keepRemovedAsTab && !removedUrl)) {
    await (keepRemovedAsTab ? handleMinimizeWeb() : handleCloseWeb());
    return;
  }

  if (isSpawning) return;
  isSpawning = true;

  const tabId = activeTab.id;
  const targetPaneTabId = keepRemovedAsTab ? `tab-${Date.now()}` : `close-${Date.now()}`;
  if (keepRemovedAsTab && removedUrl) {
    dock.addTab({
      id: targetPaneTabId,
      title: removedTitle || "Web Tab",
      url: removedUrl,
      isSplit: false,
    });
  }

  activeTab.isSplit = false;
  activeTab.url = remainingUrl;
  activeTab.title = remainingTitle;
  delete activeTab.leftUrl;
  delete activeTab.rightUrl;
  delete activeTab.leftTitle;
  delete activeTab.rightTitle;
  delete activeTab.splitRatio;

  dock.addTab(activeTab);
  dock.setActiveTabId(activeTab.id);

  const bounds = getSplitBounds();
  try {
    const minimized = await ipc.minimizeSplitPane(tabId, paneToRemove, targetPaneTabId, bounds);
    if (minimized && !keepRemovedAsTab) {
      await ipc.closeTab(targetPaneTabId);
    } else if (!minimized) {
      await ipc.closeTab(tabId);
      await ipc.spawnSingleView(remainingUrl, bounds, activeTab.id);
    }
    webBar.setSingleMode(remainingTitle);
    setOmnibarText(remainingUrl);
    updateShieldForTab(activeTab);
    scheduleTelemetryRefresh();
  } catch (e) {
    console.error(`Failed to ${keepRemovedAsTab ? "minimize" : "close"} ${paneToRemove} pane:`, e);
  } finally {
    isSpawning = false;
  }
}

// User clicked on a tab on the sidebar dock -> restores / activates it
async function handleRestoreTab(tab: MinimizedTab) {
  closeOverlayPages();
  activeTab = tab;
  dock.setActiveTabId(tab.id);

  const bounds = getSplitBounds();

  webBar.resetProgress();

  try {
    const shown = await ipc.showTabView(tab.id, bounds);
    if (shown) {
      preservedNormalTabIds.delete(tab.id);
    } else if (!preservedNormalTabIds.has(tab.id)) {
      if (tab.isSplit && tab.leftUrl && tab.rightUrl) {
        await ipc.spawnSplit(tab.leftUrl, tab.rightUrl, bounds, tab.id);
      } else {
        await ipc.spawnSingleView(tab.url || "", bounds, tab.id);
      }
    }

    syncTitlebarLoadingState();

    const tabZoom = tab.zoomLevel ?? currentConfig.default_zoom ?? 1.0;
    if (tab.isSplit && tab.leftUrl && tab.rightUrl) {
      let leftTitle = tab.leftTitle || "Left Pane";
      let rightTitle = tab.rightTitle || "Right Pane";
      if (!tab.leftTitle && tab.title.includes("|")) {
        const parts = tab.title.split("|").map((p) => p.trim());
        leftTitle = parts[0] || leftTitle;
        rightTitle = parts[1] || rightTitle;
      }
      webBar.setSplitMode(leftTitle, rightTitle, tab.splitRatio ?? 0.5);
      webBar.setZoomLevel(tab.leftZoomLevel ?? tabZoom, "left");
      webBar.setZoomLevel(tab.rightZoomLevel ?? tabZoom, "right");
      webBar.show();
    } else {
      webBar.setSingleMode(tab.title);
      webBar.setZoomLevel(tabZoom, "single");
      webBar.show();
    }

    isViewOpen = true;
    hideMainCanvas();
    setOmnibarText(tab.url || tab.query || tab.title || "");
    updateShieldForTab(tab);
  } catch (e) {
    console.error("Failed to restore tab:", e);
  }
}

async function handleTabDragStart(tab: MinimizedTab) {
  isDropHandled = false;

  if (isViewOpen && activeTab) {
    if (activeTab.id !== tab.id) {
      dragOverlay.show(tab.title, getSplitBounds());
    }
    await ipc.setDragMode(true);
  }
}

function handleTabDragMove(_tab: MinimizedTab, x: number, y: number) {
  const isOutside = x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight;
  if (isOutside) {
    dragOverlay.hide();
    return;
  }
  if (isViewOpen && activeTab && activeTab.id !== _tab.id) {
    dragOverlay.show(_tab.title, getSplitBounds());
  }
  dragOverlay.updateDragPosition(x, y, getSplitBounds());
}

async function handleTabDragEnd(
  tab: MinimizedTab,
  x: number,
  y: number,
  screenX?: number,
  screenY?: number
) {
  dragOverlay.hide();

  let isOutsideWindow = x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight;
  if (!isOutsideWindow) {
    isOutsideWindow = await ipc.isCursorOutsideMainWindow();
  }
  if (isOutsideWindow) {
    isDropHandled = true;
    const wasActive = activeTab?.id === tab.id;
    dock.removeTab(tab.id);
    if (wasActive) {
      activeTab = null;
      isViewOpen = false;
      webBar.hide();
      updateShieldForTab(null);
      dock.setActiveTabId(null);
      showMainCanvas();
    }
    await ipc.setDragMode(false);
    if (!wasActive && isViewOpen && activeTab) {
      await ipc.showTabView(activeTab.id, getSplitBounds());
    }
    await ipc.popoutTab({
      tabId: tab.id,
      url: getTabEffectiveUrl(tab),
      title: getTabEffectiveTitle(tab),
      isForbidden: isForbiddenMode,
      screenX: screenX ?? window.screenX + x,
      screenY: screenY ?? window.screenY + y,
    });
    return;
  }

  // 1. Dropped into the split tiling area
  const bounds = getSplitBounds();
  if (
    isViewOpen &&
    activeTab &&
    activeTab.id !== tab.id &&
    x >= bounds.x &&
    x <= bounds.x + bounds.width &&
    y >= bounds.y &&
    y <= bounds.y + bounds.height
  ) {
    isDropHandled = true;
    const isLeft = x < bounds.x + bounds.width / 2;
    await handleSplitWithActive(tab, isLeft ? "left" : "right");
    return;
  }

  // 2. Dropped onto canvas while on Welcome screen -> open / restore the tab without reload
  if (!isViewOpen && x >= bounds.x) {
    isDropHandled = true;
    await ipc.setDragMode(false);
    await handleRestoreTab(tab);
    return;
  }

  // 3. Dropped outside or cancelled drag -> restore the active view instantaneously without reloading!
  await ipc.setDragMode(false);
  if (!isDropHandled && isViewOpen && activeTab) {
    await ipc.showTabView(activeTab.id, bounds);
  }
}

async function handleTabDragCancel() {
  dragOverlay.hide();

  await ipc.setDragMode(false);
  if (!isDropHandled && isViewOpen && activeTab) {
    const bounds = getSplitBounds();
    await ipc.showTabView(activeTab.id, bounds);
  }
}

async function finalizeSplitMerge(
  targetTab: MinimizedTab,
  otherTabId: string,
  otherPane: "left" | "right",
  leftUrl: string,
  rightUrl: string,
  leftTitle: string,
  rightTitle: string
) {
  const bounds = getSplitBounds();
  const merged = await ipc.mergeTabsToSplit(targetTab.id, otherTabId, otherPane, bounds);
  if (!merged) {
    try {
      await ipc.closeTab(otherTabId);
    } catch {}
    try {
      await ipc.closeTab(targetTab.id);
    } catch {}
    await ipc.spawnSplit(leftUrl, rightUrl, bounds, targetTab.id);
  }
  await ipc.setDragMode(false);
  activeTab = targetTab;
  dock.setActiveTabId(targetTab.id);
  isViewOpen = true;
  hideMainCanvas();
  webBar.setSplitMode(leftTitle, rightTitle, 0.5);
  webBar.show();
  updateShieldForTab(targetTab);
  scheduleTelemetryRefresh();
}

async function handleSplitWithActive(draggedTab: MinimizedTab, pane: "left" | "right") {
  isDropHandled = true;
  if (!activeTab || activeTab.id === draggedTab.id || isSpawning) {
    await ipc.setDragMode(false);
    return;
  }
  isSpawning = true;
  dragOverlay.hide();

  const leftTab = pane === "left" ? draggedTab : activeTab;
  const rightTab = pane === "left" ? activeTab : draggedTab;
  const leftUrl = getTabEffectiveUrl(leftTab, "left");
  const leftTitle = getTabEffectiveTitle(leftTab, "left");
  const rightUrl = getTabEffectiveUrl(rightTab, "right");
  const rightTitle = getTabEffectiveTitle(rightTab, "right");

  dock.removeTab(draggedTab.id);

  if (activeTab.isSplit) {
    const replacedUrl = pane === "left" ? activeTab.leftUrl : activeTab.rightUrl;
    const replacedTitle = pane === "left" ? activeTab.leftTitle : activeTab.rightTitle;
    if (replacedUrl) {
      dock.addTab({
        id: "tab-" + Date.now(),
        title: replacedTitle || "Web View",
        url: replacedUrl,
        isSplit: false,
      });
    }
  }

  activeTab.isSplit = true;
  activeTab.leftUrl = leftUrl;
  activeTab.leftTitle = leftTitle;
  activeTab.rightUrl = rightUrl;
  activeTab.rightTitle = rightTitle;
  activeTab.title = `${leftTitle} | ${rightTitle}`;
  activeTab.splitRatio = 0.5;
  dock.addTab(activeTab);

  try {
    await finalizeSplitMerge(activeTab, draggedTab.id, pane, leftUrl, rightUrl, leftTitle, rightTitle);
  } catch (e) {
    console.error("Failed to spawn split view from drag:", e);
  } finally {
    isSpawning = false;
  }
}

// User clicked Home / Workspaces in dock
async function handleHomeClick() {
  const wasSettingsOpen = isSettingsOpen;
  if (isSettingsOpen) {
    isSettingsOpen = false;
  }
  const wasHistoryOpen = isHistoryOpen;
  if (isHistoryOpen) {
    isHistoryOpen = false;
  }
  const wasPermissionsOpen = isSitePermissionsOpen;
  if (isSitePermissionsOpen) {
    isSitePermissionsOpen = false;
  }
  const wasViewOpen = isViewOpen;
  isViewOpen = false;
  activeTab = null;

  if (wasViewOpen) {
    try {
      await ipc.hideWebviews();
      scheduleTelemetryRefresh();
    } catch (e) {
      console.error("Failed to hide webviews on workspace click:", e);
    }

    webBar.hide();
    updateShieldForTab(null);
  }

  if (wasSettingsOpen) {
    settingsPage?.hide(showMainCanvas);
  } else if (wasHistoryOpen) {
    historyPage?.hide(showMainCanvas);
  } else if (wasPermissionsOpen) {
    sitePermissionsPage?.hide(showMainCanvas);
  } else if (isExtensionsOpen) {
    isExtensionsOpen = false;
    extensionsPage?.hide(showMainCanvas);
  } else if (isForbiddenAnimationsOpen) {
    isForbiddenAnimationsOpen = false;
    forbiddenAnimationsPage?.hide(showMainCanvas);
  } else if (isThemesOpen) {
    isThemesOpen = false;
    themesPage?.hide(showMainCanvas);
  } else {
    showMainCanvas();
  }

  resetWelcomeInput();
  dock.setActiveTabId(null);
}

// Open a bookmarked URL in a dedicated new tab (or switch Settings/History off first)
async function handleOpenBookmark(rawUrl: string, title?: string) {
  closeOverlayPages();

  const targetUrl = normalizeUrlForCache(rawUrl);
  const displayTitle = title?.trim() || deriveTitleFromInput(targetUrl);
  if (!isForbiddenMode) {
    recordSearchHistory(targetUrl, targetUrl, displayTitle);
  }
  await openNewSingleTab(targetUrl, displayTitle, targetUrl);
}

async function startTelemetryLoop() {
  await refreshTelemetry();
  setInterval(refreshTelemetry, 2000);
}

window.addEventListener("resize", () => {
  if (isViewOpen) {
    const bounds = getSplitBounds();
    ipc.updateSplitLayout(bounds);
  }
  dragOverlay?.updateBounds(getSplitBounds());
});

async function handleOpenSettings() {
  if (isSettingsOpen) return;

  previousViewBeforeSettings = isViewOpen ? "tab" : "welcome";
  isSettingsOpen = true;

  if (isViewOpen) {
    try {
      await ipc.hideWebviews();
      scheduleTelemetryRefresh();
    } catch (e) {
      console.error("Failed to hide webviews for settings page:", e);
    }
  }

  webBar.hide();
  hideMainCanvas();
  dock.setActiveTabId("settings");
  settingsPage.show();
}

async function handleBackFromSettings() {
  if (!isSettingsOpen) return;

  isSettingsOpen = false;

  if (previousViewBeforeSettings === "tab" && activeTab) {
    settingsPage.hide(undefined, true);
    isViewOpen = true;
    webBar.show();
    dock.setActiveTabId(activeTab.id);
    try {
      await ipc.showTabView(activeTab.id, getSplitBounds());
      scheduleTelemetryRefresh();
    } catch (e) {
      console.error("Failed to restore active tab from settings:", e);
    }
  } else {
    isViewOpen = false;
    webBar.hide();
    dock.setActiveTabId(null);
    settingsPage.hide(showMainCanvas);
  }
}

async function handleOpenHistory(fromSettings = true) {
  if (isHistoryOpen) return;

  isHistoryOpen = true;

  if (fromSettings || isSettingsOpen) {
    previousViewBeforeHistory = "settings";
    isSettingsOpen = false;
    settingsPage?.hide(() => {
      historyPage?.show();
    }, true);
  } else {
    if (isViewOpen) {
      previousViewBeforeHistory = "tab";
      try {
        await ipc.hideWebviews();
        scheduleTelemetryRefresh();
      } catch (e) {
        console.error("Failed to hide webviews before opening history:", e);
      }
    } else {
      previousViewBeforeHistory = "welcome";
    }

    isViewOpen = false;
    webBar.hide();
    hideMainCanvas();
    dock.setActiveTabId("settings");
    historyPage?.show();
  }
}

async function handleBackFromHistory() {
  if (!isHistoryOpen) return;

  isHistoryOpen = false;

  if (previousViewBeforeHistory === "settings") {
    historyPage?.hide(() => {
      isSettingsOpen = true;
      settingsPage?.show();
    }, true);
  } else if (previousViewBeforeHistory === "tab" && activeTab) {
    historyPage?.hide(undefined, true);
    isViewOpen = true;
    webBar.show();
    dock.setActiveTabId(activeTab.id);
    try {
      await ipc.showTabView(activeTab.id, getSplitBounds());
      scheduleTelemetryRefresh();
    } catch (e) {
      console.error("Failed to restore active tab from history:", e);
    }
  } else {
    isViewOpen = false;
    webBar.hide();
    dock.setActiveTabId(null);
    historyPage?.hide(showMainCanvas);
  }
}

async function handleOpenSitePermissions(fromSettings = true) {
  if (isSitePermissionsOpen) return;

  isSitePermissionsOpen = true;

  if (fromSettings || isSettingsOpen) {
    previousViewBeforePermissions = "settings";
    isSettingsOpen = false;
    settingsPage?.hide(() => {
      sitePermissionsPage?.show();
    }, true);
  } else {
    if (isViewOpen) {
      previousViewBeforePermissions = "tab";
      try {
        await ipc.hideWebviews();
        scheduleTelemetryRefresh();
      } catch (e) {
        console.error("Failed to hide webviews before opening site permissions:", e);
      }
    } else {
      previousViewBeforePermissions = "welcome";
    }

    isViewOpen = false;
    webBar.hide();
    hideMainCanvas();
    dock.setActiveTabId("settings");
    sitePermissionsPage?.show();
  }
}

async function handleBackFromSitePermissions() {
  if (!isSitePermissionsOpen) return;

  isSitePermissionsOpen = false;

  if (previousViewBeforePermissions === "settings") {
    sitePermissionsPage?.hide(() => {
      isSettingsOpen = true;
      settingsPage?.show();
    }, true);
  } else if (previousViewBeforePermissions === "tab" && activeTab) {
    sitePermissionsPage?.hide(undefined, true);
    isViewOpen = true;
    webBar.show();
    dock.setActiveTabId(activeTab.id);
    try {
      await ipc.showTabView(activeTab.id, getSplitBounds());
      scheduleTelemetryRefresh();
    } catch (e) {
      console.error("Failed to restore active tab from site permissions:", e);
    }
  } else {
    isViewOpen = false;
    webBar.hide();
    dock.setActiveTabId(null);
    sitePermissionsPage?.hide(showMainCanvas);
  }
}

async function init() {
  const app = document.getElementById("app")!;
  app.innerHTML = "";

  currentConfig = await ipc.getAppConfig();
  applyYoonSpaceTheme(currentConfig.theme);

  const handleBack = () => {
    if (isSettingsOpen) {
      handleBackFromSettings();
      return;
    }
    if (isViewOpen && activeTab) {
      void ipc.goBack(activeTab.id);
    }
  };

  const handleForward = () => {
    if (isViewOpen && activeTab) {
      void ipc.goForward(activeTab.id);
    }
  };

  const handleReload = (hard = false) => {
    if (isViewOpen && activeTab) {
      const currentUrl = getTabEffectiveUrl(activeTab, activeSplitPane);
      if (currentUrl) {
        const omnibarInput = document.getElementById("global-omnibar-input") as HTMLInputElement | null;
        if (omnibarInput && document.activeElement === omnibarInput) {
          omnibarInput.blur();
        }
        setOmnibarText(currentUrl);
      }
      void ipc.reload(activeTab.id, hard);
    }
  };

  const handleStop = () => {
    if ((isViewOpen || isSpawning) && activeTab) {
      loadingTabViews.delete(activeTab.id);
      loadingTabViews.delete(`${activeTab.id}_left`);
      loadingTabViews.delete(`${activeTab.id}_right`);
      titlebar.setLoading?.(false);
      if (activeTab.isSplit) {
        webBar.cancelProgress("left");
        webBar.cancelProgress("right");
      } else {
        webBar.cancelProgress("single");
      }
      void ipc.stop(activeTab.id);
    }
  };

  updateLayoutOffset = () => {
    const dockWidth = dock ? dock.getWidth() : 64;
    const leftOffset = isMediaOpen || isBookmarkOpen || isPerformanceOpen ? 360 : 0;
    const rightOffset = isShieldOpen || isDownloadOpen || isDeepSeekOpen ? 360 : 0;
    mediaController?.setLeftOffset(dockWidth);
    bookmarksController?.setLeftOffset(dockWidth);
    performanceController?.setLeftOffset(dockWidth);
    webBar.setLeftOffset(dockWidth + leftOffset);
    webBar.setRightOffset(rightOffset);
    themesPage?.setLeftOffset(dockWidth + leftOffset);
    forbiddenAnimationsPage?.setLeftOffset(dockWidth + leftOffset);
    mainWrapper.style.paddingLeft = `${dockWidth + leftOffset}px`;
    mainWrapper.style.paddingRight = `${rightOffset}px`;
    if (wallpaperController) {
      wallpaperController.layerElement.style.left = `${dockWidth}px`;
    }
    if (isViewOpen) {
      const bounds = getSplitBounds();
      ipc.updateSplitLayout(bounds);
    }
    dragOverlay?.updateBounds(getSplitBounds());
  };

  const toggleLeftDrawer = (which: "performance" | "media" | "bookmark", isOpen?: boolean) => {
    const next =
      typeof isOpen === "boolean"
        ? isOpen
        : !(which === "performance" ? isPerformanceOpen : which === "media" ? isMediaOpen : isBookmarkOpen);

    if (next) {
      if (which !== "performance" && isPerformanceOpen) {
        performanceController?.hide();
        isPerformanceOpen = false;
        dock?.setPerformanceActive(false);
      }
      if (which !== "media" && isMediaOpen) {
        mediaController?.hide();
        isMediaOpen = false;
        dock?.setMediaActive(false);
      }
      if (which !== "bookmark" && isBookmarkOpen) {
        bookmarksController?.hide();
        isBookmarkOpen = false;
        dock?.setBookmarkActive(false);
      }
    }

    if (which === "performance") {
      isPerformanceOpen = next;
      next ? performanceController?.show() : performanceController?.hide();
      dock?.setPerformanceActive(next);
    } else if (which === "media") {
      isMediaOpen = next;
      next ? mediaController?.show() : mediaController?.hide();
      dock?.setMediaActive(next);
    } else {
      isBookmarkOpen = next;
      if (next) {
        bookmarksController?.updateActiveSite(isViewOpen ? activeTab : null, isViewOpen);
        bookmarksController?.show();
      } else {
        bookmarksController?.hide();
      }
      dock?.setBookmarkActive(next);
    }
    updateLayoutOffset();
  };

  const handlePerformanceToggle = (isOpen?: boolean) => toggleLeftDrawer("performance", isOpen);
  const handleMediaToggle = (isOpen?: boolean) => toggleLeftDrawer("media", isOpen);
  const handleBookmarkToggle = (isOpen?: boolean) => toggleLeftDrawer("bookmark", isOpen);

  const handleShieldToggle = (isOpen: boolean) => {
    isShieldOpen = isOpen;
    if (isShieldOpen) {
      if (isDownloadOpen) {
        titlebar.downloadController?.hideDrawer();
        isDownloadOpen = false;
      }
      if (isDeepSeekOpen) {
        titlebar.deepseekController?.closePopover();
        isDeepSeekOpen = false;
      }
    }
    updateLayoutOffset();
  };

  const handleDownloadToggle = (isOpen: boolean) => {
    isDownloadOpen = isOpen;
    if (isDownloadOpen) {
      if (isShieldOpen) {
        titlebar.shieldController?.closePopover();
        isShieldOpen = false;
      }
      if (isDeepSeekOpen) {
        titlebar.deepseekController?.closePopover();
        isDeepSeekOpen = false;
      }
    }
    updateLayoutOffset();
  };

  const handleDeepSeekToggle = (isOpen: boolean) => {
    isDeepSeekOpen = isOpen;
    if (isDeepSeekOpen) {
      if (isShieldOpen) {
        titlebar.shieldController?.closePopover();
        isShieldOpen = false;
      }
      if (isDownloadOpen) {
        titlebar.downloadController?.hideDrawer();
        isDownloadOpen = false;
      }
    }
    updateLayoutOffset();
  };

  const applyZoom = async (action: "in" | "out" | "reset", pane?: "single" | "left" | "right") => {
    if (!activeTab) return;
    const newZoom =
      action === "in"
        ? await ipc.zoomIn(activeTab.id, pane)
        : action === "out"
          ? await ipc.zoomOut(activeTab.id, pane)
          : await ipc.resetZoom(activeTab.id, pane);

    if (pane === "left") {
      activeTab.leftZoomLevel = newZoom;
      webBar.setZoomLevel(newZoom, "left");
    } else if (pane === "right") {
      activeTab.rightZoomLevel = newZoom;
      webBar.setZoomLevel(newZoom, "right");
    } else {
      activeTab.zoomLevel = newZoom;
      webBar.setZoomLevel(newZoom, "single");
    }
  };

  // 1. Titlebar (Fixed at top, height: 80px default)
  titlebar = createTitlebar(
    (url) => handleSearch(url, currentConfig.active_search_engine),
    handleBack,
    handleForward,
    handleReload,
    handleShieldToggle,
    handleDownloadToggle,
    handleOpenSettings,
    {
      getBookmarks: () => bookmarksController?.getBookmarks() || [],
      getHistory: () => (isForbiddenMode ? [] : cachedRecentHistory),
      getTabs: () => dock?.getTabs() || [],
      getEngineId: () => currentConfig.active_search_engine,
      canShowDropdown: () => true,
      useOverlay: true,
      getUiScale: () => Math.max(0.5, Math.min(2.0, (currentConfig?.ui_scale ?? 100) / 100)),
      isForbidden: () => isForbiddenMode,
      onSelectTab: (tabId) => {
        const tab = dock.getTab(tabId);
        if (tab) {
          void handleRestoreTab(tab);
        }
      },
    },
    (text, options) => {
      if (isViewOpen && activeTab) {
        void ipc.findInPage(activeTab.id, text, options);
      }
    },
    () => {
      if (activeTab) {
        void ipc.stopFindInPage(activeTab.id);
      }
    },
    handleStop,
    handleDeepSeekToggle
  );
  app.appendChild(titlebar);

  // 2. Web Header Bar (Fixed at top: 80px, left: 64px, right: 0, height: 28px)
  webBar = createWebBar({
    onMinimize: handleMinimizeWeb,
    onClose: handleCloseWeb,
    onMinimizeLeft: () => collapseSplitPane("left", true),
    onCloseLeft: () => collapseSplitPane("left", false),
    onMinimizeRight: () => collapseSplitPane("right", true),
    onCloseRight: () => collapseSplitPane("right", false),
    onZoomIn: (pane) => void applyZoom("in", pane),
    onZoomOut: (pane) => void applyZoom("out", pane),
    onResetZoom: (pane) => void applyZoom("reset", pane),
    onSelectPane: (pane) => {
      activeSplitPane = pane;
      if (activeTab && activeTab.isSplit) {
        void ipc.setActiveSplitPane(activeTab.id, pane);
        const url = pane === "left" ? activeTab.leftUrl : activeTab.rightUrl;
        if (url) setOmnibarText(url);
      }
      const omnibar = document.getElementById("global-omnibar-input") as HTMLInputElement | null;
      omnibar?.focus();
      omnibar?.select();
    },
  });
  app.appendChild(webBar.element);

  // 4. Main Canvas & Welcome Screen
  mainWrapper = document.createElement("div");
  mainWrapper.className =
    "pl-16 flex-1 min-h-0 pt-20 flex flex-col justify-start items-center bg-[#131313] overflow-y-auto custom-scrollbar transition-[padding] duration-200 ease-out";

  // 3. Compact Dock (64px)
  dock = createDock(
    (tabId) => {
      if (tabId === "home" || tabId === "workspaces") {
        if (isSettingsOpen) {
          isSettingsOpen = false;
          settingsPage?.hide();
        }
        if (isHistoryOpen) {
          historyPage?.hide(undefined, true);
          isHistoryOpen = false;
        }
        if (isSitePermissionsOpen) {
          sitePermissionsPage?.hide(undefined, true);
          isSitePermissionsOpen = false;
        }
        if (isExtensionsOpen) {
          extensionsPage?.hide(undefined, true);
          isExtensionsOpen = false;
        }
        if (isThemesOpen) {
          themesPage?.hide(undefined, true);
          isThemesOpen = false;
        }
        if (isForbiddenAnimationsOpen) {
          forbiddenAnimationsPage?.hide(undefined, true);
          isForbiddenAnimationsOpen = false;
        }
        handleHomeClick();
      } else if (tabId === "bookmarks") {
        handleBookmarkToggle();
      } else if (tabId === "settings") {
        if (isSettingsOpen) {
          handleBackFromSettings();
        } else {
          handleOpenSettings();
        }
      }
    },
    handleRestoreTab,
    handleCloseTab,
    () => handleBookmarkToggle(),
    () => {
      updateLayoutOffset();
    },
    handleTabDragStart,
    handleTabDragEnd,
    handleTabDragMove,
    handleTabDragCancel,
    () => {
      handleMediaToggle();
    },
    () => {
      handlePerformanceToggle();
    },
    () => {
      void setForbiddenMode(!isForbiddenMode);
    }
  );
  app.appendChild(dock.element);

  // Yoon Performance Controller (Left Drawer adjacent to Dock)
  performanceController = createPerformanceController(
    () => {
      isPerformanceOpen = false;
      dock.setPerformanceActive(false);
      updateLayoutOffset();
    },
    (preset) => {
      dock.setPerformancePreset(preset);
    }
  );
  performanceController.setLeftOffset(dock.getWidth());

  // Music & Media Controller (Left Drawer adjacent to Dock)
  mediaController = createMediaController(
    () => {
      isMediaOpen = false;
      dock.setMediaActive(false);
      updateLayoutOffset();
    },
    (url) => {
      handleSearch(url, currentConfig.active_search_engine);
    },
    (tabId) => {
      const tab = dock.getTab(tabId);
      if (tab) {
        handleRestoreTab(tab);
      }
    },
    (isPlaying) => {
      dock.setMediaPlaying(isPlaying);
    },
    currentConfig.media_volume ?? 100,
    (volumePct) => {
      currentConfig.media_volume = volumePct;
    }
  );
  mediaController.setLeftOffset(dock.getWidth());

  // Welcome screen bookmarks quick-access section
  const welcomeBookmarks = createWelcomeBookmarksSection(
    (url, title) => handleOpenBookmark(url, title),
    () => handleBookmarkToggle(true),
    () => {
      void bookmarksController?.refresh();
    }
  );

  // Bookmarks Drawer (Left Drawer adjacent to Dock, triggered by + button)
  bookmarksController = createBookmarksController(
    () => {
      isBookmarkOpen = false;
      dock.setBookmarkActive(false);
      updateLayoutOffset();
    },
    (url, title) => {
      handleOpenBookmark(url, title);
    },
    (bookmarksList) => {
      welcomeBookmarks.render(bookmarksList);
    }
  );
  bookmarksController.setLeftOffset(dock.getWidth());

  // History Page (Full page view, triggered from Settings "View History" / Ctrl+H)
  historyPage = createHistoryPage(
    handleBackFromHistory,
    (url, title) => {
      isHistoryOpen = false;
      historyPage?.hide(undefined, true);
      void handleOpenBookmark(url, title);
    },
    (url, title) => {
      isHistoryOpen = false;
      historyPage?.hide(undefined, true);
      void handleOpenBookmark(url, title);
    }
  );
  mainWrapper.appendChild(historyPage.element);

  sitePermissionsPage = createSitePermissionsPage(handleBackFromSitePermissions);
  mainWrapper.appendChild(sitePermissionsPage.element);

  // Prime cached recent history for instant address bar completions
  void ipc.listHistory(undefined, 100, 0).then((res) => {
    cachedRecentHistory = res.items || [];
  });

  // Synchronize initial Linux performance preset with dock
  void ipc
    .getPerformanceInfo()
    .then((info) => {
      if (info?.current_preset) {
        dock?.setPerformancePreset(info.current_preset);
      }
    })
    .catch(() => {});

  // Drag Split Overlay for dropping tab onto active view
  dragOverlay = createDragSplitOverlay();
  app.appendChild(dragOverlay.element);

  const homepageWallpaper = createHomepageWallpaper((transparency, persist) => {
    if (!currentConfig.wallpaper_settings) {
      currentConfig.wallpaper_settings = {
        folder_path: "",
        transparency,
        order: "randomized",
        change_interval_secs: 0,
      };
    } else {
      currentConfig.wallpaper_settings.transparency = transparency;
    }
    if (persist) {
      void ipc.updateAppConfig(currentConfig);
    }
  });

  // Settings Page with Cache, Search Engine, Shields & Preferences
  settingsPage = createSettingsPage(
    currentConfig,
    async (newConfig) => {
      currentConfig = newConfig;
      await ipc.updateAppConfig(newConfig);
      welcome.refreshEngines(newConfig);
      forbiddenHomeEl?.refreshEngines(newConfig);
      titlebar.downloadController?.refresh();
      void homepageWallpaper.applySettings(newConfig.wallpaper_settings);
      updateLayoutOffset();
    },
    handleBackFromSettings,
    () => void handleOpenHistory(true),
    () => void handleOpenSitePermissions(true),
    () => {
      if (isExtensionsOpen) return;
      isExtensionsOpen = true;
      isSettingsOpen = false;
      settingsPage?.hide(() => {
        extensionsPage?.show();
      }, true);
    },
    () => {
      if (isForbiddenAnimationsOpen) return;
      isForbiddenAnimationsOpen = true;
      isSettingsOpen = false;
      settingsPage?.hide(() => {
        forbiddenAnimationsPage?.show();
      }, true);
    },
    () => {
      if (isThemesOpen) return;
      isThemesOpen = true;
      isSettingsOpen = false;
      settingsPage?.hide(() => {
        themesPage?.show();
      }, true);
    }
  );
  mainWrapper.appendChild(settingsPage.element);

  extensionsPage = createExtensionsPage(() => {
    if (!isExtensionsOpen) return;
    isExtensionsOpen = false;
    extensionsPage?.hide(() => {
      isSettingsOpen = true;
      settingsPage?.show();
    }, true);
  });
  app.appendChild(extensionsPage.element);

  forbiddenAnimationsPage = createForbiddenAnimationsPage(
    currentConfig,
    (updatedConfig) => {
      currentConfig = updatedConfig;
    },
    () => {
      if (!isForbiddenAnimationsOpen) return;
      isForbiddenAnimationsOpen = false;
      forbiddenAnimationsPage?.hide(() => {
        isSettingsOpen = true;
        settingsPage?.show();
      }, true);
    }
  );
  app.appendChild(forbiddenAnimationsPage.element);

  themesPage = createThemesPage(
    currentConfig,
    (updatedConfig) => {
      currentConfig = updatedConfig;
    },
    () => {
      if (!isThemesOpen) return;
      isThemesOpen = false;
      themesPage?.hide(() => {
        isSettingsOpen = true;
        settingsPage?.show();
      }, true);
    }
  );
  app.appendChild(themesPage.element);

  const triggerShortcut = (rawKey: string) => {
    const key = rawKey.toLowerCase();
    if (key === "l") {
      const omnibar = document.getElementById("global-omnibar-input") as HTMLInputElement | null;
      omnibar?.focus();
      omnibar?.select();
    } else if (key === "t") {
      void handleHomeClick().then(() => {
        const welcomeInput = document.getElementById("engineerOmniInput") as HTMLInputElement | null;
        welcomeInput?.focus();
      });
    } else if (key === "w") {
      if (isViewOpen && activeTab) {
        void handleCloseTab(activeTab.id);
      }
    } else if (key === ",") {
      if (isHistoryOpen) void handleBackFromHistory();
      else if (isSitePermissionsOpen) void handleBackFromSitePermissions();
      else if (isSettingsOpen) handleBackFromSettings();
      else handleOpenSettings();
    } else if (key === "d") {
      handleBookmarkToggle();
    } else if (key === "h") {
      if (isHistoryOpen) void handleBackFromHistory();
      else void handleOpenHistory(isSettingsOpen);
    } else if (key === "b") {
      dock?.toggleExpanded();
    }
  };

  // Navigation keyboard shortcuts: Reload (Ctrl+R / F5), Back (Alt+Left), Forward (Alt+Right), Settings (Ctrl+,), Sidebar (Ctrl+B)
  window.addEventListener("keydown", (e) => {
    if (e.metaKey) return;
    const key = e.key.toLowerCase();
    // 0. Settings (Ctrl+,), Bookmarks (Ctrl+D), History (Ctrl+H), Sidebar (Ctrl+B), Omnibar (Ctrl+L), New Tab (Ctrl+T), Close Tab (Ctrl+W)
    if (
      e.ctrlKey &&
      (key === "," ||
        key === "d" ||
        key === "h" ||
        key === "b" ||
        key === "l" ||
        key === "t" ||
        (key === "w" && isViewOpen && activeTab))
    ) {
      e.preventDefault();
      triggerShortcut(key);
    }
    // Escape closes Bookmarks, History, Site Permissions, Media, Performance, or Settings if open
    else if (e.key === "Escape") {
      if (isBookmarkOpen) {
        e.preventDefault();
        handleBookmarkToggle(false);
      } else if (isHistoryOpen) {
        e.preventDefault();
        void handleBackFromHistory();
      } else if (isSitePermissionsOpen) {
        e.preventDefault();
        void handleBackFromSitePermissions();
      } else if (isMediaOpen) {
        e.preventDefault();
        handleMediaToggle(false);
      } else if (isPerformanceOpen) {
        e.preventDefault();
        handlePerformanceToggle(false);
      } else if (isSettingsOpen) {
        e.preventDefault();
        handleBackFromSettings();
      }
    }
    // 1. Reload (Ctrl+R / F5; Shift for hard reload ignoring cache)
    else if (
      (!e.ctrlKey && !e.altKey && e.key === "F5") ||
      (e.ctrlKey && !e.altKey && key === "r")
    ) {
      if (isSettingsOpen) {
        e.preventDefault();
        settingsPage.refreshCacheSize().catch(console.error);
        settingsPage.refreshVault().catch(console.error);
      } else if (isViewOpen && activeTab) {
        e.preventDefault();
        handleReload(e.shiftKey);
      } else {
        e.preventDefault();
        window.location.reload();
      }
    }
    // 2. Back (Alt+Left / Alt+ArrowLeft)
    else if (e.altKey && !e.ctrlKey && !e.shiftKey && (e.key === "ArrowLeft" || e.key === "Left")) {
      if (isSettingsOpen) {
        e.preventDefault();
        handleBackFromSettings();
      } else if (isViewOpen && activeTab) {
        e.preventDefault();
        handleBack();
      }
    }
    // 3. Forward (Alt+Right / Alt+ArrowRight)
    else if (
      e.altKey &&
      !e.ctrlKey &&
      !e.shiftKey &&
      (e.key === "ArrowRight" || e.key === "Right") &&
      isViewOpen &&
      activeTab &&
      !isSettingsOpen
    ) {
      e.preventDefault();
      handleForward();
    }
    // 4. Zoom In (Ctrl + Plus / Ctrl + Equal)
    else if (e.ctrlKey && (e.key === "+" || e.key === "=")) {
      if (isViewOpen && activeTab && !isSettingsOpen) {
        e.preventDefault();
        void applyZoom("in");
      }
    }
    // 5. Zoom Out (Ctrl + Minus)
    else if (e.ctrlKey && (e.key === "-" || e.key === "_")) {
      if (isViewOpen && activeTab && !isSettingsOpen) {
        e.preventDefault();
        void applyZoom("out");
      }
    }
    // 6. Zoom Reset (Ctrl + 0)
    else if (e.ctrlKey && e.key === "0") {
      if (isViewOpen && activeTab && !isSettingsOpen) {
        e.preventDefault();
        void applyZoom("reset");
      }
    }
    // 7. Open Find in Page Popover (Ctrl + F)
    else if (e.ctrlKey && e.key.toLowerCase() === "f") {
      if (!isSettingsOpen) {
        e.preventDefault();
        titlebar.openFindPopover?.();
      }
    }
  });

  // Ctrl + Mouse Wheel Zoom
  window.addEventListener(
    "wheel",
    (e) => {
      if (e.ctrlKey && isViewOpen && activeTab && !isSettingsOpen) {
        e.preventDefault();
        if (e.deltaY < 0) {
          void applyZoom("in");
        } else if (e.deltaY > 0) {
          void applyZoom("out");
        }
      }
    },
    { passive: false }
  );

  const main = document.createElement("main");
  main.id = "main-canvas";
  main.className =
    "relative w-full flex-1 flex flex-col items-center justify-center p-6 md:p-10";

  const welcome = createWelcomeScreen(
    currentConfig,
    handleSearch,
    async (engineId) => {
      currentConfig.active_search_engine = engineId;
      await ipc.updateAppConfig(currentConfig);
    },
    {
      getBookmarks: () => bookmarksController?.getBookmarks() || [],
      getHistory: () => cachedRecentHistory,
      getTabs: () => dock?.getTabs() || [],
      getEngineId: () => currentConfig.active_search_engine,
      isForbidden: () => true,
      onSelectTab: (tabId) => {
        const tab = dock.getTab(tabId);
        if (tab) {
          void handleRestoreTab(tab);
        }
      },
    }
  );

  const presets = createSplitPresetsSection(
    currentConfig.split_presets,
    handleSpawnPreset,
    async (updatedPresets) => {
      currentConfig.split_presets = updatedPresets;
      await ipc.updateAppConfig(currentConfig);
    }
  );
  welcome.classList.add("relative", "z-10");
  welcome.appendChild(welcomeBookmarks.element);
  welcome.appendChild(presets);

  const forbiddenHome = createForbiddenHome(
    currentConfig,
    handleSearch,
    async (engineId) => {
      currentConfig.active_search_engine = engineId;
      await ipc.updateAppConfig(currentConfig);
    },
    () => {
      void setForbiddenMode(false);
    },
    {
      getBookmarks: () => [],
      getHistory: () => [],
      getTabs: () => dock?.getTabs() || [],
      getEngineId: () => currentConfig.active_search_engine,
      isForbidden: () => true,
      onSelectTab: (tabId) => {
        const tab = dock.getTab(tabId);
        if (tab) {
          void handleRestoreTab(tab);
        }
      },
    }
  );

  welcomeScreenEl = welcome;
  forbiddenHomeEl = forbiddenHome;
  wallpaperController = homepageWallpaper;

  main.appendChild(homepageWallpaper.layerElement);
  main.appendChild(welcome);
  main.appendChild(forbiddenHome);
  main.appendChild(homepageWallpaper.controlsElement);
  mainWrapper.appendChild(main);
  app.appendChild(mainWrapper);

  void homepageWallpaper.applySettings(currentConfig.wallpaper_settings);

  // Autofocus welcome search bar on initial application launch
  setTimeout(() => {
    const welcomeInput = document.getElementById("engineerOmniInput") as HTMLInputElement | null;
    welcomeInput?.focus();
  }, 100);

  // 5. Real-time document title updates from WebKit
  type TitleChangedPayload = { tab_id?: string; title?: string };

  ipc.listen<TitleChangedPayload>("webview-title-changed", (event) => {
    const { tab_id, title } = event.payload || {};
    if (!title) return;

    // Keep the source tab's dock entry current even when it is in the
    // background (YouTube, for example, keeps changing its title).
    const sourceTab = tab_id ? dock.getTab(tab_id) : undefined;
    if (tab_id && sourceTab && !sourceTab.isSplit) {
      dock.updateTabTitle(tab_id, title);
    }

    // Only the active single tab may update the header bar and history.
    if (!isViewOpen || !activeTab || activeTab.isSplit) return;
    if (tab_id && tab_id !== activeTab.id) return;

    activeTab.title = title;
    webBar.setSingleMode(title);
    mediaController?.updateActiveTab(activeTab);
    bookmarksController?.updateActiveSite(activeTab, isViewOpen);
    if (activeTab.url && !isForbiddenMode) {
      void ipc.updateHistoryTitle(activeTab.url, title);
      if (isHistoryOpen) {
        void historyPage?.refresh();
      }
    }
  });

  const handleSplitTitleChanged = (pane: "left" | "right", payload?: TitleChangedPayload) => {
    const { tab_id, title } = payload || {};
    if (!title || !tab_id) return;

    const sourceTab = dock.getTab(tab_id);
    if (!sourceTab || !sourceTab.isSplit) return;

    const leftTitle = pane === "left" ? title : sourceTab.leftTitle || "Left";
    const rightTitle = pane === "right" ? title : sourceTab.rightTitle || "Right";
    const combined = `${leftTitle} | ${rightTitle}`;
    dock.updateTabTitle(tab_id, combined, leftTitle, rightTitle);

    // Only the active split tab may update the header bar and history.
    if (!isViewOpen || !activeTab || !activeTab.isSplit || tab_id !== activeTab.id) return;
    if (pane === "left") {
      activeTab.leftTitle = title;
      webBar.setLeftTitle(title);
    } else {
      activeTab.rightTitle = title;
      webBar.setRightTitle(title);
    }
    activeTab.title = combined;
    mediaController?.updateActiveTab(activeTab);
    bookmarksController?.updateActiveSite(activeTab, isViewOpen);
    const paneUrl = pane === "left" ? activeTab.leftUrl : activeTab.rightUrl;
    if (paneUrl && !isForbiddenMode) {
      void ipc.updateHistoryTitle(paneUrl, title);
    }
  };

  ipc.listen<TitleChangedPayload>("webview-split-left-title-changed", (event) => {
    handleSplitTitleChanged("left", event.payload);
  });

  ipc.listen<TitleChangedPayload>("webview-split-right-title-changed", (event) => {
    handleSplitTitleChanged("right", event.payload);
  });

  // 5c. Live tab favicon updates directly from native WebViews
  ipc.listen<{ tab_id?: string; icon_url?: string | null; nav_gen?: number }>(
    "webview-favicon-updated",
    (event) => {
      const { tab_id, icon_url, nav_gen } = event.payload || {};
      if (!tab_id) return;
      const paneMatch = tab_id.match(/_(left|right)$/);
      const pane = paneMatch ? (paneMatch[1] as "left" | "right") : undefined;
      const rootTabId = tab_id.replace(/_(left|right)$/, "");
      dock.setTabIcon?.(rootTabId, icon_url ?? null, pane, nav_gen);
    }
  );

  onFaviconCached(() => {
    dock.refreshIcons();
    bookmarksController?.updateActiveSite(isViewOpen ? activeTab : null, isViewOpen);
    welcomeBookmarks.render(bookmarksController.getBookmarks());
  });

  // 5b. Real-time HTML5 media playback state from active or background playing WebView
  ipc.listen<{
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
  }>("webview-media-state", (event) => {
    if (event.payload) {
      mediaController?.updateMediaState(event.payload);
    }
  });

  // 6. Real-time URL synchronization (In-page link clicks, redirects, history navigation)
  ipc.listen<{ tab_id: string; url: string }>("webview-url-changed", (event) => {
    const { tab_id, url } = event.payload;
    if (url && /^https?:\/\//i.test(url) && !isForbiddenMode) {
      const isSearchResultUrl = currentConfig.search_engines.some((eng) =>
        url.startsWith(eng.query_url)
      );
      if (!isSearchResultUrl) {
        recordSearchHistory(url, url);
      }
      void ipc.recordHistory(url, activeTab?.title);
      void ipc.listHistory(undefined, 100, 0).then((res) => {
        cachedRecentHistory = res.items || [];
      });
      if (isHistoryOpen) {
        void historyPage?.refresh();
      }
    }
    dock.updateTabUrl(tab_id, url);
    if (isViewOpen && activeTab && activeTab.id === tab_id) {
      activeTab.url = url;
      const omnibarInput = document.getElementById("global-omnibar-input") as HTMLInputElement | null;
      if (omnibarInput && document.activeElement !== omnibarInput) {
        setOmnibarText(url);
      }
      updateShieldForTab(activeTab);
      bookmarksController?.updateActiveSite(activeTab, isViewOpen);
      mediaController?.updateActiveTab(activeTab);
    }
  });

  ipc.listen<{ tab_id: string; pane: "left" | "right"; url: string }>("webview-split-url-changed", (event) => {
    const { tab_id, pane, url } = event.payload;
    if (url && /^https?:\/\//i.test(url) && !isForbiddenMode) {
      const paneTitle = pane === "left" ? activeTab?.leftTitle : activeTab?.rightTitle;
      void ipc.recordHistory(url, paneTitle);
      void ipc.listHistory(undefined, 100, 0).then((res) => {
        cachedRecentHistory = res.items || [];
      });
      if (isHistoryOpen) {
        void historyPage?.refresh();
      }
    }
    dock.updateTabUrl(tab_id, url, pane);
    if (isViewOpen && activeTab && activeTab.id === tab_id) {
      if (pane === "left") activeTab.leftUrl = url;
      if (pane === "right") activeTab.rightUrl = url;
      updateShieldForTab(activeTab);
      bookmarksController?.updateActiveSite(activeTab, isViewOpen);
      mediaController?.updateActiveTab(activeTab);
    }
  });

  // 7. Real-time Shields block events (Brave adblock-rust)
  ipc.onShieldBlocked((event) => {
    if (activeTab && (activeTab.id === event.tab_id || event.tab_id.startsWith(activeTab.id))) {
      titlebar.shieldController?.updateBreakdown(event.tab_breakdown);
    }
  });

  // 8. Real-time Split Ratio synchronization (when dragging native GTK Paned splitter)
  ipc.listen<SplitRatioChangedEvent>("split-ratio-changed", (event) => {
    const { tab_id, ratio } = event.payload;
    const clampedRatio = Math.max(0.30, Math.min(0.70, ratio));
    const tab = dock.getTab(tab_id);
    if (tab) {
      tab.splitRatio = clampedRatio;
    }
    if (activeTab && activeTab.isSplit && (activeTab.id === tab_id || !tab_id)) {
      activeTab.splitRatio = clampedRatio;
      webBar.setSplitRatio(clampedRatio);
    }
  });

  // 9. Real-time Download Events
  for (const ev of ["download-started", "download-progress", "download-completed", "download-failed", "download-cancelled"]) {
    ipc.listen<DownloadItem>(ev, (event) => {
      titlebar.downloadController?.upsertItem(event.payload);
    });
  }

  // 10. Real-time Webview Load Progress Bar (driven by Chromium LoadProgressTracker)
  ipc.listen<{ tab_id: string; progress: number; status: string }>(
    "webview-load-progress",
    (event) => {
      const { tab_id, progress, status } = event.payload;
      if (status === "started" || status === "loading") {
        loadingTabViews.add(tab_id);
      } else if (status === "finished" || status === "failed" || status === "aborted" || status === "idle") {
        loadingTabViews.delete(tab_id);
      }

      if (!isViewOpen || !activeTab) {
        syncTitlebarLoadingState();
        return;
      }

      let targetPane: "single" | "left" | "right" | null = null;
      if (!activeTab.isSplit) {
        if (tab_id === activeTab.id || tab_id === "single_view") targetPane = "single";
      } else if (tab_id === `${activeTab.id}_left` || tab_id === "split_left") {
        targetPane = "left";
      } else if (tab_id === `${activeTab.id}_right` || tab_id === "split_right") {
        targetPane = "right";
      }
      if (!targetPane) {
        syncTitlebarLoadingState();
        return;
      }

      if (status === "started") {
        webBar.startProgress(targetPane, progress);
      } else if (status === "finished" || status === "failed") {
        webBar.finishProgress(targetPane);
      } else if (status === "aborted") {
        webBar.cancelProgress(targetPane);
      } else if (status === "idle") {
        webBar.resetProgress(targetPane);
      } else {
        webBar.setProgress(progress, targetPane);
      }
      syncTitlebarLoadingState();
    }
  );

  // 11. Real-time Webview Zoom synchronization
  ipc.listen<{ tab_id: string; pane?: string; zoom: number }>(
    "webview-zoom-changed",
    (event) => {
      const { tab_id, pane, zoom } = event.payload;
      if (!isViewOpen || !activeTab) return;

      const isLeft = pane === "left" || tab_id === `${activeTab.id}_left` || tab_id === "split_left";
      const isRight = pane === "right" || tab_id === `${activeTab.id}_right` || tab_id === "split_right";

      if (isLeft) {
        activeTab.leftZoomLevel = zoom;
        webBar.setZoomLevel(zoom, "left");
      } else if (isRight) {
        activeTab.rightZoomLevel = zoom;
        webBar.setZoomLevel(zoom, "right");
      } else {
        activeTab.zoomLevel = zoom;
        webBar.setZoomLevel(zoom, "single");
      }
    }
  );

  // 12. Real-time Find in Page match count
  ipc.listen<{ tab_id: string; activeMatchOrdinal: number; matches: number; finalUpdate: boolean }>(
    "webview-find-result",
    (event) => {
      const { activeMatchOrdinal, matches } = event.payload;
      titlebar.setFindResult?.(activeMatchOrdinal, matches);
    }
  );

  // 12. New tab requests from webviews (target="_blank", middle-click, context menu)
  ipc.listen<{ url: string; background?: boolean }>(
    "webview-new-tab-requested",
    (event) => {
      const url = event.payload?.url;
      if (url && /^https?:\/\//i.test(url)) {
        void handleSearch(url, currentConfig.active_search_engine, true);
      }
    }
  );

  // Browser shortcuts forwarded from focused webviews after the page did not consume them
  ipc.listen<{ key: string }>("webview-shortcut", (event) => {
    if (event.payload?.key) triggerShortcut(event.payload.key);
  });

  // 13. Sync active split pane & omnibar URL when clicking inside left/right Chromium pane
  ipc.listen<{ tab_id: string; pane: "left" | "right" }>(
    "webview-split-pane-focused",
    (event) => {
      const { tab_id, pane } = event.payload || {};
      if (!isViewOpen || !activeTab || !activeTab.isSplit || activeTab.id !== tab_id) return;
      activeSplitPane = pane;
      webBar.setActiveSplitPane(pane);
      const url = pane === "left" ? activeTab.leftUrl : activeTab.rightUrl;
      if (url) setOmnibarText(url);
    }
  );

  // 15. Reattach a popped-out window back into YoonSpace as a live tab without reloading
  ipc.listen<{
    tabId: string;
    url: string;
    title?: string;
    isForbidden?: boolean;
    favicon?: string;
    zoom?: number;
  }>("popout-reattach-tab", (event) => {
    const p = event.payload;
    if (!p?.tabId) return;
    if (Boolean(p.isForbidden) !== isForbiddenMode) return;

    const url = p.url || "about:blank";
    const title = (p.title && p.title.trim()) || deriveTitleFromInput(url);
    const reattachedTab: MinimizedTab = {
      id: p.tabId,
      title,
      url,
      query: url,
      isSplit: false,
      zoomLevel: p.zoom ?? currentConfig.default_zoom ?? 1.0,
    };

    dock.addTab(reattachedTab);
    if (p.favicon) {
      dock.setTabIcon(reattachedTab.id, p.favicon);
    }
    void handleRestoreTab(reattachedTab);
    scheduleTelemetryRefresh();
  });

  startTelemetryLoop();
}

window.addEventListener("DOMContentLoaded", init);
