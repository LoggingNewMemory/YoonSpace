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

// Forbidden Mode — Blue Archive (SCHALE / Shittim Chest) Transition.
//
// ENTER: Skewed Kivotos sky-blue & white diagonal bands seal the screen ->
//   rotating Arona / SCHALE geometric halo -> iconic 3★ SSR holographic
//   purple-pink flash & iridescent shift -> Sensei signature stroke, SCHALE
//   auth card ("FORBIDDEN MODE"), and prism-diamond sparkle burst -> skewed
//   bands sweep away cleanly.
//
// EXIT: Calm daytime Kivotos sky-blue & crisp white diagonal bands -> Arona
//   sky-blue halo -> "WELCOME BACK, SENSEI" card -> gentle prism drift ->
//   bands sweep open back to YoonSpace.

import "../styles/blue_archive.css";

const ENTER_MIDPOINT_MS = 740;
const ENTER_TOTAL_MS = 1480;
const EXIT_MIDPOINT_MS = 660;
const EXIT_TOTAL_MS = 1320;

let activeTimers: number[] = [];
let activeRafId: number | null = null;

interface BaTransitionRoot extends HTMLDivElement {
  __seekFx?: (elapsedMs: number) => void;
}

interface SparkleParticle {
  angle: number;
  speed: number;
  startR: number;
  size: number;
  rot: number;
  rotSpeed: number;
  delay: number;
  life: number;
  kind: "star" | "diamond" | "tri" | "ring";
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

function buildHaloSvg(): string {
  let ticks = "";
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const major = i % 6 === 0;
    const r1 = major ? 128 : 136;
    const r2 = 148;
    const x1 = (200 + Math.cos(a) * r1).toFixed(1);
    const y1 = (200 + Math.sin(a) * r1).toFixed(1);
    const x2 = (200 + Math.cos(a) * r2).toFixed(1);
    const y2 = (200 + Math.sin(a) * r2).toFixed(1);
    ticks += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="currentColor" stroke-width="${major ? 3.2 : 1.5}" stroke-linecap="round" opacity="${major ? 0.95 : 0.45}" />`;
  }

  return `
    <svg class="ba-halo-svg" viewBox="0 0 400 400" fill="none" aria-hidden="true">
      <g class="ba-halo-spin-cw">
        <circle cx="200" cy="200" r="168" stroke="currentColor" stroke-width="2" stroke-dasharray="18 10 4 10" opacity="0.55" />
        <path d="M 64 140 A 148 148 0 0 1 260 64" stroke="currentColor" stroke-width="6" stroke-linecap="round" opacity="0.92" />
        <path d="M 336 260 A 148 148 0 0 1 140 336" stroke="currentColor" stroke-width="6" stroke-linecap="round" opacity="0.92" />
        ${ticks}
      </g>
      <g class="ba-halo-spin-ccw">
        <circle cx="200" cy="200" r="112" stroke="currentColor" stroke-width="2.4" opacity="0.72" />
        <circle cx="200" cy="200" r="98" stroke="currentColor" stroke-width="1.2" stroke-dasharray="6 8" opacity="0.45" />
        <polygon points="200,72 211,92 200,104 189,92" fill="currentColor" opacity="0.95" />
        <polygon points="200,328 211,308 200,296 189,308" fill="currentColor" opacity="0.95" />
        <polygon points="72,200 92,189 104,200 92,211" fill="currentColor" opacity="0.95" />
        <polygon points="328,200 308,189 296,200 308,211" fill="currentColor" opacity="0.95" />
      </g>
      <!-- Iconic tilted cross-halo bar -->
      <line x1="20" y1="226" x2="380" y2="174" stroke="currentColor" stroke-width="1.6" opacity="0.42" />
      <circle cx="200" cy="200" r="64" stroke="currentColor" stroke-width="4" opacity="0.9" />
      <circle cx="200" cy="200" r="50" stroke="#ffffff" stroke-width="1.8" opacity="0.85" />
    </svg>
  `;
}

function buildContent(entering: boolean): string {
  const badge = entering ? "SHITTIM CHEST // ★ ★ ★" : "SCHALE // DISCONNECT";
  const title = entering ? "FORBIDDEN" : "WELCOME BACK";
  const accentWord = entering ? "MODE" : "SENSEI";
  const sub = entering
    ? "SENSEI AUTHENTICATED · ZERO LOCAL LOGS"
    : "EPHEMERAL SESSION PURGED · KIVOTOS CLEAR";
  const hudTopLeft = entering ? "SCHALE.OS // v4.2" : "SCHALE.OS // STANDBY";
  const hudBottomRight = entering ? "3★ PROTOCOL · PRIVATE" : "HISTORY: 0 RECORDS";

  return `
    <div class="ba-backdrop">
      <div class="ba-bg-base"></div>
      <div class="ba-bg-ssr"></div>
      <div class="ba-grid"></div>
      <div class="ba-diag-sheen"></div>
    </div>

    <div class="ba-ribbons" aria-hidden="true">
      <div class="ba-ribbon ba-ribbon-1"></div>
      <div class="ba-ribbon ba-ribbon-2"></div>
      <div class="ba-ribbon ba-ribbon-3"></div>
      <div class="ba-ribbon ba-ribbon-4"></div>
    </div>

    <canvas class="ba-fx-canvas"></canvas>

    <div class="ba-halo-wrap">
      <div class="ba-halo-glow"></div>
      ${buildHaloSvg()}
    </div>

    <div class="ba-flash-burst"></div>

    <div class="ba-hud ba-hud-tl">
      <span class="ba-hud-dot"></span>
      <span>${hudTopLeft}</span>
    </div>
    <div class="ba-hud ba-hud-tr">
      <span>[ + ] ARONA LINK</span>
    </div>
    <div class="ba-hud ba-hud-bl">
      <span>SECTOR // 00-PRIVATE</span>
    </div>
    <div class="ba-hud ba-hud-br">
      <span>${hudBottomRight}</span>
    </div>

    <div class="ba-card-wrap">
      <div class="ba-card">
        <div class="ba-card-accent-bar"></div>
        <div class="ba-card-inner">
          <div class="ba-badge">${badge}</div>
          <div class="ba-title">
            <span class="ba-title-main">${title}</span>
            <span class="ba-title-accent">${accentWord}</span>
          </div>
          <svg class="ba-sig-svg" viewBox="0 0 320 26" fill="none" aria-hidden="true">
            <path
              class="ba-sig-path"
              d="M 10 18 Q 52 4, 92 15 T 174 12 Q 214 6, 244 16 L 308 11"
              stroke="currentColor"
              stroke-width="2.6"
              stroke-linecap="round"
            />
          </svg>
          <div class="ba-sub">${sub}</div>
        </div>
      </div>
    </div>
  `;
}

function createBaCanvasFx(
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
  const palette = entering
    ? ["#ffffff", "#f472b6", "#e879f9", "#c084fc", "#38bdf8", "#fde68a"]
    : ["#ffffff", "#38bdf8", "#0ea5e9", "#bae6fd", "#7dd3fc"];

  const burstStart = entering ? 480 : 320;
  const particles: SparkleParticle[] = [];
  const kinds: SparkleParticle["kind"][] = ["star", "diamond", "tri", "ring"];
  for (let i = 0; i < 48; i++) {
    particles.push({
      angle: rand() * Math.PI * 2,
      speed: (0.14 + rand() * 0.34) * diag,
      startR: 28 + rand() * 80,
      size: 5 + rand() * 14,
      rot: rand() * Math.PI * 2,
      rotSpeed: (rand() - 0.5) * 4.5,
      delay: burstStart + rand() * 170,
      life: 460 + rand() * 440,
      kind: kinds[Math.floor(rand() * kinds.length)],
      color: palette[Math.floor(rand() * palette.length)],
    });
  }

  return (elapsedMs: number) => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Expanding prism shockwave rings at the 3★ flip / exit halo pulse
    const ringT = (elapsedMs - burstStart) / 560;
    if (ringT > 0 && ringT < 1) {
      const ease = 1 - Math.pow(1 - ringT, 3);
      ctx.save();
      ctx.globalAlpha = (1 - ringT) * 0.65;
      ctx.strokeStyle = entering ? "#f5d0fe" : "#7dd3fc";
      ctx.lineWidth = Math.max(1, (1 - ringT) * 7);
      ctx.beginPath();
      ctx.arc(cx, cy, 46 + ease * diag * 0.44, 0, Math.PI * 2);
      ctx.stroke();

      ctx.globalAlpha = (1 - ringT) * 0.4;
      ctx.strokeStyle = entering ? "#38bdf8" : "#ffffff";
      ctx.lineWidth = Math.max(1, (1 - ringT) * 3);
      ctx.beginPath();
      ctx.arc(cx, cy, 24 + ease * diag * 0.32, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const p of particles) {
      const t = (elapsedMs - p.delay) / p.life;
      if (t <= 0 || t >= 1) continue;
      const ease = 1 - Math.pow(1 - t, 3);
      const alpha = t < 0.16 ? t / 0.16 : Math.pow(1 - (t - 0.16) / 0.84, 1.4);
      const r = p.startR + ease * p.speed;
      const x = cx + Math.cos(p.angle) * r;
      const y = cy + Math.sin(p.angle) * r;
      const s = p.size * (0.55 + 0.65 * Math.sin(t * Math.PI));

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(p.rot + p.rotSpeed * t);
      ctx.globalAlpha = alpha * 0.92;
      ctx.fillStyle = p.color;
      ctx.strokeStyle = p.color;

      if (p.kind === "star") {
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const rad = k % 2 === 0 ? s * 1.2 : s * 0.28;
          const a = (k / 8) * Math.PI * 2;
          if (k === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
          else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();
        ctx.fill();
      } else if (p.kind === "diamond") {
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.lineTo(s * 0.72, 0);
        ctx.lineTo(0, s);
        ctx.lineTo(-s * 0.72, 0);
        ctx.closePath();
        ctx.fill();
      } else if (p.kind === "tri") {
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.lineTo(s * 0.9, s * 0.75);
        ctx.lineTo(-s * 0.9, s * 0.75);
        ctx.closePath();
        ctx.stroke();
      } else {
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.75, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  };
}

export function playBlueArchiveTransition(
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
  const root = document.createElement("div") as BaTransitionRoot;
  root.id = "ba-transition-root";
  root.dataset.forbiddenTransition = "1";
  root.className = `ba-root ${entering ? "ba-enter" : "ba-exit"}`;
  root.setAttribute("aria-hidden", "true");
  root.innerHTML = buildContent(entering);
  document.body.appendChild(root);

  const canvas = root.querySelector(".ba-fx-canvas") as HTMLCanvasElement | null;
  const renderFx = canvas
    ? createBaCanvasFx(canvas, w, h, entering, (Date.now() ^ (entering ? 0xba35 : 0xba00)) >>> 0)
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
        console.error("[YoonSpace] Blue Archive transition midpoint failed:", e);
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
