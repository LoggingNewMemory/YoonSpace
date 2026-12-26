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

import { ipcRenderer, webFrame } from "electron";

// Browser shortcuts are evaluated only after the page has had a chance to
// handle the key. If a site calls preventDefault() (or stops the event) for
// its own shortcut, YoonSpace stays out of the way.
function isBrowserShortcutCandidate(e: KeyboardEvent): boolean {
  if (e.metaKey) return false;
  const key = e.key.toLowerCase();
  if (!e.ctrlKey && !e.altKey && !e.shiftKey) {
    return e.key === "F11" || e.key === "F12" || e.key === "F5";
  }
  if (e.ctrlKey && e.shiftKey && !e.altKey && key === "i") return true;
  if (e.ctrlKey && !e.altKey && key === "r") return true;
  if (e.altKey && !e.ctrlKey && !e.shiftKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
    return true;
  }
  if (e.ctrlKey && (key === "+" || key === "=" || key === "-" || key === "_" || key === "0")) {
    return true;
  }
  if (
    e.ctrlKey &&
    (key === "l" ||
      key === "t" ||
      key === "w" ||
      key === "d" ||
      key === "h" ||
      key === "b" ||
      key === "f" ||
      key === ",")
  ) {
    return true;
  }
  return false;
}

window.addEventListener(
  "keydown",
  (e) => {
    if (!isBrowserShortcutCandidate(e)) return;
    const key = e.key;
    const ctrl = e.ctrlKey;
    const alt = e.altKey;
    const shift = e.shiftKey;
    // Let the page's own listeners run first, then act only if it did not
    // consume the shortcut.
    setTimeout(() => {
      if (e.defaultPrevented || e.cancelBubble) return;
      ipcRenderer.send("yoonspace:webview-shortcut", { key, ctrl, alt, shift });
    }, 0);
  },
  true
);

window.addEventListener(
  "wheel",
  (e) => {
    if (e.ctrlKey) {
      e.preventDefault();
      if (e.deltaY !== 0) {
        ipcRenderer.send("yoonspace:zoom:wheel", e.deltaY);
      }
    }
  },
  { passive: false, capture: true }
);

const pageUrl = location.href;
const isHttpPage = pageUrl.startsWith("http://") || pageUrl.startsWith("https://");
const isGoogleAuthHost =
  isHttpPage &&
  /^(accounts|myaccount|consent|gds)\.(google|youtube)\./i.test(location.hostname);
const isAuthFlowPage =
  isGoogleAuthHost ||
  (isHttpPage &&
    (/^(login|auth|oauth|sso|accounts|signin)\./i.test(location.hostname) ||
      /\/(oauth2?|signin|login\/oauth|auth\/login)/i.test(location.pathname)));

// Fingerprinting Protection (Farbling) — disabled on auth/OAuth pages so
// anti-bot checks (e.g. Google BotGuard) do not flag tampered native prototypes.
if (!isAuthFlowPage) {
  try {
    void webFrame.executeJavaScript(`(() => {
      if (window.__yoonFarbled) return;
      window.__yoonFarbled = true;
      const seed = Math.floor(Math.random() * 2147483647) || 1337;
      const origGetImageData = CanvasRenderingContext2D.prototype.getImageData;
      CanvasRenderingContext2D.prototype.getImageData = function(sx, sy, sw, sh) {
        const data = origGetImageData.apply(this, arguments);
        if (data && data.data && data.data.length > 4) {
          data.data[0] = (data.data[0] ^ (seed & 1)) & 255;
        }
        return data;
      };
      const origGetChannelData = AudioBuffer.prototype.getChannelData;
      AudioBuffer.prototype.getChannelData = function() {
        const ch = origGetChannelData.apply(this, arguments);
        if (ch && ch.length > 0) {
          ch[0] = ch[0] + ((seed % 7) - 3) * 1e-7;
        }
        return ch;
      };
      try {
        Object.defineProperty(navigator, "hardwareConcurrency", {
          get: () => (seed % 2 === 0 ? 4 : 8),
          configurable: true,
        });
      } catch {}
    })();`);
  } catch {}
}

interface ShieldCosmeticsSync {
  enabled: boolean;
  aggressiveSandbox: boolean;
  hideSelectors: string[];
  forceHideSelectors: string[];
  proceduralActions: string[];
  exceptions: string[];
  injectedScript: string;
  generichide: boolean;
}

