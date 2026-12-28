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

import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("popoutBridge", {
  sendAction: (action: string, payload?: unknown) => {
    ipcRenderer.send("yoonspace:popout-action", { action, payload });
  },
  onState: (
    cb: (state: {
      url: string;
      title: string;
      favicon: string;
      isLoading: boolean;
      canGoBack: boolean;
      canGoForward: boolean;
      isMaximized: boolean;
      isForbidden: boolean;
      canDock: boolean;
      canRespawn: boolean;
      dockHover: boolean;
      accent: string;
      accentRgb: string;
      accentSoft: string;
    }) => void
  ) => {
    ipcRenderer.on("yoonspace:popout-state", (_ev, data) => cb(data));
  },
  onInputSync: (
    cb: (data: {
      value?: string;
      selectFrom?: number;
      selectTo?: number;
      blur?: boolean;
      focus?: boolean;
      omnibarOpen?: boolean;
    }) => void
  ) => {
    ipcRenderer.on("yoonspace:popout-input-sync", (_ev, data) => cb(data));
  },
});
