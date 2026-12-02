// YoonSpace - A lightweight browser for Engineers
// Copyright (C) 2026 Kana Wesley Yamada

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
