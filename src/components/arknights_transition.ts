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

// Forbidden Mode — Arknights (Rhodes Island / PRTS) Transition.
//
// ENTER: 5 staggered obsidian tactical blinds slam shut from alternating edges ->
//   counter-rotating Originium rhombus lattice + cyan neural EKG waveform ->
//   brutalist monochrome PRTS block ("OPERATION // FORBIDDEN") + drifting
//   originium crystal shards -> blinds retract outward cleanly.
//
// EXIT: Staggered blinds slam shut with warm Originium amber accent ->
//   "[ CLEAR ] OPERATION COMPLETE // SESSION PURGED" -> diamond pulse ->
//   blinds slide open back to YoonSpace.

import "../styles/arknights.css";

const ENTER_MIDPOINT_MS = 740;
const ENTER_TOTAL_MS = 1480;
const EXIT_MIDPOINT_MS = 660;
const EXIT_TOTAL_MS = 1320;

let activeTimers: number[] = [];
let activeRafId: number | null = null;

interface AkTransitionRoot extends HTMLDivElement {
  __seekFx?: (elapsedMs: number) => void;
}

interface Shard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  delay: number;
  life: number;
  hollow: boolean;
  color: string;
}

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

function buildRhombusSvg(): string {
  return `
    <svg class="ak-emblem-svg" viewBox="0 0 420 420" fill="none" aria-hidden="true">
      <!-- Outer tactical coordinate ring & brackets -->
      <g class="ak-spin-slow">
        <rect x="78" y="78" width="264" height="264" transform="rotate(45 210 210)" stroke="rgba(255,255,255,0.22)" stroke-width="1.4" stroke-dasharray="10 8" />
        <rect x="106" y="106" width="208" height="208" transform="rotate(45 210 210)" stroke="currentColor" stroke-width="2" opacity="0.65" />
      </g>
      <g class="ak-spin-rev">
        <rect x="128" y="128" width="164" height="164" transform="rotate(45 210 210)" stroke="rgba(255,255,255,0.45)" stroke-width="1.2" />
        <polygon points="210,56 220,76 210,84 200,76" fill="currentColor" />
        <polygon points="210,364 220,344 210,336 200,344" fill="currentColor" />
        <polygon points="56,210 76,200 84,210 76,220" fill="currentColor" />
        <polygon points="364,210 344,200 336,210 344,220" fill="currentColor" />
      </g>
      <!-- Static Rhodes Island inspired concentric Originium diamond core -->
      <polygon points="210,136 284,210 210,284 136,210" stroke="#ffffff" stroke-width="3" fill="rgba(9,10,13,0.45)" />
      <polygon points="210,160 260,210 210,260 160,210" stroke="currentColor" stroke-width="2.5" fill="none" />
      <polygon points="210,186 234,210 210,234 186,210" fill="currentColor" opacity="0.9" />
      <!-- Reticle hairline axes -->
      <line x1="12" y1="210" x2="118" y2="210" stroke="rgba(255,255,255,0.35)" stroke-width="1.2" />
      <line x1="302" y1="210" x2="408" y2="210" stroke="rgba(255,255,255,0.35)" stroke-width="1.2" />
      <line x1="210" y1="12" x2="210" y2="96" stroke="rgba(255,255,255,0.35)" stroke-width="1.2" />
      <line x1="210" y1="324" x2="210" y2="408" stroke="rgba(255,255,255,0.35)" stroke-width="1.2" />
    </svg>
  `;
}

function buildContent(entering: boolean): string {
  const tag = entering ? "PRTS" : "CLEAR";
  const kicker = entering ? "RHODES ISLAND // NEURAL CONNECT" : "RHODES ISLAND // DEBRIEF";
  const titleLeft = entering ? "OPERATION" : "OPERATION";
  const titleRight = entering ? "FORBIDDEN" : "COMPLETE";
  const sub = entering
    ? "DOCTOR VERIFIED  ·  ISOLATED SANDBOX  ·  LOCAL LOGS: DISABLED"
    : "EPHEMERAL MEMORY PURGED  ·  RETURNING TO COMMAND DECK";
  const codeLeft = entering ? "SYS://PRTS-v3.9.4 // ENCRYPTED" : "SYS://PRTS-v3.9.4 // STANDBY";
  const codeRight = entering ? "ORIGINIUM-LINK: LOCKED" : "TRACE-RECORDS: 0x00";

  return `
    <div class="ak-blinds" aria-hidden="true">
      <div class="ak-blind ak-blind-0"></div>
      <div class="ak-blind ak-blind-1"></div>
      <div class="ak-blind ak-blind-2"></div>
      <div class="ak-blind ak-blind-3"></div>
      <div class="ak-blind ak-blind-4"></div>
    </div>

    <div class="ak-stage">
      <div class="ak-crosshatch"></div>
      <div class="ak-rail ak-rail-top">
        <span class="ak-rail-slash"></span>
        <span>${codeLeft}</span>
        <span class="ak-rail-spacer"></span>
        <span>${codeRight}</span>
        <span class="ak-rail-slash"></span>
      </div>
      <div class="ak-rail ak-rail-bottom">
        <span class="ak-rail-slash"></span>
        <span>RHODES ISLAND PHARMACEUTICAL INC.</span>
        <span class="ak-rail-spacer"></span>
        <span>// DO NOT DISTRIBUTE</span>
        <span class="ak-rail-slash"></span>
      </div>

      <!-- Giant subtle background watermark -->
      <div class="ak-watermark">${entering ? "RHODES" : "CLEAR"}</div>

      <canvas class="ak-fx-canvas"></canvas>

      <!-- Horizontal EKG / neural pulse wave -->
      <svg class="ak-ekg-svg" viewBox="0 0 1200 120" preserveAspectRatio="none" fill="none" aria-hidden="true">
        <path
          class="ak-ekg-path"
          d="M 0 60 L 340 60 L 372 60 L 392 42 L 408 76 L 428 14 L 448 106 L 468 48 L 486 60 L 714 60 L 732 46 L 748 74 L 766 26 L 784 94 L 802 52 L 820 60 L 1200 60"
          stroke="currentColor"
          stroke-width="2.2"
          stroke-linejoin="miter"
        />
      </svg>

      <div class="ak-emblem-wrap">
        ${buildRhombusSvg()}
      </div>

      <!-- Asymmetric Swiss-tactical PRTS placard -->
      <div class="ak-placard-wrap">
        <div class="ak-placard">
          <div class="ak-tag-block">
            <span class="ak-tag-text">${tag}</span>
            <span class="ak-tag-mini">${entering ? "SEC-0" : "OK"}</span>
          </div>
          <div class="ak-divider"></div>
          <div class="ak-copy">
            <div class="ak-kicker">
              <span class="ak-kicker-diamond"></span>
              <span>${kicker}</span>
            </div>
            <div class="ak-title">
              <span class="ak-title-dim">${titleLeft}</span>
              <span class="ak-title-slash">//</span>
              <span class="ak-title-main">${titleRight}</span>
            </div>
            <div class="ak-sub">${sub}</div>
          </div>
        </div>
      </div>

      <!-- Subtle optical lock flash -->
      <div class="ak-scan-line"></div>
    </div>
  `;
}

