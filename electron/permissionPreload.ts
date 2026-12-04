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

contextBridge.exposeInMainWorld("permissionBridge", {
  respondPrompt: (action: "allow" | "block" | "dismiss") => {
    ipcRenderer.send("yoonspace:permission-prompt-action", { action });
  },
  setSitePermission: (origin: string, permission: string, decision: "allow" | "block" | "ask") => {
    ipcRenderer.send("yoonspace:site-info-action", {
      type: "set",
      origin,
      permission,
      decision,
    });
  },
  resetSitePermissions: (origin: string) => {
    ipcRenderer.send("yoonspace:site-info-action", {
      type: "reset",
      origin,
    });
  },
  closeSiteInfo: () => {
    ipcRenderer.send("yoonspace:site-info-action", { type: "close" });
  },
  reloadActiveTab: () => {
    ipcRenderer.send("yoonspace:site-info-action", { type: "reload" });
  },
});
