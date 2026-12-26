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

import { BaseWindow, WebContentsView, type WebContents } from "electron";
import { getMainWindow } from "./state";

export interface OverlayBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OverlayViewOptions {
  html?: string;
  url?: string;
  partition?: string;
  sandbox?: boolean;
  preload?: string;
  backgroundColor?: string;
  getWindow?: () => BaseWindow | null;
  onCreated?: (view: WebContentsView) => void;
}

/**
 * Reusable floating WebContentsView overlay that stays above tab WebContentsViews
 * inside BaseWindow.contentView without stealing focus from the main UI.
 */
// Visible overlays in bottom-to-top z-order.
const visibleOverlays: OverlayView[] = [];

export class OverlayView {
  private view: WebContentsView | null = null;
  private ready = false;
  private visible = false;
  private pending: { bounds: OverlayBounds; script?: string; focus?: boolean } | null = null;

  constructor(private readonly options: OverlayViewOptions) {}

  /** @internal */
  getView(): WebContentsView | null {
    if (this.view && !this.view.webContents.isDestroyed()) return this.view;
    return null;
  }

  /** @internal */
  isForWindow(win: BaseWindow): boolean {
    return this.resolveWindow() === win;
  }

  private markVisible(): void {
    const idx = visibleOverlays.indexOf(this);
    if (idx >= 0) visibleOverlays.splice(idx, 1);
    visibleOverlays.push(this);
  }

  private clearVisible(): void {
    const idx = visibleOverlays.indexOf(this);
    if (idx >= 0) visibleOverlays.splice(idx, 1);
  }

  private resolveWindow(): BaseWindow | null {
    return this.options.getWindow ? this.options.getWindow() : getMainWindow();
  }

  getWebContentsId(): number | null {
    if (this.view && !this.view.webContents.isDestroyed()) {
      return this.view.webContents.id;
    }
    return null;
  }

  getWebContents(): WebContents | null {
    if (this.view && !this.view.webContents.isDestroyed()) {
      return this.view.webContents;
    }
    return null;
  }

  private ensureView(): WebContentsView {
    if (this.view && !this.view.webContents.isDestroyed()) {
      return this.view;
    }
    this.ready = false;
    this.view = new WebContentsView({
      webPreferences: {
        ...(this.options.preload ? { preload: this.options.preload } : {}),
        contextIsolation: true,
        sandbox: this.options.sandbox ?? true,
        nodeIntegration: false,
        ...(this.options.partition ? { partition: this.options.partition } : {}),
      },
    });
    this.view.setBackgroundColor(this.options.backgroundColor ?? "#00000000");
    this.view.setVisible(false);
    try {
      this.options.onCreated?.(this.view);
    } catch (err) {
      console.warn("OverlayView onCreated failed:", err);
    }
    const markReady = () => {
      if (this.ready) return;
      this.ready = true;
      if (this.pending) {
        const next = this.pending;
        this.pending = null;
        this.show(next.bounds, next.script, next.focus);
      }
    };
    this.view.webContents.once("did-finish-load", markReady);
    this.view.webContents.once("did-fail-load", markReady);
    if (this.options.url) {
      void this.view.webContents.loadURL(this.options.url);
    } else {
      void this.view.webContents.loadURL(
        `data:text/html;charset=utf-8,${encodeURIComponent(this.options.html ?? "")}`
      );
    }
    return this.view;
  }

  private bringToFront(view: WebContentsView): void {
    const win = this.resolveWindow();
    if (!win || win.isDestroyed()) return;
    const children = win.contentView.children;
    if (children[children.length - 1] !== view) {
      try {
        if (children.includes(view)) {
          win.contentView.removeChildView(view);
        }
        win.contentView.addChildView(view);
      } catch {}
    }
  }

  show(bounds: OverlayBounds, script?: string, focus = false): void {
    const win = this.resolveWindow();
    if (!win || win.isDestroyed()) return;

    const view = this.ensureView();
    if (!this.ready) {
      this.pending = { bounds, script, focus };
      return;
    }

    this.markVisible();
    this.bringToFront(view);
    view.setBounds({
      x: Math.max(0, Math.round(bounds.x)),
      y: Math.max(0, Math.round(bounds.y)),
      width: Math.max(1, Math.round(bounds.width)),
      height: Math.max(1, Math.round(bounds.height)),
    });
    if (script) {
      void view.webContents.executeJavaScript(script).catch(() => {});
    }
    view.setVisible(true);
    this.visible = true;
    if (focus) {
      view.webContents.focus();
    }
  }

  isVisible(): boolean {
    return this.visible && Boolean(this.view && !this.view.webContents.isDestroyed());
  }

  executeScript(script: string): void {
    if (this.ready && this.view && !this.view.webContents.isDestroyed()) {
      void this.view.webContents.executeJavaScript(script).catch(() => {});
    }
  }

  focus(): void {
    if (this.view && !this.view.webContents.isDestroyed()) {
      this.view.webContents.focus();
    }
  }

  hide(): void {
    this.pending = null;
    this.visible = false;
    this.clearVisible();
    if (this.view && !this.view.webContents.isDestroyed()) {
      this.view.setVisible(false);
    }
  }

  destroy(): void {
    this.pending = null;
    this.ready = false;
    this.visible = false;
    this.clearVisible();
    if (!this.view) return;
    const win = this.resolveWindow();
    if (win && !win.isDestroyed()) {
      try {
        if (win.contentView.children.includes(this.view)) {
          win.contentView.removeChildView(this.view);
        }
      } catch {}
    }
    if (!this.view.webContents.isDestroyed()) {
      try {
        this.view.webContents.close();
      } catch {}
    }
    this.view = null;
  }
}

/**
 * Re-raise visible overlays above any newly added WebContentsViews (such as
 * when a new tab is opened while a download notification is showing).
 */
export function syncOverlaysToFront(target?: BaseWindow | null): void {
  const win = target ?? getMainWindow();
  if (!win || win.isDestroyed()) return;

  const overlays = visibleOverlays.filter((o) => o.isVisible() && o.isForWindow(win));
  const views = overlays
    .map((o) => o.getView())
    .filter((v): v is WebContentsView => Boolean(v));
  if (views.length === 0) return;

  const children = win.contentView.children;
  const start = children.length - views.length;
  let aligned = start >= 0;
  if (aligned) {
    for (let i = 0; i < views.length; i++) {
      if (children[start + i] !== views[i]) {
        aligned = false;
        break;
      }
    }
  }
  if (aligned) return;

  for (const overlay of overlays) {
    const view = overlay.getView();
    if (!view) continue;
    try {
      if (win.contentView.children.includes(view)) {
        win.contentView.removeChildView(view);
      }
      win.contentView.addChildView(view);
    } catch {}
  }
}
