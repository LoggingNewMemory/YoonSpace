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

// Forbidden Mode — Umamusume: Pretty Derby (Tracen Turf & Rainbow Gate) Transition.
//
// ENTER: Checkered finish-line starting-gate doors snap shut -> emerald night
//   turf mowing stripes + spinning 3★ SSR rainbow sunburst -> winged golden
//   lucky horseshoe crest + speed wind-streaks & rainbow confetti canvas ->
//   G1 skewed broadcast card ("GATE OPEN!! // FORBIDDEN MODE") -> gates open.
//
// EXIT: Bright sunny daytime racecourse gates close -> golden URA horseshoe
//   crest + celebratory confetti shower -> "GOAL IN!! // WELCOME BACK, TRAINER"
//   -> gates spring open back to YoonSpace.

import "../styles/umamusume.css";

const ENTER_MIDPOINT_MS = 760;
const ENTER_TOTAL_MS = 1500;
const EXIT_MIDPOINT_MS = 670;
const EXIT_TOTAL_MS = 1340;

let activeTimers: number[] = [];
let activeRafId: number | null = null;

interface UmaTransitionRoot extends HTMLDivElement {
  __seekFx?: (elapsedMs: number) => void;
}

interface Confetti {
  angle: number;
  speed: number;
  startR: number;
  w: number;
  h: number;
  rot: number;
  rotSpeed: number;
  delay: number;
  life: number;
  color: string;
  star: boolean;
}

