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

contextBridge.exposeInMainWorld("downloadToastBridge", {
  openFile: (id: string) => {
    ipcRenderer.send("yoonspace:download-toast-action", { type: "open", id });
  },
  showInFolder: (id: string) => {
    ipcRenderer.send("yoonspace:download-toast-action", { type: "folder", id });
  },
  cancelDownload: (id: string) => {
    ipcRenderer.send("yoonspace:download-toast-action", { type: "cancel", id });
  },
  dismiss: (id?: string) => {
    ipcRenderer.send("yoonspace:download-toast-action", { type: "dismiss", id });
  },
  setHover: (id: string, hovering: boolean) => {
    ipcRenderer.send("yoonspace:download-toast-action", { type: "hover", id, hovering });
  },
});
