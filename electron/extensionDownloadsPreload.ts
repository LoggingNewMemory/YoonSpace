import { contextBridge, ipcRenderer } from "electron";

const isExtensionContext =
  process.type === "service-worker" ||
  (typeof location !== "undefined" && location.href.startsWith("chrome-extension://"));

if (isExtensionContext) {
  const bridge = {
    suggest: (downloadId: number | string, filename?: string) => {
      ipcRenderer.send("yoonspace-ext-download-suggest", downloadId, filename || undefined);
    },
    cancel: (downloadId: number | string) =>
      ipcRenderer.invoke("yoonspace-ext-download-cancel", downloadId),
    erase: (query: unknown) => ipcRenderer.invoke("yoonspace-ext-download-erase", query),
    download: (options: unknown, extensionId?: string) =>
      ipcRenderer.invoke("yoonspace-ext-download-start", extensionId, options),
    search: (query: unknown) =>
      ipcRenderer.invoke("yoonspace-ext-download-search", query),
  };

  try {
    contextBridge.exposeInMainWorld("__yoonspaceDownloadsBridge", bridge);
  } catch {
    // ignore
  }

  const patchMainWorld = () => {
    const g = globalThis as unknown as Record<string, any>;
    const chromeObj = g.chrome;
    const api = g.__yoonspaceDownloadsBridge;
    if (!chromeObj || !api) return;
    const downloads = chromeObj.downloads;
    if (!downloads || downloads.__yoonspacePatched) return;

    try {
      const det = downloads.onDeterminingFilename;
      if (det && typeof det.addListener === "function") {
        const originalAdd = det.addListener.bind(det);
        const wrapped = {
          addListener(callback: (item: any, suggest: (suggestion?: any) => void) => unknown) {
            originalAdd((item: any) => {
              let settled = false;
              const suggest = (suggestion?: { filename?: string } | string) => {
                if (settled) return;
                settled = true;
                let filename: string | undefined;
                if (typeof suggestion === "string") filename = suggestion;
                else if (suggestion && typeof suggestion === "object") filename = suggestion.filename;
                try {
                  api.suggest(item && item.id, filename);
                } catch {
                  // ignore
                }
              };
              let result: unknown;
              try {
                result = callback(item, suggest);
              } catch (err) {
                console.error(err);
                suggest();
                return;
              }
              if (result !== true && !settled) {
                settled = true;
                try {
                  api.suggest(item && item.id);
                } catch {
                  // ignore
                }
              }
            });
          },
          removeListener() {
            // chrome.downloads listeners live for the lifetime of the worker
          },
          hasListener() {
            return false;
          },
        };
        try {
          downloads.onDeterminingFilename = wrapped;
        } catch {
          try {
            Object.defineProperty(downloads, "onDeterminingFilename", {
              value: wrapped,
              configurable: true,
              writable: true,
              enumerable: true,
            });
          } catch {
            // ignore
          }
        }
      }

      const runtime = chromeObj.runtime;
      if (runtime && !runtime.__yoonspaceNativePatched) {
        const sanitize = (message: unknown) => {
          try {
            const json = JSON.stringify(message);
            return json === undefined ? message : JSON.parse(json);
          } catch {
            return message;
          }
        };
        try {
          if (typeof runtime.connectNative === "function") {
            const originalConnect = runtime.connectNative.bind(runtime);
            runtime.connectNative = (application: string) => {
              const port = originalConnect(application);
              try {
                if (port && typeof port.postMessage === "function") {
                  const originalPost = port.postMessage.bind(port);
                  port.postMessage = (message: unknown) => originalPost(sanitize(message));
                }
              } catch {
                // ignore
              }
              return port;
            };
          }
        } catch {
          // ignore
        }
        try {
          if (typeof runtime.sendNativeMessage === "function") {
            const originalSend = runtime.sendNativeMessage.bind(runtime);
            runtime.sendNativeMessage = (
              application: string,
              message: unknown,
              ...rest: unknown[]
            ) => originalSend(application, sanitize(message), ...rest);
          }
        } catch {
          // ignore
        }
        try {
          Object.defineProperty(runtime, "__yoonspaceNativePatched", {
            value: true,
            configurable: true,
          });
        } catch {
          // ignore
        }
      }

      const toCallbackPromise = (promise: Promise<unknown>, callback?: (value: any) => void) => {
        if (typeof callback === "function") {
          promise.then(
            (value) => callback(value),
            () => callback(undefined)
          );
        }
        return promise;
      };

      downloads.cancel = (id: number | string, callback?: (ok: boolean) => void) =>
        toCallbackPromise(api.cancel(id), callback);
      downloads.erase = (query: unknown, callback?: (ids: number[]) => void) =>
        toCallbackPromise(api.erase(query), callback);
      downloads.download = (options: unknown, callback?: (id?: number) => void) =>
        toCallbackPromise(
          api.download(options, chromeObj.runtime && chromeObj.runtime.id),
          callback
        );
      downloads.search = (query: unknown, callback?: (items: unknown[]) => void) =>
        toCallbackPromise(api.search(query), callback);

      try {
        Object.defineProperty(downloads, "__yoonspacePatched", {
          value: true,
          configurable: true,
        });
      } catch {
        // ignore
      }
    } catch {
      // ignore
    }
  };

  try {
    const cb = contextBridge as unknown as {
      executeInMainWorld?: (options: { func: () => void }) => void;
    };
    if (typeof cb.executeInMainWorld === "function") {
      cb.executeInMainWorld({ func: patchMainWorld });
    }
  } catch {
    // ignore
  }
}
