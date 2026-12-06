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

// Forbidden Mode — Zenless Zone Zero (Random Play / HDD CRT Array) Transition.
//
// ENTER: Staggered 4x3 retro CRT TV-monitor grid snaps on (Bangboo faces,
//   REC, ERR, SMPTE bars, scanlines) -> diagonal acid-lime & orange caution
//   tapes slash across -> skewed -6deg street-poster banner ("PROXY // HDD v2.0"
//   + "FORBIDDEN") with VHS RGB chromatic jitter & tracking glitches -> CRT
//   monitors blink off vertically into crisp phosphor lines.
//
// EXIT: Random Play VHS rewind/eject 4x3 CRT array ("◄◄ REW" / "EJECT ▲" /
//   happy Bangboo faces) -> skewed hyper-orange banner ("SIGNAL CLEAR") ->
//   staggered CRT blink-out back to YoonSpace.

import "../styles/zzz.css";

const ENTER_MIDPOINT_MS = 760;
const ENTER_TOTAL_MS = 1500;
const EXIT_MIDPOINT_MS = 670;
const EXIT_TOTAL_MS = 1340;

let activeTimers: number[] = [];
let activeRafId: number | null = null;

interface ZzzTransitionRoot extends HTMLDivElement {
  __seekFx?: (elapsedMs: number) => void;
}

interface TileSpec {
  ch: string;
  tone: "lime" | "orange" | "magenta" | "cyan" | "bars" | "dim";
  label: string;
  kind?: "bangboo" | "bars" | "wave" | "text";
  delayMs: number;
}

const ENTER_TILES: TileSpec[] = [
  { ch: "CH-01", tone: "dim", label: "● REC", delayMs: 0 },
  { ch: "CH-02", tone: "lime", label: ">  <", kind: "bangboo", delayMs: 36 },
  { ch: "CH-03", tone: "bars", label: "HDD", kind: "bars", delayMs: 72 },
  { ch: "CH-04", tone: "orange", label: "ERR 00", delayMs: 104 },
  { ch: "CH-05", tone: "magenta", label: "HOLLOW", delayMs: 42 },
  { ch: "CH-06", tone: "cyan", label: "SYNC", kind: "wave", delayMs: 18 },
  { ch: "CH-07", tone: "dim", label: "NO LOG", delayMs: 60 },
  { ch: "CH-08", tone: "lime", label: "EHN-NA", delayMs: 88 },
  { ch: "CH-09", tone: "orange", label: "PROXY", kind: "wave", delayMs: 92 },
  { ch: "CH-10", tone: "bars", label: "VHS", kind: "bars", delayMs: 52 },
  { ch: "CH-11", tone: "magenta", label: "• ω •", kind: "bangboo", delayMs: 24 },
  { ch: "CH-12", tone: "dim", label: "TV-12", delayMs: 112 },
];

const EXIT_TILES: TileSpec[] = [
  { ch: "CH-01", tone: "orange", label: "◄◄ REW", delayMs: 0 },
  { ch: "CH-02", tone: "dim", label: "TAPE 00", delayMs: 32 },
  { ch: "CH-03", tone: "lime", label: "• ◡ •", kind: "bangboo", delayMs: 64 },
  { ch: "CH-04", tone: "bars", label: "PLAY", kind: "bars", delayMs: 96 },
  { ch: "CH-05", tone: "cyan", label: "EJECT ▲", delayMs: 40 },
  { ch: "CH-06", tone: "dim", label: "CLEAR", kind: "wave", delayMs: 16 },
  { ch: "CH-07", tone: "orange", label: "STOP ■", delayMs: 56 },
  { ch: "CH-08", tone: "lime", label: "OK !", delayMs: 80 },
  { ch: "CH-09", tone: "bars", label: "RP-09", kind: "bars", delayMs: 84 },
  { ch: "CH-10", tone: "lime", label: "^  ^", kind: "bangboo", delayMs: 48 },
  { ch: "CH-11", tone: "dim", label: "WIPED", delayMs: 22 },
  { ch: "CH-12", tone: "orange", label: "BYE ♪", delayMs: 100 },
];

