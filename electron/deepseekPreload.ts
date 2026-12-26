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

import { webFrame } from "electron";

// Present the embedded DeepSeek view (and its Google sign-in popups) as a
// regular Chrome install. Google's account flow rejects Electron's
// navigator.userAgentData / missing window.chrome surface even when HTTP
// headers are already sanitized in the main process.
const pageUrl = location.href;
const isHttpPage = pageUrl.startsWith("http://") || pageUrl.startsWith("https://");
const isGoogleAuthHost =
  isHttpPage &&
  /^(accounts|myaccount|consent|gds)\.(google|youtube)\./i.test(location.hostname);

if (isHttpPage && (isGoogleAuthHost || window === window.top)) {
  const uaCompatScript = `(() => {
    const guard = Symbol.for("__ys_deepseek_ua_compat__");
    if (window[guard]) return;
    try {
      Object.defineProperty(window, guard, { value: true, enumerable: false, configurable: false });
    } catch (_) {}
    try {
      if (/^(accounts|myaccount|consent|gds)\\.(google|youtube)\\./i.test(location.hostname)) {
        // Present the window.chrome surface exposed by regular Chrome.
        try {
          if (!window.chrome) Object.defineProperty(window, "chrome", { value: {}, configurable: true, writable: true });
          const c = window.chrome;
          if (!c.runtime) c.runtime = {};
          if (!c.loadTimes) c.loadTimes = function () {
            const t = Date.now() / 1000;
            return {
              requestTime: t, startLoadTime: t, commitLoadTime: t,
              finishDocumentLoadTime: t, finishLoadTime: t,
              firstPaintTime: t, firstPaintAfterLoadTime: 0,
              navigationType: "Other", wasFetchedViaSpdy: true,
              wasNpnNegotiated: true, npnNegotiatedProtocol: "h2",
              wasAlternateProtocolAvailable: false, connectionInfo: "h2"
            };
          };
          if (!c.csi) c.csi = function () {
            return { startE: Date.now(), onloadT: Date.now(), pageT: performance.now(), tran: 15 };
          };
          if (!c.app) c.app = {
            isInstalled: false,
            InstallState: { DISABLED: "disabled", INSTALLED: "installed", NOT_INSTALLED: "not_installed" },
            RunningState: { CANNOT_RUN: "cannot_run", READY_TO_RUN: "ready_to_run", RUNNING: "running" }
          };
        } catch (_) {}
      }
      const uaProto = typeof NavigatorUAData !== "undefined" ? NavigatorUAData.prototype : null;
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
                get() { return cleanBrandList(nativeBrandsGetter.call(this)); },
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
                if (vals && Array.isArray(vals.brands)) vals.brands = cleanBrandList(vals.brands);
                if (vals && Array.isArray(vals.fullVersionList)) vals.fullVersionList = cleanBrandList(vals.fullVersionList);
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
                if (vals && Array.isArray(vals.brands)) vals.brands = cleanBrandList(vals.brands);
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