function getShieldCosmeticsSync(pageUrl: string): ShieldCosmeticsSync {
  try {
    return ipcRenderer.sendSync("yoonspace:shield:cosmetics", pageUrl) as ShieldCosmeticsSync;
  } catch {
    return {
      enabled: true,
      aggressiveSandbox: false,
      hideSelectors: [],
      forceHideSelectors: [],
      proceduralActions: [],
      exceptions: [],
      injectedScript: "",
      generichide: false,
    };
  }
}

window.addEventListener("message", (event) => {
  if (event.source !== window || !event.data) return;

  // Event-driven media state from the page observer (playback, progress, metadata).
  if (event.data.__yoonspaceMediaState) {
    ipcRenderer.send("yoonspace:media:state", event.data.state);
    return;
  }

  if (!event.data.__yoonspaceShieldBlock) return;
  const { url, category } = event.data.__yoonspaceShieldBlock as {
    url?: string;
    category?: string;
  };
  if (url) {
    ipcRenderer.send("yoonspace:shield:report-block", { url, category: category || "ads" });
  }
});

if (isHttpPage) {
  // Electron's synchronous permission check handler can only return allow/deny,
  // so sites polling navigator.permissions.query would see "denied" before the
  // user has even been asked. Present "prompt" for undecided ("ask") permissions
  // while still honoring explicit block/allow decisions stored by YoonSpace.
  try {
    const sitePermissionDecisions =
      (ipcRenderer.sendSync("yoonspace:permission:site-decisions", pageUrl) as
        | Record<string, string>
        | undefined) || {};
    const permissionShimScript = `(() => {
      const guard = Symbol.for("__ys_permissions_compat__");
      if (window[guard]) return;
      const state = { decisions: ${JSON.stringify(sitePermissionDecisions)} };
      try {
        Object.defineProperty(window, guard, { value: state, enumerable: false, configurable: false });
      } catch (_) {
        return;
      }
      const permissions = navigator.permissions;
      if (!permissions || typeof permissions.query !== "function") return;
      const origQuery = permissions.query.bind(permissions);
      const permissionMap = {
        camera: ["camera"],
        microphone: ["microphone"],
        geolocation: ["geolocation"],
        notifications: ["notifications"],
        "clipboard-read": ["clipboard"],
        "display-capture": ["display_capture"],
        midi: ["midi"],
        "speaker-selection": ["speaker_selection"],
        "persistent-storage": ["persistent_storage"]
      };
      const proxyCache = new WeakMap();
      const shouldReportPrompt = (types) =>
        types.length > 0 && types.every((type) => state.decisions[type] !== "block");
      const wrapStatus = (status, types) => {
        if (!status || !shouldReportPrompt(types)) return status;
        let proxy = proxyCache.get(status);
        if (proxy) return proxy;
        proxy = new Proxy(status, {
          get(target, prop) {
            if (prop === "state") {
              const actual = Reflect.get(target, prop, target);
              return actual === "denied" ? "prompt" : actual;
            }
            const value = Reflect.get(target, prop, target);
            return typeof value === "function" ? value.bind(target) : value;
          }
        });
        proxyCache.set(status, proxy);
        return proxy;
      };
      const wrappedQuery = function (descriptor) {
        const promise = origQuery(descriptor);
        const name = descriptor && descriptor.name;
        const types = permissionMap[name];
        if (!types) return promise;
        return promise.then((status) => wrapStatus(status, types));
      };
      try {
        permissions.query = wrappedQuery;
      } catch (_) {
        try {
          Object.defineProperty(permissions, "query", {
            value: wrappedQuery,
            configurable: true,
            writable: true
          });
        } catch (_) {}
      }
    })();`;
    void webFrame.executeJavaScript(permissionShimScript).catch(() => {});
  } catch {}

  // Ensure navigator.userAgentData never leaks "Electron" or "yoonspace" to auth providers (e.g. Google Sign-In).
  // Patch Navigator.prototype (never own properties on navigator) and avoid polluting window with custom globals.
  if (isGoogleAuthHost || window === window.top) {
    const uaCompatScript = `(() => {
    const guard = Symbol.for("__ys_ua_compat__");
    if (window[guard]) return;
    try {
      Object.defineProperty(window, guard, { value: true, enumerable: false, configurable: false });
    } catch (_) {}
    try {
      const navProto = Object.getPrototypeOf(navigator);
      if (/^(accounts|myaccount|consent|gds)\\.(google|youtube)\\./i.test(location.hostname)) {
        // Present as a regular Chrome: provide the window.chrome surface that real Chrome exposes.
        try {
          if (!window.chrome) Object.defineProperty(window, "chrome", { value: {}, configurable: true, writable: true });
          const c = window.chrome;
          if (!c.runtime) c.runtime = {};
          if (!c.loadTimes) c.loadTimes = function () { const t = Date.now() / 1000; return { requestTime: t, startLoadTime: t, commitLoadTime: t, finishDocumentLoadTime: t, finishLoadTime: t, firstPaintTime: t, firstPaintAfterLoadTime: 0, navigationType: "Other", wasFetchedViaSpdy: true, wasNpnNegotiated: true, npnNegotiatedProtocol: "h2", wasAlternateProtocolAvailable: false, connectionInfo: "h2" }; };
          if (!c.csi) c.csi = function () { return { startE: Date.now(), onloadT: Date.now(), pageT: performance.now(), tran: 15 }; };
          if (!c.app) c.app = { isInstalled: false, InstallState: { DISABLED: "disabled", INSTALLED: "installed", NOT_INSTALLED: "not_installed" }, RunningState: { CANNOT_RUN: "cannot_run", READY_TO_RUN: "ready_to_run", RUNNING: "running" } };
        } catch (_) {}
      }
      // Patch NavigatorUAData.prototype rather than replacing navigator.userAgentData
      // with a plain object: shield scriptlets (e.g. Brave's brave-fix) call
      // NavigatorUAData.prototype.getHighEntropyValues with navigator.userAgentData
      // as receiver, which throws "Illegal invocation" for a plain object.
      const uaProto =
        typeof NavigatorUAData !== "undefined" ? NavigatorUAData.prototype : null;
      const cleanBrandList = (items) =>
        Array.isArray(items)
          ? items.map((b) =>
              b && typeof b.brand === "string" && /electron|yoonspace/i.test(b.brand)
                ? { brand: "Google Chrome", version: b.version }
                : b
            )
          : items;
      if (uaProto) {
        const brandsDesc = Object.getOwnPropertyDescriptor(uaProto, "brands");
        if (brandsDesc) {
          try {
            if (typeof brandsDesc.get === "function") {
              const nativeBrandsGetter = brandsDesc.get;
              Object.defineProperty(uaProto, "brands", {
                get() {
                  return cleanBrandList(nativeBrandsGetter.call(this));
                },
                enumerable: brandsDesc.enumerable,
                configurable: true,
              });
            } else if (Array.isArray(brandsDesc.value)) {
              Object.defineProperty(uaProto, "brands", {
                ...brandsDesc,
                value: cleanBrandList(brandsDesc.value),
              });
            }
          } catch (_) {}
        }
        const nativeGetHighEntropyValues = uaProto.getHighEntropyValues;
        if (typeof nativeGetHighEntropyValues === "function") {
          try {
            Object.defineProperty(uaProto, "getHighEntropyValues", {
              value: async function getHighEntropyValues(hints) {
                const vals = await nativeGetHighEntropyValues.call(this, hints);
                if (vals && Array.isArray(vals.brands)) {
                  vals.brands = cleanBrandList(vals.brands);
                }
                if (vals && Array.isArray(vals.fullVersionList)) {
                  vals.fullVersionList = cleanBrandList(vals.fullVersionList);
                }
                return vals;
              },
              enumerable: true,
              configurable: true,
              writable: true,
            });
          } catch (_) {}
        }
        const nativeToJSON = uaProto.toJSON;
        if (typeof nativeToJSON === "function") {
          try {
            Object.defineProperty(uaProto, "toJSON", {
              value: function toJSON() {
                const vals = nativeToJSON.call(this);
                if (vals && Array.isArray(vals.brands)) {
                  vals.brands = cleanBrandList(vals.brands);
                }
                return vals;
              },
              enumerable: true,
              configurable: true,
              writable: true,
            });
          } catch (_) {}
        }
      }
    } catch (_) {}
  })();`;
    void webFrame.executeJavaScript(uaCompatScript).catch(() => {});
  }

  const shield = isGoogleAuthHost
    ? {
        enabled: false,
        aggressiveSandbox: false,
        hideSelectors: [],
        forceHideSelectors: [],
        proceduralActions: [],
        exceptions: [],
        injectedScript: "",
        generichide: false,
      }
    : getShieldCosmeticsSync(pageUrl);

  if (shield.enabled) {
    // 1. Inject Brave adblock-rust scriptlets with Brave's scriptletGlobals wrapper
    if (shield.injectedScript && shield.injectedScript.trim().length > 0) {
      const wrappedScriptlets = `(function() {
        const scriptletGlobals = (() => {
          const forwardedMapMethods = ["has", "get", "set"];
          const handler = {
            get(target, prop) {
              if (forwardedMapMethods.includes(prop)) {
                return Map.prototype[prop].bind(target);
              }
              return target.get(prop);
            },
            set(target, prop, value) {
              if (!forwardedMapMethods.includes(prop)) {
                target.set(prop, value);
              }
            }
          };
          return new Proxy(new Map(), handler);
        })();
        let deAmpEnabled = false;
        ${shield.injectedScript}
      })();`;
      void webFrame.executeJavaScript(wrappedScriptlets).catch(() => {});
    }

    // 2. Inject Brave adblock-rust cosmetic hiding CSS + :style() actions (per-rule, matching Brave Shields)
    const allHideSelectors = [...(shield.hideSelectors || []), ...(shield.forceHideSelectors || [])];
    const validSelectors =
      typeof CSS !== "undefined" && typeof CSS.supports === "function"
        ? allHideSelectors.filter((sel) => {
            try {
              return CSS.supports(`selector(${sel})`);
            } catch {
              return false;
            }
          })
        : allHideSelectors;

    interface ProceduralFilter {
      selector: Array<{ type: string; arg: string }>;
      action?: { type: string; arg: string } | null;
    }
    const styleRules: string[] = validSelectors.map((sel) => `${sel} { display: none !important; }`);
    const remainingProcedural: ProceduralFilter[] = [];

    for (const raw of shield.proceduralActions || []) {
      try {
        const parsed = JSON.parse(raw) as ProceduralFilter;
        if (
          parsed.selector?.length === 1 &&
          parsed.selector[0].type === "css-selector" &&
          parsed.action?.type === "style"
        ) {
          styleRules.push(`${parsed.selector[0].arg} { ${parsed.action.arg} }`);
        } else if (parsed.selector?.length > 0) {
          remainingProcedural.push(parsed);
        }
      } catch {
        // ignore malformed procedural action JSON
      }
    }

    if (styleRules.length > 0 || !shield.generichide) {
      const injectCosmetics = `((initialCss) => {
        if (!window.__YOONSPACE_COSMETIC_SHEET__) {
          const s = document.createElement("style");
          s.id = "yoonspace-adblock-cosmetics";
          s.textContent = initialCss;
          const attach = () => {
            const root = document.head || document.documentElement;
            if (root && !s.parentNode) root.appendChild(s);
          };
          attach();
          if (!s.parentNode) document.addEventListener("DOMContentLoaded", attach, { once: true });
          window.__YOONSPACE_COSMETIC_SHEET__ = s;
        }
      })(${JSON.stringify(styleRules.join("\n"))});`;
      void webFrame.executeJavaScript(injectCosmetics).catch(() => {});
    }

    // 2b. Evaluate procedural cosmetic filters (e.g. :has-text, :upward, :remove, :remove-attr)
    if (remainingProcedural.length > 0) {
      const runProcedural = `((filters) => {
        if (window.__YOONSPACE_PROCEDURAL_INIT__) return;
        window.__YOONSPACE_PROCEDURAL_INIT__ = true;
        const evalFilter = (f) => {
          let nodes = [document];
          for (const op of f.selector) {
            const next = [];
            for (const root of nodes) {
              try {
                if (op.type === "css-selector") {
                  if (root === document) next.push(...document.querySelectorAll(op.arg));
                  else if (root instanceof Element && root.matches(op.arg)) next.push(root);
                  else if (root instanceof Element) next.push(...root.querySelectorAll(op.arg));
                } else if (op.type === "contains" || op.type === "has-text") {
                  if (root instanceof Element && (root.textContent || "").includes(op.arg)) next.push(root);
                } else if (op.type === "upward") {
                  if (root instanceof Element) {
                    const n = Number(op.arg);
                    if (Number.isInteger(n) && n > 0) {
                      let cur = root;
                      for (let i = 0; i < n && cur; i++) cur = cur.parentElement;
                      if (cur) next.push(cur);
                    } else {
                      const anc = root.closest(op.arg);
                      if (anc) next.push(anc);
                    }
                  }
                } else if (op.type === "min-text-length") {
                  if (root instanceof Element && (root.textContent || "").length >= Number(op.arg)) next.push(root);
                }
              } catch (_) {}
            }
            nodes = next;
            if (nodes.length === 0) break;
          }
          for (const el of nodes) {
            if (!(el instanceof HTMLElement)) continue;
            if (!f.action) {
              el.style.setProperty("display", "none", "important");
            } else if (f.action.type === "remove") {
              el.remove();
            } else if (f.action.type === "remove-attr") {
              el.removeAttribute(f.action.arg);
            } else if (f.action.type === "remove-class") {
              el.classList.remove(f.action.arg);
            } else if (f.action.type === "style") {
              el.style.cssText += ";" + f.action.arg;
            }
          }
        };
        const runAll = () => filters.forEach(evalFilter);
        let timer = null;
        const schedule = () => {
          if (timer) return;
          timer = setTimeout(() => { timer = null; runAll(); }, 150);
        };
        if (document.readyState === "loading") {
          document.addEventListener("DOMContentLoaded", () => {
            runAll();
            new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
          }, { once: true });
        } else {
          runAll();
          new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
        }
      })(${JSON.stringify(remainingProcedural)});`;
      void webFrame.executeJavaScript(runProcedural).catch(() => {});
    }

    // 2c. Generic class/id selector hiding (when !generichide, matching Brave's hidden_class_id_selectors)
    if (!shield.generichide) {
      const seenClasses = new Set<string>();
      const seenIds = new Set<string>();
      const appliedGeneric = new Set<string>();
      let queryTimer: ReturnType<typeof setTimeout> | null = null;

      const scanAndApplyGeneric = () => {
        const newClasses: string[] = [];
        const newIds: string[] = [];
        const els = document.querySelectorAll("[class],[id]");
        for (let i = 0; i < els.length; i++) {
          const el = els[i];
          if (el.id && !seenIds.has(el.id)) {
            seenIds.add(el.id);
            newIds.push(el.id);
          }
          if (el.classList && el.classList.length > 0) {
            for (let j = 0; j < el.classList.length; j++) {
              const cls = el.classList[j];
              if (cls && !seenClasses.has(cls)) {
                seenClasses.add(cls);
                newClasses.push(cls);
              }
            }
          }
        }
        if (newClasses.length === 0 && newIds.length === 0) return;

        void ipcRenderer
          .invoke("yoonspace:shield:hidden-class-id-selectors", newClasses, newIds, shield.exceptions || [])
          .then((res: { hideSelectors?: string[]; forceHideSelectors?: string[] }) => {
            const combined = [...(res?.hideSelectors || []), ...(res?.forceHideSelectors || [])];
            const toAdd = combined.filter((sel) => {
              if (appliedGeneric.has(sel)) return false;
              appliedGeneric.add(sel);
              return true;
            });
            if (toAdd.length === 0) return;
            const cssAppend = toAdd.map((sel) => `${sel} { display: none !important; }`).join("\n");
            void webFrame
              .executeJavaScript(
                `if (window.__YOONSPACE_COSMETIC_SHEET__) window.__YOONSPACE_COSMETIC_SHEET__.textContent += ${JSON.stringify("\n" + cssAppend)};`
              )
              .catch(() => {});
          })
          .catch(() => {});
      };

      const scheduleGenericScan = () => {
        if (queryTimer) return;
        queryTimer = setTimeout(() => {
          queryTimer = null;
          scanAndApplyGeneric();
        }, 250);
      };

      window.addEventListener(
        "DOMContentLoaded",
        () => {
          scanAndApplyGeneric();
          if (document.documentElement) {
            new MutationObserver(scheduleGenericScan).observe(document.documentElement, {
              childList: true,
              subtree: true,
            });
          }
        },
        { once: true }
      );
    }

    // 3. Brave-style Fingerprinting Protection when Aggressive Sandbox is enabled
    if (shield.aggressiveSandbox) {
      const fpScript = `(function() {
        if (window.__YOONSPACE_FP_SHIELD__) return;
        window.__YOONSPACE_FP_SHIELD__ = true;
        const noise = (Math.random() - 0.5) * 0.0001;
        try {
          const origToDataURL = HTMLCanvasElement.prototype.toDataURL;
          HTMLCanvasElement.prototype.toDataURL = function() {
            const ctx = this.getContext && this.getContext("2d");
            if (ctx && this.width > 0 && this.height > 0) {
              try {
                const img = ctx.getImageData(0, 0, 1, 1);
                img.data[0] = (img.data[0] + (noise > 0 ? 1 : 0)) & 255;
                ctx.putImageData(img, 0, 0);
              } catch (_) {}
            }
            return origToDataURL.apply(this, arguments);
          };
        } catch (_) {}
        try {
          Object.defineProperty(navigator, "hardwareConcurrency", { get: () => 4, configurable: true });
          Object.defineProperty(navigator, "deviceMemory", { get: () => 8, configurable: true });
        } catch (_) {}
      })();`;
      void webFrame.executeJavaScript(fpScript).catch(() => {});
    }
  }
}
