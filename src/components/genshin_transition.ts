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

// Forbidden Mode — Genshin Impact (Celestia Gate & 5★ Wish Meteor) Transition.
//
// ENTER: Twin ornate midnight-indigo Celestia temple gates glide shut ->
//   rotating golden Teyvat astrolabe & 7 elemental diamond pips -> iconic
//   blue-to-violet-to-5★-GOLD shooting star streaks across and bursts into
//   a radiant Primogem flare -> serif crest ("FORBIDDEN MODE", ✦✦✦✦✦) ->
//   Celestia gates glide open cleanly.
//
// EXIT: Twin warm ivory-white Teyvat marble gates with champagne-gold filigree
//   glide shut -> calm rotating astrolabe & drifting golden stardust ->
//   "WELCOME BACK, TRAVELER" -> gates part smoothly back to YoonSpace.

import "../styles/genshin.css";

const ENTER_MIDPOINT_MS = 760;
const ENTER_TOTAL_MS = 1500;
const EXIT_MIDPOINT_MS = 670;
const EXIT_TOTAL_MS = 1340;

let activeTimers: number[] = [];
let activeRafId: number | null = null;

interface GiTransitionRoot extends HTMLDivElement {
  __seekFx?: (elapsedMs: number) => void;
}

interface WishMote {
  angle: number;
  speed: number;
  startR: number;
  size: number;
  delay: number;
  life: number;
  star: boolean;
  color: string;
}

