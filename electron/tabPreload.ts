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

interface ShieldCosmeticsSync {
  enabled: boolean;
  aggressiveSandbox: boolean;
  hideSelectors: string[];
  injectedScript: string;
}

function getShieldCosmeticsSync(pageUrl: string): ShieldCosmeticsSync {
  try {
    return ipcRenderer.sendSync("yoonspace:shield:cosmetics", pageUrl) as ShieldCosmeticsSync;
  } catch {
    return { enabled: true, aggressiveSandbox: false, hideSelectors: [], injectedScript: "" };
  }
}

window.addEventListener(
  "wheel",
  (e) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      if (e.deltaY !== 0) {
        ipcRenderer.send("yoonspace:zoom:wheel", e.deltaY);
      }
    }
  },
  { passive: false, capture: true }
);

window.addEventListener("message", (event) => {
  if (event.source !== window || !event.data || !event.data.__yoonspaceShieldBlock) return;
  const { url, category } = event.data.__yoonspaceShieldBlock as {
    url?: string;
    category?: string;
  };
  if (url) {
    ipcRenderer.send("yoonspace:shield:report-block", { url, category: category || "ads" });
  }
});

const pageUrl = location.href;
if (window === window.top && (pageUrl.startsWith("http://") || pageUrl.startsWith("https://"))) {
  // Ensure navigator.userAgentData never leaks "Electron" or "yoonspace" to auth providers (e.g. Google Sign-In)
  const uaCompatScript = `(() => {
    if (window.__YOONSPACE_UA_COMPAT__) return;
    window.__YOONSPACE_UA_COMPAT__ = true;
    try {
      if (/^(accounts|myaccount)\.(google|youtube)\./i.test(location.hostname)) {
        const ffUa = "Mozilla/5.0 (X11; Linux x86_64; rv:136.0) Gecko/20100101 Firefox/136.0";
        Object.defineProperty(navigator, "userAgent", { get: () => ffUa, configurable: true });
        Object.defineProperty(navigator, "userAgentData", { get: () => undefined, configurable: true });
        return;
      }
      const uad = navigator.userAgentData;
      if (uad && Array.isArray(uad.brands)) {
        const cleanBrands = uad.brands.map((b) =>
          /electron|yoonspace/i.test(b.brand) ? { brand: "Google Chrome", version: b.version } : b
        );
        const patched = {
          brands: cleanBrands,
          mobile: Boolean(uad.mobile),
          platform: uad.platform || "Linux",
          getHighEntropyValues: async (hints) => {
            const vals = typeof uad.getHighEntropyValues === "function"
              ? await uad.getHighEntropyValues(hints)
              : {};
            if (Array.isArray(vals.brands)) {
              vals.brands = vals.brands.map((b) =>
                /electron|yoonspace/i.test(b.brand) ? { brand: "Google Chrome", version: b.version } : b
              );
            }
            if (Array.isArray(vals.fullVersionList)) {
              vals.fullVersionList = vals.fullVersionList.map((b) =>
                /electron|yoonspace/i.test(b.brand) ? { brand: "Google Chrome", version: b.version } : b
              );
            }
            return vals;
          },
          toJSON: () => ({ brands: cleanBrands, mobile: Boolean(uad.mobile), platform: uad.platform || "Linux" })
        };
        Object.defineProperty(navigator, "userAgentData", { get: () => patched, configurable: true });
      }
    } catch (_) {}
  })();`;
  void webFrame.executeJavaScript(uaCompatScript).catch(() => {});

  const shield = getShieldCosmeticsSync(pageUrl);

  if (shield.enabled) {
    // 1. Inject Brave adblock-rust scriptlets (trusted-replace-xhr-response, rpfr, set-constant, etc.)
    if (shield.injectedScript && shield.injectedScript.trim().length > 0) {
      void webFrame.executeJavaScript(shield.injectedScript).catch(() => {});
    }

    // 2. Inject Brave adblock-rust cosmetic hiding CSS selectors
    if (shield.hideSelectors && shield.hideSelectors.length > 0) {
      const cssChunks: string[] = [];
      for (let i = 0; i < shield.hideSelectors.length; i += 250) {
        const batch = shield.hideSelectors.slice(i, i + 250);
        cssChunks.push(`${batch.join(",")} { display: none !important; }`);
      }
      const injectSelectorsCss = `(() => {
        if (document.getElementById("yoonspace-adblock-cosmetics")) return;
        const s = document.createElement("style");
        s.id = "yoonspace-adblock-cosmetics";
        s.textContent = ${JSON.stringify(cssChunks.join("\n"))};
        const root = document.head || document.documentElement;
        if (root) root.appendChild(s);
        else document.addEventListener("DOMContentLoaded", () => (document.head || document.documentElement).appendChild(s), { once: true });
      })();`;
      void webFrame.executeJavaScript(injectSelectorsCss).catch(() => {});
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

    // 4. YouTube feed/banner ad hiding CSS + fallback ad-skipper
    const host = location.hostname.toLowerCase();
    if (host === "youtube.com" || host.endsWith(".youtube.com")) {
      const ytCss = [
        "ytd-rich-item-renderer:has(ytd-ad-slot-renderer)",
        "ytd-rich-item-renderer:has(ytd-in-feed-ad-layout-renderer)",
        "ytd-rich-item-renderer:has(ad-badge-view-model)",
        "ytd-rich-item-renderer:has(feed-ad-metadata-view-model)",
        "ytd-rich-section-renderer:has(ytd-statement-banner-renderer)",
        "ytd-rich-section-renderer:has(ytd-ad-slot-renderer)",
        "ytd-ad-slot-renderer",
        "ytd-in-feed-ad-layout-renderer",
        "ytd-banner-promo-renderer",
        "ytd-statement-banner-renderer",
        "ytd-primetime-promo-renderer",
        "ytd-masthead-ad-v3-renderer",
        "ytd-player-legacy-desktop-watch-ads-renderer",
        "ytd-promoted-sparkles-web-renderer",
        "ytd-display-ad-renderer",
        "ytd-promoted-video-renderer",
        "ytd-compact-promoted-video-renderer",
        "yt-mealbar-promo-renderer",
        "#masthead-ad",
        "#player-ads",
        ".ytp-ad-module",
        ".ytp-ad-overlay-container",
        ".ytp-ad-message-container",
        "tp-yt-paper-dialog:has(ytd-enforcement-message-view-model)"
      ].join(", ") + " { display: none !important; }";

      const ytFallback = `(function() {
        if (window.__YOONSPACE_YT_FALLBACK__) return;
        window.__YOONSPACE_YT_FALLBACK__ = true;
        function injectYtCss() {
          if (document.getElementById("yoonspace-yt-cosmetic-css")) return;
          const s = document.createElement("style");
          s.id = "yoonspace-yt-cosmetic-css";
          s.textContent = ${JSON.stringify(ytCss)};
          const root = document.head || document.documentElement;
          if (root) root.appendChild(s);
          else document.addEventListener("DOMContentLoaded", () => (document.head || document.documentElement).appendChild(s), { once: true });
        }
        injectYtCss();
        setInterval(() => {
          const player = document.getElementById("movie_player");
          if (player && (player.classList.contains("ad-showing") || player.classList.contains("ad-interrupting"))) {
            const video = player.querySelector("video");
            if (video && Number.isFinite(video.duration) && video.duration > 0) {
              video.muted = true;
              video.currentTime = video.duration;
            }
            const skipBtn = document.querySelector(".ytp-ad-skip-button, .ytp-skip-ad-button, .ytp-ad-skip-button-modern");
            if (skipBtn && typeof skipBtn.click === "function") skipBtn.click();
          }
        }, 350);
      })();`;
      void webFrame.executeJavaScript(ytFallback).catch(() => {});
    }
  }
}
