import {
  ipcMain,
  session as electronSession,
  type DownloadItem as ElectronDownloadItem,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
  type Session,
} from "electron";
import type { ElectronChromeExtensions } from "electron-chrome-extensions";
import childProcess = require("node:child_process");
import { PassThrough } from "node:stream";

interface PendingDecision {
  action: "suggest" | "cancel";
  filename?: string;
}

interface PendingDownload {
  id: number;
  item: ElectronDownloadItem;
  resolve: (decision: PendingDecision) => void;
  settled: boolean;
  timer: NodeJS.Timeout;
}

interface ExtensionInitiatedDownload {
  extensionId: string;
  url: string;
  filename?: string;
  saveAs?: boolean;
  headers?: Record<string, string>;
}

interface IpcTarget {
  on(channel: string, listener: (event: any, ...args: any[]) => void): unknown;
  handle(channel: string, listener: (event: any, ...args: any[]) => any): unknown;
}

let provider: (() => ElectronChromeExtensions | null) | null = null;
let initialized = false;
let nextDownloadId = 1;
const pendingDownloads = new Map<number, PendingDownload>();
const extensionItems = new Map<number, ElectronDownloadItem>();
const extensionInitiatedDownloads: ExtensionInitiatedDownload[] = [];
const attachedServiceWorkers = new WeakSet<object>();

let nativeMessagingPatched = false;

export function patchNativeMessagingFraming(): void {
  if (nativeMessagingPatched) return;
  nativeMessagingPatched = true;
  const originalSpawn = childProcess.spawn;
  if (typeof originalSpawn !== "function") return;

  (childProcess as any).spawn = function (
    command: string,
    argsOrOptions?: any,
    options?: any
  ): childProcess.ChildProcess {
    const child = (originalSpawn as any)(command, argsOrOptions, options);
    try {
      const argList = argsOrOptions;
      const isNativeHost =
        Array.isArray(argList) &&
        argList.length === 1 &&
        typeof argList[0] === "string" &&
        argList[0].startsWith("chrome-extension://");
      if (isNativeHost && child && child.stdout) {
        const source = child.stdout;
        const framed = new PassThrough();
        let pending: any = Buffer.alloc(0);
        source.on("data", (chunk: Buffer | string) => {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          pending = pending.length > 0 ? Buffer.concat([pending, buf]) : buf;
          while (pending.length >= 4) {
            const length = pending.readUInt32LE(0);
            if (length > 64 * 1024 * 1024) {
              pending = Buffer.alloc(0);
              break;
            }
            if (pending.length < 4 + length) break;
            const frame = pending.subarray(0, 4 + length);
            pending = pending.subarray(4 + length);
            framed.write(Buffer.from(frame));
          }
        });
        source.on("end", () => framed.end());
        source.on("error", (err: any) => framed.destroy(err));
        (child as any).stdout = framed;
      }
    } catch {
      // ignore
    }
    return child;
  };
}

export function setChromeExtensionsProvider(fn: () => ElectronChromeExtensions | null): void {
  provider = fn;
}

function getExtensionIdFromSender(event: IpcMainEvent | IpcMainInvokeEvent | any): string | null {
  const frameUrl = event?.senderFrame?.url || "";
  if (frameUrl.startsWith("chrome-extension://")) {
    return frameUrl.slice("chrome-extension://".length).split("/")[0] || null;
  }
  const scope = event?.serviceWorker?.scope || event?.sender?.scope || "";
  if (scope.startsWith("chrome-extension://")) {
    return scope.slice("chrome-extension://".length).split("/")[0] || null;
  }
  const senderUrl = event?.sender?.getURL?.() || "";
  if (senderUrl.startsWith("chrome-extension://")) {
    return senderUrl.slice("chrome-extension://".length).split("/")[0] || null;
  }
  return null;
}

function isAllowedExtensionSender(event: IpcMainEvent | IpcMainInvokeEvent | any): boolean {
  const extId = getExtensionIdFromSender(event);
  if (!extId) return false;
  try {
    return Boolean(electronSession.defaultSession.extensions.getExtension(extId));
  } catch {
    return false;
  }
}