interface AmbientStar {
  x: number;
  y: number;
  r: number;
  phase: number;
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

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  outerR: number,
  innerRatio = 0.24
): void {
  const inner = outerR * innerRatio;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? outerR : inner;
    const a = (i * Math.PI) / 4;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

function buildAstrolabeSvg(): string {
  let ticks = "";
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const major = i % 3 === 0;
    const r1 = major ? 176 : 185;
    const r2 = 194;
    const x1 = (220 + Math.cos(a) * r1).toFixed(1);
    const y1 = (220 + Math.sin(a) * r1).toFixed(1);
    const x2 = (220 + Math.cos(a) * r2).toFixed(1);
    const y2 = (220 + Math.sin(a) * r2).toFixed(1);
    ticks += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="currentColor" stroke-width="${major ? 1.8 : 0.9}" opacity="${major ? 0.72 : 0.35}" />`;
  }

  return `
    <svg class="gi-astro-svg" viewBox="0 0 440 440" fill="none" aria-hidden="true">
      <g class="gi-spin-cw">
        <circle cx="220" cy="220" r="206" stroke="currentColor" stroke-width="1.2" opacity="0.4" />
        <circle cx="220" cy="220" r="194" stroke="currentColor" stroke-width="1.8" opacity="0.65" />
        <circle cx="220" cy="220" r="168" stroke="currentColor" stroke-width="0.9" stroke-dasharray="6 8" opacity="0.48" />
        ${ticks}
        <polygon points="220,16 227,32 220,40 213,32" fill="currentColor" opacity="0.9" />
        <polygon points="220,424 227,408 220,400 213,408" fill="currentColor" opacity="0.9" />
        <polygon points="16,220 32,213 40,220 32,227" fill="currentColor" opacity="0.9" />
        <polygon points="424,220 408,213 400,220 408,227" fill="currentColor" opacity="0.9" />
      </g>
      <g class="gi-spin-ccw">
        <circle cx="220" cy="220" r="138" stroke="currentColor" stroke-width="1.4" opacity="0.58" />
        <polygon points="220,82 340,289 100,289" stroke="currentColor" stroke-width="0.9" opacity="0.32" />
        <polygon points="220,358 340,151 100,151" stroke="currentColor" stroke-width="0.9" opacity="0.32" />
        <circle cx="220" cy="82" r="4" fill="currentColor" opacity="0.8" />
        <circle cx="340" cy="289" r="4" fill="currentColor" opacity="0.8" />
        <circle cx="100" cy="289" r="4" fill="currentColor" opacity="0.8" />
        <circle cx="220" cy="358" r="4" fill="currentColor" opacity="0.8" />
        <circle cx="340" cy="151" r="4" fill="currentColor" opacity="0.8" />
        <circle cx="100" cy="151" r="4" fill="currentColor" opacity="0.8" />
      </g>
      <!-- Iconic 4-point Primogem / Celestia Star core -->
      <path d="M 220 124 Q 228 212 316 220 Q 228 228 220 316 Q 212 228 124 220 Q 212 212 220 124 Z" stroke="currentColor" stroke-width="1.6" fill="currentColor" fill-opacity="0.08" />
      <circle cx="220" cy="220" r="96" stroke="currentColor" stroke-width="1" opacity="0.34" />
    </svg>
  `;
}

function buildElementRow(): string {
  // Subtle 7-element gem diamond pips (Anemo, Geo, Electro, Dendro, Hydro, Pyro, Cryo)
  const gems = ["#34d399", "#f59e0b", "#c084fc", "#84cc16", "#38bdf8", "#f97316", "#93c5fd"];
  return `
    <div class="gi-elements" aria-hidden="true">
      <span class="gi-rule gi-rule-l"></span>
      ${gems
        .map(
          (c, i) =>
            `<span class="gi-gem" style="--gi-gem:${c};--gi-gem-i:${i}"></span>`
        )
        .join("")}
      <span class="gi-rule gi-rule-r"></span>
    </div>
  `;
}

function buildContent(entering: boolean): string {
  const kicker = entering ? "AD ASTRA ABYSSOSQUE" : "CELESTIA GATE // RETURN";
  const title = entering ? "FORBIDDEN MODE" : "WELCOME BACK, TRAVELER";
  const sub = entering
    ? "ABYSSAL SANCTUM  ·  ZERO LOCAL CHRONICLE"
    : "EPHEMERAL DOMAIN CLEARED  ·  TEYVAT RESTORED";
  const stars = entering ? "✦  ✦  ✦  ✦  ✦" : "✦  ✦  ✦";

  return `
    <div class="gi-gates" aria-hidden="true">
      <div class="gi-gate gi-gate-left">
        <div class="gi-gate-frame"></div>
        <div class="gi-gate-pillar"></div>
      </div>
      <div class="gi-gate gi-gate-right">
        <div class="gi-gate-frame"></div>
        <div class="gi-gate-pillar"></div>
      </div>
    </div>

    <div class="gi-stage">
      <div class="gi-aura"></div>
      <canvas class="gi-fx-canvas"></canvas>

      <div class="gi-astro-wrap">
        ${buildAstrolabeSvg()}
      </div>

      <div class="gi-flash"></div>

      <div class="gi-crest-wrap">
        <svg class="gi-primo-svg" viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <path d="M32 4 Q36 28 60 32 Q36 36 32 60 Q28 36 4 32 Q28 28 32 4 Z" fill="currentColor" />
          <path d="M32 14 Q34.5 29.5 50 32 Q34.5 34.5 32 50 Q29.5 34.5 14 32 Q29.5 29.5 32 14 Z" fill="#ffffff" opacity="0.85" />
        </svg>
        <div class="gi-kicker">${kicker}</div>
        <div class="gi-title">${title}</div>
        ${buildElementRow()}
        <div class="gi-stars">${stars}</div>
        <div class="gi-sub">${sub}</div>
      </div>
    </div>
  `;
}

function createGiCanvasFx(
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

  const bgStars: AmbientStar[] = [];
  for (let i = 0; i < 65; i++) {
    bgStars.push({
      x: rand() * w,
      y: rand() * h,
      r: 0.8 + rand() * 2.1,
      phase: rand() * Math.PI * 2,
    });
  }

  const burstAt = entering ? 470 : 310;
  const palette = entering
    ? ["#fffbeb", "#fde68a", "#fbbf24", "#f59e0b", "#d8b4fe", "#bae6fd"]
    : ["#d4af5f", "#c49a45", "#fde68a", "#ffffff", "#e2c784"];

  const motes: WishMote[] = [];
  for (let i = 0; i < 54; i++) {
    motes.push({
      angle: rand() * Math.PI * 2,
      speed: (0.12 + rand() * 0.36) * diag,
      startR: 18 + rand() * 64,
      size: 4 + rand() * 13,
      delay: burstAt + rand() * 140,
      life: 480 + rand() * 480,
      star: rand() > 0.38,
      color: palette[Math.floor(rand() * palette.length)],
    });
  }

  return (elapsedMs: number) => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Subtle twinkling celestial field
    const total = entering ? ENTER_TOTAL_MS : EXIT_TOTAL_MS;
    const fieldAlpha =
      elapsedMs < 240
        ? Math.max(0, (elapsedMs - 140) / 100)
        : elapsedMs > total - 360
          ? Math.max(0, (total - 240 - elapsedMs) / 120)
          : 1;

    if (fieldAlpha > 0) {
      for (const s of bgStars) {
        const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(elapsedMs * 0.005 + s.phase));
        ctx.save();
        ctx.globalAlpha = fieldAlpha * twinkle * (entering ? 0.65 : 0.42);
        ctx.fillStyle = entering ? "#fef3c7" : "#c4a35a";
        if (s.r > 2) drawFourPointStar(ctx, s.x, s.y, s.r * 2.1, 0.25);
        else {
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // Iconic 5★ Wish Meteor arc streaking from upper-right to center on Enter (180..480ms)
    if (entering && elapsedMs >= 180 && elapsedMs <= 540) {
      const mt = Math.min(1, (elapsedMs - 180) / 290);
      const ease = mt * mt * (3 - 2 * mt);
      const tailFade = elapsedMs > 470 ? Math.max(0, 1 - (elapsedMs - 470) / 70) : 1;
      const sx = w * 0.94;
      const sy = h * 0.08;
      const mx = sx + (cx - sx) * ease;
      const my = sy + (cy - sy) * ease;
      const tx = sx + (cx - sx) * Math.max(0, ease - 0.52);
      const ty = sy + (cy - sy) * Math.max(0, ease - 0.52);

      // Shifts blue -> violet -> 5★ blazing gold as it approaches center
      const grad = ctx.createLinearGradient(tx, ty, mx, my);
      if (mt < 0.45) {
        grad.addColorStop(0, "rgba(56, 189, 248, 0)");
        grad.addColorStop(0.55, "rgba(192, 132, 252, 0.65)");
        grad.addColorStop(1, "#fffbeb");
      } else {
        grad.addColorStop(0, "rgba(245, 158, 11, 0)");
        grad.addColorStop(0.42, "rgba(251, 191, 36, 0.72)");
        grad.addColorStop(0.8, "#fde68a");
        grad.addColorStop(1, "#ffffff");
      }

      ctx.save();
      ctx.globalAlpha = tailFade;
      ctx.strokeStyle = grad;
      ctx.lineWidth = 10 + mt * 12;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(mx, my);
      ctx.stroke();

      // Glowing gold outer halo at comet head
      const headGlow = ctx.createRadialGradient(mx, my, 2, mx, my, 64 + mt * 38);
      headGlow.addColorStop(0, "rgba(255, 255, 255, 0.98)");
      headGlow.addColorStop(0.32, mt < 0.45 ? "rgba(192, 132, 252, 0.72)" : "rgba(251, 191, 36, 0.85)");
      headGlow.addColorStop(1, "rgba(251, 191, 36, 0)");
      ctx.fillStyle = headGlow;
      ctx.beginPath();
      ctx.arc(mx, my, 64 + mt * 38, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#ffffff";
      drawFourPointStar(ctx, mx, my, 22 + mt * 18, 0.2);
      ctx.restore();
    }

    // Expanding golden astrolabe shockwave rings at wish detonation
    const rt = (elapsedMs - burstAt) / 620;
    if (rt > 0 && rt < 1) {
      const ease = 1 - Math.pow(1 - rt, 3);
      ctx.save();
      ctx.globalAlpha = (1 - rt) * (entering ? 0.72 : 0.45);
      ctx.strokeStyle = entering ? "#fde68a" : "#c8aa6e";
      ctx.lineWidth = Math.max(1, (1 - rt) * 5.5);
      ctx.beginPath();
      ctx.arc(cx, cy, 40 + ease * diag * 0.45, 0, Math.PI * 2);
      ctx.stroke();

      ctx.globalAlpha = (1 - rt) * (entering ? 0.42 : 0.28);
      ctx.strokeStyle = entering ? "#e9d5ff" : "#e5cf9b";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, cy, 24 + ease * diag * 0.34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Radial wish stardust & 4-point Primogem sparkles
    for (const m of motes) {
      const t = (elapsedMs - m.delay) / m.life;
      if (t <= 0 || t >= 1) continue;
      const ease = 1 - Math.pow(1 - t, 3);
      const alpha = t < 0.14 ? t / 0.14 : Math.pow(1 - (t - 0.14) / 0.86, 1.45);
      const r = m.startR + ease * m.speed;
      const x = cx + Math.cos(m.angle) * r;
      const y = cy + Math.sin(m.angle) * r;
      const sz = m.size * (0.45 + 0.65 * Math.sin(t * Math.PI));

      ctx.save();
      ctx.globalAlpha = alpha * (entering ? 0.94 : 0.78);
      ctx.fillStyle = m.color;
      if (m.star) {
        drawFourPointStar(ctx, x, y, sz * 1.15, 0.22);
      } else {
        ctx.beginPath();
        ctx.arc(x, y, sz * 0.34, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  };
}

export function playGenshinTransition(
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
  const root = document.createElement("div") as GiTransitionRoot;
  root.id = "gi-transition-root";
  root.dataset.forbiddenTransition = "1";
  root.className = `gi-root ${entering ? "gi-enter" : "gi-exit"}`;
  root.setAttribute("aria-hidden", "true");
  root.innerHTML = buildContent(entering);
  document.body.appendChild(root);

  const canvas = root.querySelector(".gi-fx-canvas") as HTMLCanvasElement | null;
  const renderFx = canvas
    ? createGiCanvasFx(canvas, w, h, entering, (Date.now() ^ (entering ? 0x6e51 : 0x6e00)) >>> 0)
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
        console.error("[YoonSpace] Genshin Impact transition midpoint failed:", e);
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