function clearActive(): void {
  for (const id of activeTimers) window.clearTimeout(id);
  activeTimers = [];
  if (activeRafId !== null) {
    window.cancelAnimationFrame(activeRafId);
    activeRafId = null;
  }
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildTileInner(tile: TileSpec): string {
  if (tile.kind === "bangboo") {
    return `
      <div class="zzz-bangboo">
        <svg viewBox="0 0 90 48" class="zzz-boo-ears" fill="currentColor" aria-hidden="true">
          <rect x="20" y="2" width="12" height="24" rx="6" transform="rotate(-14 26 14)" />
          <rect x="58" y="2" width="12" height="24" rx="6" transform="rotate(14 64 14)" />
          <rect x="14" y="20" width="62" height="26" rx="12" fill="none" stroke="currentColor" stroke-width="3.5" />
        </svg>
        <span class="zzz-boo-face">${tile.label}</span>
      </div>
    `;
  }
  if (tile.kind === "bars") {
    return `
      <div class="zzz-smpte">
        <span style="background:#d4ff00"></span>
        <span style="background:#22d3ee"></span>
        <span style="background:#ff5a1f"></span>
        <span style="background:#ff2bd6"></span>
        <span style="background:#f4f4f5"></span>
      </div>
      <span class="zzz-smpte-tag">${tile.label}</span>
    `;
  }
  if (tile.kind === "wave") {
    return `
      <svg viewBox="0 0 120 36" class="zzz-wave-svg" fill="none" aria-hidden="true">
        <polyline points="2,18 18,18 28,6 40,30 52,10 64,26 76,4 88,32 100,18 118,18" stroke="currentColor" stroke-width="3.2" stroke-linejoin="round" />
      </svg>
      <span class="zzz-tile-sub">${tile.label}</span>
    `;
  }
  return `<span class="zzz-tile-text">${tile.label}</span>`;
}

function buildContent(entering: boolean): string {
  const tiles = entering ? ENTER_TILES : EXIT_TILES;
  const gridHtml = tiles
    .map(
      (tile) => `
      <div class="zzz-cell" style="--zzz-delay:${tile.delayMs}ms">
        <div class="zzz-crt zzz-tone-${tile.tone}">
          <div class="zzz-crt-head">
            <span>${tile.ch}</span>
            <span class="zzz-led"></span>
          </div>
          <div class="zzz-crt-body">${buildTileInner(tile)}</div>
          <div class="zzz-crt-scan"></div>
        </div>
      </div>
    `
    )
    .join("");

  const tapeText = entering
    ? "⚠ HOLLOW ENTRY   //   RANDOM PLAY   //   HDD SYSTEM v2.0   //   ZERO TAPE LOGS   //   "
    : "◄◄ REWIND   //   RANDOM PLAY   //   TAPE EJECTED   //   SIGNAL CLEAR   //   ";

  const pill = entering ? "PROXY // HDD v2.0" : "◄◄ REW · RANDOM PLAY";
  const headline = entering ? "FORBIDDEN" : "SIGNAL CLEAR";
  const foot = entering
    ? "// PRIVATE HOLLOW  ·  NO LOCAL TAPE RECORDED"
    : "// CASSETTE EJECTED  ·  SESSION MEMORY WIPED";

  return `
    <div class="zzz-grid">${gridHtml}</div>

    <div class="zzz-tapes" aria-hidden="true">
      <div class="zzz-tape zzz-tape-top">
        <div class="zzz-tape-track">${tapeText.repeat(4)}</div>
      </div>
      <div class="zzz-tape zzz-tape-bottom">
        <div class="zzz-tape-track">${tapeText.repeat(4)}</div>
      </div>
    </div>

    <canvas class="zzz-fx-canvas"></canvas>

    <div class="zzz-banner-wrap">
      <div class="zzz-banner">
        <div class="zzz-banner-head">
          <span class="zzz-rec-dot"></span>
          <span class="zzz-pill">${pill}</span>
          <span class="zzz-tc">${entering ? "00:00:00:00" : "EJECT ▲"}</span>
        </div>
        <div class="zzz-headline" data-text="${headline}">
          <span class="zzz-ghost zzz-ghost-m" aria-hidden="true">${headline}</span>
          <span class="zzz-ghost zzz-ghost-c" aria-hidden="true">${headline}</span>
          <span class="zzz-headline-main">${headline}</span>
        </div>
        <div class="zzz-foot">${foot}</div>
      </div>
    </div>
  `;
}

function createZzzCanvasFx(
  canvas: HTMLCanvasElement,
  w: number,
  h: number,
  entering: boolean,
  seed: number
): (elapsedMs: number) => void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.max(1, Math.floor(w * dpr));
  canvas.height = Math.max(1, Math.floor(h * dpr));
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};

  const colors = entering
    ? ["#d4ff00", "#ff2bd6", "#ff5a1f", "#22d3ee", "#ffffff"]
    : ["#ff5a1f", "#d4ff00", "#ffffff", "#22d3ee"];

  return (elapsedMs: number) => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Subtle VHS tracking glitches near lock-in & blink-out
    const total = entering ? ENTER_TOTAL_MS : EXIT_TOTAL_MS;
    const lockWindow = elapsedMs > 160 && elapsedMs < 460;
    const midWindow = elapsedMs > 540 && elapsedMs < total - 360;
    const outWindow = elapsedMs >= total - 360 && elapsedMs < total - 90;
    if (!lockWindow && !midWindow && !outWindow) return;

    // Quantize to ~24fps retro tape cadence for crisp deterministic glitch bars
    const frameIdx = Math.floor(elapsedMs / 42);
    const rand = mulberry32(seed ^ (frameIdx * 2654435761));
    const barCount = lockWindow || outWindow ? 12 : 4;

    for (let i = 0; i < barCount; i++) {
      const y = rand() * h;
      const bh = 2 + rand() * (lockWindow || outWindow ? 10 : 4);
      const bx = rand() * w * 0.4;
      const bw = w * (0.25 + rand() * 0.75);
      ctx.save();
      ctx.globalAlpha = (lockWindow || outWindow ? 0.34 : 0.14) * (0.5 + rand() * 0.5);
      ctx.fillStyle = colors[Math.floor(rand() * colors.length)];
      ctx.fillRect(bx, y, bw, bh);
      ctx.restore();
    }

    // Crisp retro pixel static specks
    const specks = lockWindow || outWindow ? 46 : 20;
    ctx.fillStyle = "rgba(255,255,255,0.28)";
    for (let i = 0; i < specks; i++) {
      const sx = rand() * w;
      const sy = rand() * h;
      const sw = 2 + rand() * 6;
      ctx.fillRect(sx, sy, sw, 2);
    }
  };
}