function hasDeterminingFilenameListeners(): boolean {
  const instance = provider?.();
  if (!instance) return false;
  const router = (instance as unknown as {
    ctx?: {
      router?: {
        listeners?: Map<string, Array<{ extensionId?: string; type?: string }>>;
      };
    };
  })?.ctx?.router;
  const listeners = router?.listeners?.get("downloads.onDeterminingFilename");
  return Boolean(listeners && listeners.length > 0);
}

function settlePending(id: number, decision: PendingDecision): void {
  const pending = pendingDownloads.get(id);
  if (!pending) return;
  if (pending.settled) return;
  pending.settled = true;
  clearTimeout(pending.timer);
  pendingDownloads.delete(id);
  pending.resolve(decision);
}

export interface ExtensionDownloadDecision {
  action: "suggest" | "cancel";
  filename?: string;
}

export function beginExtensionDownloadInterception(
  ses: Session,
  item: ElectronDownloadItem,
  opts?: { byExtensionId?: string }
): Promise<ExtensionDownloadDecision> | null {
  if (ses !== electronSession.defaultSession) return null;
  if (opts?.byExtensionId) return null;
  if (!hasDeterminingFilenameListeners()) return null;
  const instance = provider?.();
  const router = (instance as unknown as {
    ctx?: {
      router?: {
        broadcastEvent?: (name: string, ...args: unknown[]) => void;
      };
    };
  })?.ctx?.router;
  if (!router?.broadcastEvent) return null;

  try {
    item.pause();
  } catch {
    // ignore
  }

  const id = nextDownloadId++;
  const url = item.getURL();
  const chain = item.getURLChain?.() || [];
  const finalUrl = chain.length > 0 ? chain[chain.length - 1] : url;
  const totalBytes = item.getTotalBytes();
  const downloadItem = {
    id,
    url,
    finalUrl,
    filename: item.getFilename(),
    mime: item.getMimeType(),
    totalBytes,
    fileSize: totalBytes,
    referrer: item.getInitiatorOrigin() || "",
    startTime: new Date(item.getStartTime() * 1000).toISOString(),
    state: "in_progress",
    paused: false,
    canResume: item.canResume(),
    exists: true,
    bytesReceived: item.getReceivedBytes(),
    danger: "safe",
    incognito: false,
  };

  let resolveFn!: (decision: ExtensionDownloadDecision) => void;
  const promise = new Promise<ExtensionDownloadDecision>((resolve) => {
    resolveFn = resolve;
  });

  const timer = setTimeout(() => {
    settlePending(id, { action: "suggest" });
  }, 4000);

  pendingDownloads.set(id, {
    id,
    item,
    resolve: resolveFn,
    settled: false,
    timer,
  });
  extensionItems.set(id, item);

  item.once("done", () => {
    extensionItems.delete(id);
  });

  try {
    router.broadcastEvent("downloads.onDeterminingFilename", downloadItem);
  } catch (err) {
    console.warn("[extensions] Failed to notify downloads.onDeterminingFilename:", err);
    settlePending(id, { action: "suggest" });
  }

  return promise;
}

export function enqueueDirectDownload(url: string, filename?: string): void {
  extensionInitiatedDownloads.push({
    extensionId: "",
    url,
    filename: filename ? pathBasename(filename) : undefined,
    saveAs: false,
  });
}

function pathBasename(input: string): string {
  const parts = input.split(/[\\/]+/).filter(Boolean);
  return parts.length > 0 ? parts[parts.length - 1] : input;
}

export function consumeExtensionInitiatedDownload(
  url: string
): ExtensionInitiatedDownload | undefined {
  const idx = extensionInitiatedDownloads.findIndex((entry) => entry.url === url);
  if (idx === -1) return undefined;
  const [entry] = extensionInitiatedDownloads.splice(idx, 1);
  return entry;
}