function createAkCanvasFx(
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

  const rand = mulberry32(seed);
  const cx = w * 0.5;
  const cy = h * 0.5;
  const diag = Math.hypot(w, h);
  const accent = entering ? "#22d3ee" : "#f59e0b";
  const accentSoft = entering ? "#67e8f9" : "#fcd34d";
  const palette = ["#ffffff", accent, accentSoft, "rgba(255,255,255,0.55)"];

  const shards: Shard[] = [];
  for (let i = 0; i < 36; i++) {
    const angle = rand() * Math.PI * 2;
    const speed = 70 + rand() * 240;
    shards.push({
      x: cx + (rand() - 0.5) * w * 0.65,
      y: cy + (rand() - 0.5) * h * 0.55,
      vx: Math.cos(angle) * speed * 0.35 + (entering ? -40 : 40),
      vy: Math.sin(angle) * speed * 0.25 - 24,
      size: 4 + rand() * 11,
      delay: 220 + rand() * 260,
      life: 480 + rand() * 520,
      hollow: rand() > 0.45,
      color: palette[Math.floor(rand() * palette.length)],
    });
  }

  return (elapsedMs: number) => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Expanding Originium diamond shockwave
    const pulseStart = entering ? 310 : 280;
    const pt = (elapsedMs - pulseStart) / 520;
    if (pt > 0 && pt < 1) {
      const ease = 1 - Math.pow(1 - pt, 3);
      const half = 68 + ease * diag * 0.34;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(Math.PI / 4);
      ctx.globalAlpha = (1 - pt) * 0.55;
      ctx.strokeStyle = accent;
      ctx.lineWidth = Math.max(1, (1 - pt) * 4.5);
      ctx.strokeRect(-half, -half, half * 2, half * 2);

      const half2 = 42 + ease * diag * 0.24;
      ctx.globalAlpha = (1 - pt) * 0.3;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(-half2, -half2, half2 * 2, half2 * 2);
      ctx.restore();
    }

    // Drifting Originium rhombus shards
    for (const s of shards) {
      const t = (elapsedMs - s.delay) / s.life;
      if (t <= 0 || t >= 1) continue;
      const alpha = t < 0.2 ? t / 0.2 : 1 - (t - 0.2) / 0.8;
      const x = s.x + s.vx * t;
      const y = s.y + s.vy * t;

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.PI / 4);
      ctx.globalAlpha = alpha * 0.82;
      if (s.hollow) {
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 1.6;
        ctx.strokeRect(-s.size * 0.5, -s.size * 0.5, s.size, s.size);
      } else {
        ctx.fillStyle = s.color;
        ctx.fillRect(-s.size * 0.45, -s.size * 0.45, s.size * 0.9, s.size * 0.9);
      }
      ctx.restore();
    }
  };
}

export function playArknightsTransition(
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
  const root = document.createElement("div") as AkTransitionRoot;
  root.id = "ak-transition-root";
  root.dataset.forbiddenTransition = "1";
  root.className = `ak-root ${entering ? "ak-enter" : "ak-exit"}`;
  root.setAttribute("aria-hidden", "true");
  root.innerHTML = buildContent(entering);
  document.body.appendChild(root);

  const canvas = root.querySelector(".ak-fx-canvas") as HTMLCanvasElement | null;
  const renderFx = canvas
    ? createAkCanvasFx(canvas, w, h, entering, (Date.now() ^ (entering ? 0xa701 : 0xa7ff)) >>> 0)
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
        console.error("[YoonSpace] Arknights transition midpoint failed:", e);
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
