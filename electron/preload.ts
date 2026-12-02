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

type EventEnvelope = { event: string; payload: unknown };
type Listener = (event: EventEnvelope) => void;

const listeners = new Map<string, Set<Listener>>();

ipcRenderer.on("yoonspace:event", (_ipcEvent, envelope: EventEnvelope) => {
  if (!envelope || !envelope.event) return;
  const set = listeners.get(envelope.event);
  if (!set) return;
  for (const fn of Array.from(set)) {
    try {
      fn(envelope);
    } catch (err) {
      console.error(`Listener error for ${envelope.event}:`, err);
    }
  }
});

contextBridge.exposeInMainWorld("yoonspaceIPC", {
  invoke: <T = unknown>(command: string, args?: Record<string, unknown>): Promise<T> => {
    return ipcRenderer.invoke(`yoonspace:cmd:${command}`, args ?? {});
  },
  listen: <T = unknown>(
    event: string,
    handler: (event: { event: string; payload: T }) => void
  ): Promise<() => void> => {
    let set = listeners.get(event);
    if (!set) {
      set = new Set();
      listeners.set(event, set);
    }
    const wrapped = handler as Listener;
    set.add(wrapped);
    return Promise.resolve(() => {
      set?.delete(wrapped);
      if (set && set.size === 0) {
        listeners.delete(event);
      }
    });
  },
});