function normalizeHeaders(headers: unknown): Record<string, string> | undefined {
  if (!headers) return undefined;
  if (Array.isArray(headers)) {
    const result: Record<string, string> = {};
    for (const header of headers) {
      if (header && typeof header === "object") {
        const name = (header as { name?: unknown }).name;
        const value = (header as { value?: unknown }).value;
        if (typeof name === "string" && typeof value === "string") {
          result[name] = value;
        }
      }
    }
    return Object.keys(result).length > 0 ? result : undefined;
  }
  if (typeof headers === "object") {
    const result: Record<string, string> = {};
    for (const [key, value] of Object.entries(headers as Record<string, unknown>)) {
      if (typeof value === "string") result[key] = value;
    }
    return Object.keys(result).length > 0 ? result : undefined;
  }
  return undefined;
}

function registerIpcTarget(target: IpcTarget): void {
  target.on("yoonspace-ext-download-suggest", (event, downloadId, filename) => {
    if (!isAllowedExtensionSender(event)) return;
    const id = Number(downloadId);
    if (!Number.isFinite(id)) return;
    settlePending(id, {
      action: "suggest",
      filename: typeof filename === "string" && filename ? filename : undefined,
    });
  });

  target.handle("yoonspace-ext-download-cancel", (event, downloadId) => {
    if (!isAllowedExtensionSender(event)) return false;
    const id = Number(downloadId);
    if (!Number.isFinite(id)) return false;
    const pending = pendingDownloads.get(id);
    if (pending) {
      settlePending(id, { action: "cancel" });
      try {
        pending.item.cancel();
      } catch {
        // ignore
      }
      return true;
    }
    const active = extensionItems.get(id);
    if (active) {
      try {
        active.cancel();
        return true;
      } catch {
        return false;
      }
    }
    return false;
  });

  target.handle("yoonspace-ext-download-erase", (event, query) => {
    if (!isAllowedExtensionSender(event)) return [];
    const id = Number((query as { id?: unknown } | null)?.id);
    if (Number.isFinite(id)) {
      extensionItems.delete(id);
    }
    return Number.isFinite(id) ? [id] : [];
  });

  target.handle("yoonspace-ext-download-start", (event, extensionId, options) => {
    if (!isAllowedExtensionSender(event)) return undefined;
    const opts = (options || {}) as {
      url?: unknown;
      filename?: unknown;
      saveAs?: unknown;
      headers?: unknown;
      method?: unknown;
      body?: unknown;
    };
    if (typeof opts.url !== "string" || !opts.url) return undefined;
    const extId =
      typeof extensionId === "string" && extensionId
        ? extensionId
        : getExtensionIdFromSender(event) || "";
    const startId = nextDownloadId++;
    const entry: ExtensionInitiatedDownload = {
      extensionId: extId,
      url: opts.url,
      filename: typeof opts.filename === "string" ? opts.filename : undefined,
      saveAs: opts.saveAs === true,
      headers: normalizeHeaders(opts.headers),
    };
    extensionInitiatedDownloads.push(entry);
    try {
      const headers = normalizeHeaders(opts.headers);
      electronSession.defaultSession.downloadURL(opts.url, headers ? { headers } : undefined);
    } catch (err) {
      extensionInitiatedDownloads.pop();
      console.warn("[extensions] downloads.download failed:", err);
      return undefined;
    }
    return startId;
  });

  target.handle("yoonspace-ext-download-search", (event) => {
    if (!isAllowedExtensionSender(event)) return [];
    return [];
  });
}

export function initExtensionDownloads(): void {
  if (initialized) return;
  initialized = true;

  registerIpcTarget(ipcMain as unknown as IpcTarget);

  try {
    const serviceWorkers = electronSession.defaultSession.serviceWorkers;
    const attach = (versionId: number): void => {
      const serviceWorker = serviceWorkers.getWorkerFromVersionID(versionId);
      if (!serviceWorker) return;
      if (!serviceWorker.scope.startsWith("chrome-extension://")) return;
      if (attachedServiceWorkers.has(serviceWorker)) return;
      attachedServiceWorkers.add(serviceWorker);
      try {
        registerIpcTarget(serviceWorker.ipc as unknown as IpcTarget);
      } catch (err) {
        console.warn("[extensions] Failed to attach service worker download IPC:", err);
      }
    };
    serviceWorkers.on("running-status-changed", ({ runningStatus, versionId }) => {
      if (runningStatus === "starting") attach(versionId);
    });
  } catch {
    // ignore
  }
}