export function playZzzTransition(
  entering: boolean,
  onMidpoint: () => void,
  options?: { skipAnimation?: boolean }
): Promise<void> {
  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (reduceMotion || options?.skipAnimation) {
    onMidpoint();
    return Promise.resolve();
  }

  clearActive();
  document
    .querySelectorAll("[data-forbidden-transition], #fbd-transition-root, #nkp-transition-root")
    .forEach((el) => el.remove());

  const w = window.innerWidth;
  const h = window.innerHeight;
  const root = document.createElement("div") as ZzzTransitionRoot;
  root.id = "zzz-transition-root";
  root.dataset.forbiddenTransition = "1";
  root.className = `zzz-root ${entering ? "zzz-enter" : "zzz-exit"}`;
  root.setAttribute("aria-hidden", "true");
  root.innerHTML = buildContent(entering);
  document.body.appendChild(root);

  const canvas = root.querySelector(".zzz-fx-canvas") as HTMLCanvasElement | null;
  const renderFx = canvas
    ? createZzzCanvasFx(canvas, w, h, entering, (Date.now() ^ (entering ? 0x2220 : 0x222f)) >>> 0)
    : () => {};

  let manualSeek = false;
  root.__seekFx = (elapsedMs: number) => {
    manualSeek = true;
    renderFx(elapsedMs);
  };

  const tStart = performance.now();
  const midpointMs = entering ? ENTER_MIDPOINT_MS : EXIT_MIDPOINT_MS;
  const totalMs = entering ? ENTER_TOTAL_MS : EXIT_TOTAL_MS;

  const tick = (now: number) => {
    if (!root.isConnected || manualSeek) return;
    const elapsed = now - tStart;
    renderFx(elapsed);
    if (elapsed < totalMs + 60) {
      activeRafId = window.requestAnimationFrame(tick);
    }
  };
  activeRafId = window.requestAnimationFrame(tick);

  return new Promise((resolve) => {
    let midpointFired = false;
    const fireMidpoint = () => {
      if (midpointFired) return;
      midpointFired = true;
      try {
        onMidpoint();
      } catch (e) {
        console.error("[YoonSpace] Zenless Zone Zero transition midpoint failed:", e);
      }
    };

    activeTimers.push(window.setTimeout(fireMidpoint, midpointMs));
    activeTimers.push(
      window.setTimeout(() => {
        fireMidpoint();
        root.remove();
        clearActive();
        resolve();
      }, totalMs)
    );
  });
}