interface SpeedLine {
  y: number;
  len: number;
  speed: number;
  phase: number;
  width: number;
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

function buildHorseshoeSvg(uid: string, entering: boolean): string {
  const gradId = `uma-shoe-${uid}`;
  const wingFill = entering ? "#ffffff" : "#f59e0b";
  const studColor = entering ? "#172521" : "#78350f";

  return `
    <svg class="uma-crest-svg" viewBox="0 0 320 180" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="${gradId}" x1="90" y1="20" x2="230" y2="160" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#fef08a" />
          <stop offset="45%" stop-color="#facc15" />
          <stop offset="100%" stop-color="#f59e0b" />
        </linearGradient>
      </defs>
      <!-- Dynamic speed wings left -->
      <path d="M 104 72 L 16 42 L 42 66 L 100 84 Z" fill="${wingFill}" opacity="0.95" />
      <path d="M 102 92 L 30 78 L 50 98 L 102 104 Z" fill="#4ade80" opacity="0.92" />
      <path d="M 108 112 L 54 114 L 70 128 L 114 122 Z" fill="#ec4899" opacity="0.92" />
      <!-- Dynamic speed wings right -->
      <path d="M 216 72 L 304 42 L 278 66 L 220 84 Z" fill="${wingFill}" opacity="0.95" />
      <path d="M 218 92 L 290 78 L 270 98 L 218 104 Z" fill="#38bdf8" opacity="0.92" />
      <path d="M 212 112 L 266 114 L 250 128 L 206 122 Z" fill="#facc15" opacity="0.92" />
      <!-- Outer laurel / aura ring -->
      <circle cx="160" cy="96" r="68" stroke="rgba(255,255,255,0.45)" stroke-width="2" stroke-dasharray="10 7" />
      <!-- Iconic upright U-shaped Lucky Horseshoe -->
      <path
        d="M 122 44 L 116 96 A 44 48 0 0 0 204 96 L 198 44"
        stroke="#0f1f17"
        stroke-width="27"
        stroke-linecap="butt"
      />
      <path
        d="M 122 44 L 116 96 A 44 48 0 0 0 204 96 L 198 44"
        stroke="url(#${gradId})"
        stroke-width="21"
        stroke-linecap="butt"
      />
      <path
        d="M 122 47 L 116 96 A 44 48 0 0 0 204 96 L 198 47"
        stroke="#fffbeb"
        stroke-width="4"
        stroke-linecap="round"
        opacity="0.7"
      />
      <!-- Horseshoe heel caps -->
      <rect x="108" y="38" width="26" height="9" rx="2" fill="#fde047" stroke="#0f1f17" stroke-width="2" transform="rotate(6 121 42)" />
      <rect x="186" y="38" width="26" height="9" rx="2" fill="#fde047" stroke="#0f1f17" stroke-width="2" transform="rotate(-6 199 42)" />
      <!-- Nail studs -->
      <circle cx="118" cy="74" r="3" fill="${studColor}" />
      <circle cx="117" cy="98" r="3" fill="${studColor}" />
      <circle cx="131" cy="126" r="3" fill="${studColor}" />
      <circle cx="189" cy="126" r="3" fill="${studColor}" />
      <circle cx="203" cy="98" r="3" fill="${studColor}" />
      <circle cx="202" cy="74" r="3" fill="${studColor}" />
      <!-- Top center victory star -->
      <path d="M160 12 L164.5 26.5 L179 31 L164.5 35.5 L160 50 L155.5 35.5 L141 31 L155.5 26.5 Z" fill="#fef08a" />
    </svg>
  `;
}

function buildContent(uid: string, entering: boolean): string {
  const grade = entering ? "G1" : "1ST";
  const badge = entering ? "TRACEN // ★ ★ ★  RAINBOW GATE" : "URA FINALE // GOAL IN!!";
  const titleMain = entering ? "FORBIDDEN" : "WELCOME BACK,";
  const titleAccent = entering ? "MODE" : "TRAINER";
  const sub = entering
    ? "GATE OPEN!!  ·  PRIVATE TURF  ·  NO RACE RECORD"
    : "FINISH LINE CROSSED  ·  TRACK WIPED CLEAN";

  return `
    <div class="uma-gates" aria-hidden="true">
      <div class="uma-gate uma-gate-left">
        <div class="uma-gate-stripes"></div>
        <div class="uma-gate-num">01</div>
        <div class="uma-check-v"></div>
      </div>
      <div class="uma-gate uma-gate-right">
        <div class="uma-check-v"></div>
        <div class="uma-gate-stripes"></div>
        <div class="uma-gate-num">G1</div>
      </div>
    </div>

    <div class="uma-stage">
      <div class="uma-turf-stripes"></div>
      <div class="uma-sunburst"></div>

      <div class="uma-check-rail uma-check-top"></div>
      <div class="uma-check-rail uma-check-bottom"></div>

      <canvas class="uma-fx-canvas"></canvas>

      <div class="uma-flash"></div>

      <div class="uma-center">
        <div class="uma-crest-wrap">
          ${buildHorseshoeSvg(uid, entering)}
        </div>

        <div class="uma-banner-wrap">
          <div class="uma-banner-rim">
            <div class="uma-banner">
              <div class="uma-banner-top">
                <span class="uma-grade">${grade}</span>
                <span class="uma-badge-text">${badge}</span>
              </div>
              <div class="uma-title">
                <span class="uma-title-main">${titleMain}</span>
                <span class="uma-title-accent">${titleAccent}</span>
              </div>
              <div class="uma-sub-pill">${sub}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

function createUmaCanvasFx(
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
  const rainbow = ["#f43f5e", "#facc15", "#4ade80", "#38bdf8", "#c084fc", "#ec4899", "#ffffff"];

  const speedLines: SpeedLine[] = [];
  for (let i = 0; i < 28; i++) {
    speedLines.push({
      y: 28 + rand() * (h - 56),
      len: 120 + rand() * 340,
      speed: 1400 + rand() * 1900,
      phase: rand() * (w + 420),
      width: 1.5 + rand() * 3.5,
      color: entering
        ? rainbow[Math.floor(rand() * rainbow.length)]
        : rand() > 0.35
          ? "#ffffff"
          : "#4ade80",
    });
  }

  const burstStart = entering ? 340 : 280;
  const confetti: Confetti[] = [];
  for (let i = 0; i < 60; i++) {
    confetti.push({
      angle: rand() * Math.PI * 2,
      speed: (0.16 + rand() * 0.4) * diag,
      startR: 26 + rand() * 74,
      w: 6 + rand() * 11,
      h: 4 + rand() * 7,
      rot: rand() * Math.PI * 2,
      rotSpeed: (rand() - 0.5) * 9,
      delay: burstStart + rand() * 160,
      life: 520 + rand() * 480,
      color: rainbow[Math.floor(rand() * rainbow.length)],
      star: rand() > 0.68,
    });
  }

  return (elapsedMs: number) => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const total = entering ? ENTER_TOTAL_MS : EXIT_TOTAL_MS;
    if (elapsedMs < 150 || elapsedMs > total - 170) return;

    // Horizontal anime racing wind streaks
    const span = w + 500;
    for (const l of speedLines) {
      const dir = entering ? 1 : -1;
      const raw = (l.phase + dir * (elapsedMs * 0.001) * l.speed) % span;
      const x = (raw < 0 ? raw + span : raw) - 360;
      const grad = ctx.createLinearGradient(x, l.y, x + l.len, l.y);
      grad.addColorStop(0, "rgba(255,255,255,0)");
      grad.addColorStop(0.5, l.color);
      grad.addColorStop(1, "rgba(255,255,255,0)");
      ctx.save();
      ctx.globalAlpha = entering ? 0.28 : 0.48;
      ctx.strokeStyle = grad;
      ctx.lineWidth = l.width;
      ctx.beginPath();
      ctx.moveTo(x, l.y);
      ctx.lineTo(x + l.len, l.y);
      ctx.stroke();
      ctx.restore();
    }

    // Expanding 3★ rainbow gate shockwave ring
    const rt = (elapsedMs - burstStart) / 540;
    if (rt > 0 && rt < 1) {
      const ease = 1 - Math.pow(1 - rt, 3);
      ctx.save();
      ctx.globalAlpha = (1 - rt) * 0.68;
      ctx.strokeStyle = entering ? "#4ade80" : "#facc15";
      ctx.lineWidth = Math.max(1.2, (1 - rt) * 7);
      ctx.beginPath();
      ctx.arc(cx, cy, 44 + ease * diag * 0.44, 0, Math.PI * 2);
      ctx.stroke();

      ctx.globalAlpha = (1 - rt) * 0.55;
      ctx.strokeStyle = "#ec4899";
      ctx.lineWidth = Math.max(1, (1 - rt) * 3.5);
      ctx.beginPath();
      ctx.arc(cx, cy, 24 + ease * diag * 0.34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Festive rainbow confetti & victory sparkles
    for (const c of confetti) {
      const t = (elapsedMs - c.delay) / c.life;
      if (t <= 0 || t >= 1) continue;
      const ease = 1 - Math.pow(1 - t, 3);
      const alpha = t < 0.14 ? t / 0.14 : Math.pow(1 - (t - 0.14) / 0.86, 1.35);
      const r = c.startR + ease * c.speed;
      const x = cx + Math.cos(c.angle) * r;
      const y = cy + Math.sin(c.angle) * r + t * t * 38;

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(c.rot + c.rotSpeed * t);
      ctx.globalAlpha = alpha * 0.94;
      ctx.fillStyle = c.color;
      if (c.star) {
        const s = c.w * 0.95;
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const rad = k % 2 === 0 ? s : s * 0.28;
          const a = (k * Math.PI) / 4;
          if (k === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
          else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();
        ctx.fill();
      } else {
        const flip = Math.cos(t * 10 + c.rot);
        ctx.fillRect(-c.w * 0.5, -c.h * 0.5 * flip, c.w, Math.max(2, Math.abs(c.h * flip)));
      }
      ctx.restore();
    }
  };
}

export function playUmamusumeTransition(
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
  const uid = `${entering ? "ue" : "ux"}${Date.now().toString(36)}`;
  const root = document.createElement("div") as UmaTransitionRoot;
  root.id = "uma-transition-root";
  root.dataset.forbiddenTransition = "1";
  root.className = `uma-root ${entering ? "uma-enter" : "uma-exit"}`;
  root.setAttribute("aria-hidden", "true");
  root.innerHTML = buildContent(uid, entering);
  document.body.appendChild(root);

  const canvas = root.querySelector(".uma-fx-canvas") as HTMLCanvasElement | null;
  const renderFx = canvas
    ? createUmaCanvasFx(canvas, w, h, entering, (Date.now() ^ (entering ? 0x0a01 : 0x0aff)) >>> 0)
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
        console.error("[YoonSpace] Umamusume transition midpoint failed:", e);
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
