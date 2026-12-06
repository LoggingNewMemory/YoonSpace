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

// Forbidden Mode — Arknights: Endfield (Endfield Industries / Talos-II) Transition.
//
// ENTER: Top/bottom matte-black industrial blast doors edged with acid-yellow
//   (#eaff00) hazard chevrons clamp shut -> Talos-II wireframe topographic grid
//   + hex-diamond EF//00 emblem -> brutalist chamfered off-white/yellow monolith
//   panel ("[ PROTOCOL: FORBIDDEN ]") with stencil barcode, subtle violet lock
//   pulse & sweeping laser bar -> blast doors heave open vertically.
//
// EXIT: Crisp left/right industrial bulkhead doors with vertical #eaff00 hazard
//   seam slam shut -> light architectural plate ("[ PURGE COMPLETE ]") ->
//   horizontal bulkhead doors slide apart back to YoonSpace.

import "../styles/endfield.css";

const ENTER_MIDPOINT_MS = 730;
const ENTER_TOTAL_MS = 1460;
const EXIT_MIDPOINT_MS = 650;
const EXIT_TOTAL_MS = 1300;

let activeTimers: number[] = [];
let activeRafId: number | null = null;

interface EfTransitionRoot extends HTMLDivElement {
  __seekFx?: (elapsedMs: number) => void;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  len: number;
  delay: number;
  life: number;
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

function buildBarcodeSvg(): string {
  const widths = [3, 1, 2, 4, 1, 2, 1, 3, 2, 1, 4, 1, 2, 3, 1, 1, 3, 2, 4, 1, 2, 1, 3];
  let x = 0;
  let rects = "";
  for (let i = 0; i < widths.length; i++) {
    const w = widths[i];
    if (i % 2 === 0) {
      rects += `<rect x="${x}" y="0" width="${w * 2}" height="24" fill="currentColor" />`;
    }
    x += w * 2 + 1.5;
  }
  return `<svg class="ef-barcode" viewBox="0 0 ${Math.ceil(x)} 24" aria-hidden="true">${rects}</svg>`;
}

function buildTopoSvg(): string {
  return `
    <svg class="ef-topo-svg" viewBox="0 0 800 500" fill="none" aria-hidden="true">
      <g class="ef-topo-ring">
        <circle cx="400" cy="250" r="190" stroke="currentColor" stroke-width="1" stroke-dasharray="6 6" opacity="0.32" />
        <circle cx="400" cy="250" r="142" stroke="currentColor" stroke-width="1.2" opacity="0.22" />
        <polygon points="400,28 592,139 592,361 400,472 208,361 208,139" stroke="currentColor" stroke-width="1.2" opacity="0.26" />
      </g>
      <path d="M 40 120 Q 180 70 300 130 T 580 110 T 770 155" stroke="currentColor" stroke-width="1" opacity="0.16" />
      <path d="M 20 365 Q 200 410 340 355 T 620 385 T 790 330" stroke="currentColor" stroke-width="1" opacity="0.16" />
      <line x1="0" y1="250" x2="800" y2="250" stroke="currentColor" stroke-width="0.9" stroke-dasharray="4 10" opacity="0.25" />
      <line x1="400" y1="0" x2="400" y2="500" stroke="currentColor" stroke-width="0.9" stroke-dasharray="4 10" opacity="0.25" />
    </svg>
  `;
}

function buildEmblemSvg(): string {
  return `
    <svg class="ef-hex-svg" viewBox="0 0 84 84" fill="none" aria-hidden="true">
      <polygon points="42,4 76,23 76,61 42,80 8,61 8,23" stroke="currentColor" stroke-width="3" />
      <polygon points="42,16 64,42 42,68 20,42" fill="#eaff00" />
      <polygon points="42,27 54,42 42,57 30,42" fill="#0c0d0e" />
      <line x1="4" y1="42" x2="20" y2="42" stroke="currentColor" stroke-width="2.5" />
      <line x1="64" y1="42" x2="80" y2="42" stroke="currentColor" stroke-width="2.5" />
    </svg>
  `;
}

function buildContent(entering: boolean): string {
  const doorsHtml = entering
    ? `
      <div class="ef-door ef-door-top">
        <div class="ef-door-grid"></div>
        <div class="ef-door-stencil ef-stencil-top">ENDFIELD INDUSTRIES // TALOS-II</div>
        <div class="ef-hazard ef-hazard-h"></div>
      </div>
      <div class="ef-door ef-door-bottom">
        <div class="ef-hazard ef-hazard-h"></div>
        <div class="ef-door-grid"></div>
        <div class="ef-door-stencil ef-stencil-bottom">AIC FACTORY · ISOLATION BULKHEAD 04</div>
      </div>
    `
    : `
      <div class="ef-door ef-door-left">
        <div class="ef-door-grid"></div>
        <div class="ef-hazard ef-hazard-v"></div>
      </div>
      <div class="ef-door ef-door-right">
        <div class="ef-hazard ef-hazard-v"></div>
        <div class="ef-door-grid"></div>
      </div>
    `;

  const codeChip = entering ? "EF // 00" : "EF // OK";
  const kicker = entering
    ? "ENDMINISTRATOR AUTH  ·  ISOLATION SECTOR"
    : "AIC LINK RESTORED  ·  ORBITAL DECK";
  const bracketTitle = entering ? "[ PROTOCOL: FORBIDDEN ]" : "[ PURGE COMPLETE ]";
  const subLeft = entering ? "LAT 42.081° // LON -118.442°" : "EPHEMERAL CACHE: WIPED";
  const subRight = entering ? "ZERO LOCAL LOGS // LOCKED" : "SESSION TRACE: 0 BYTES";

  return `
    <div class="ef-doors" aria-hidden="true">${doorsHtml}</div>

    <div class="ef-stage">
      <div class="ef-violet-pulse"></div>
      ${buildTopoSvg()}
      <canvas class="ef-fx-canvas"></canvas>

      <div class="ef-corner ef-c-tl">TALOS-II // SECTOR 09</div>
      <div class="ef-corner ef-c-tr">ENDFIELD IND. [ + ]</div>
      <div class="ef-corner ef-c-bl">BUILD_REV // 2026.EF</div>
      <div class="ef-corner ef-c-br">${entering ? "STATUS: SEALED" : "STATUS: CLEAR"}</div>

      <div class="ef-panel-wrap">
        <div class="ef-panel">
          <div class="ef-panel-top">
            <span class="ef-chip">${codeChip}</span>
            <span class="ef-kicker">${kicker}</span>
            <span class="ef-hazard-mini"></span>
          </div>
          <div class="ef-panel-body">
            ${buildEmblemSvg()}
            <div class="ef-panel-copy">
              <div class="ef-title">${bracketTitle}</div>
              <div class="ef-meta">
                <span>${subLeft}</span>
                <span class="ef-meta-dot">■</span>
                <span>${subRight}</span>
              </div>
            </div>
          </div>
          <div class="ef-panel-foot">
            ${buildBarcodeSvg()}
            <span class="ef-serial">${entering ? "00-FBD-9941-TALOS" : "00-CLR-0000-ORBIT"}</span>
          </div>
        </div>
      </div>

      <div class="ef-laser"></div>
    </div>
  `;
}

function createEfCanvasFx(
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
  const clampTime = entering ? 245 : 220;
  const palette = entering
    ? ["#eaff00", "#ffffff", "#eaff00", "#c084fc"]
    : ["#eaff00", "#111214", "#facc15"];

  const sparks: Spark[] = [];
  for (let i = 0; i < 40; i++) {
    if (entering) {
      const side = rand() > 0.5 ? 1 : -1;
      sparks.push({
        x: rand() * w,
        y: h * 0.5,
        vx: (rand() - 0.5) * 180,
        vy: side * (60 + rand() * 260),
        len: 8 + rand() * 20,
        delay: clampTime + rand() * 70,
        life: 280 + rand() * 340,
        color: palette[Math.floor(rand() * palette.length)],
      });
    } else {
      const side = rand() > 0.5 ? 1 : -1;
      sparks.push({
        x: w * 0.5,
        y: rand() * h,
        vx: side * (80 + rand() * 280),
        vy: (rand() - 0.5) * 140,
        len: 8 + rand() * 20,
        delay: clampTime + rand() * 70,
        life: 260 + rand() * 300,
        color: palette[Math.floor(rand() * palette.length)],
      });
    }
  }

  return (elapsedMs: number) => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Bright industrial seam impact flare when bulkhead doors clamp shut
    const ft = (elapsedMs - clampTime) / 260;
    if (ft > 0 && ft < 1) {
      const a = 1 - ft;
      ctx.save();
      ctx.globalAlpha = a * 0.9;
      ctx.fillStyle = "#eaff00";
      if (entering) {
        const band = 10 * a;
        ctx.fillRect(0, h * 0.5 - band * 0.5, w, band);
      } else {
        const band = 10 * a;
        ctx.fillRect(w * 0.5 - band * 0.5, 0, band, h);
      }
      ctx.restore();
    }

    // Crisp velocity sparks ejected from the seam
    for (const s of sparks) {
      const t = (elapsedMs - s.delay) / s.life;
      if (t <= 0 || t >= 1) continue;
      const ease = 1 - Math.pow(1 - t, 2);
      const x = s.x + s.vx * ease;
      const y = s.y + s.vy * ease;
      const alpha = 1 - t;

      ctx.save();
      ctx.globalAlpha = alpha * 0.88;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - (s.vx / 220) * s.len * (1 - t), y - (s.vy / 220) * s.len * (1 - t));
      ctx.stroke();
      ctx.restore();
    }
  };
}

export function playEndfieldTransition(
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
  const root = document.createElement("div") as EfTransitionRoot;
  root.id = "ef-transition-root";
  root.dataset.forbiddenTransition = "1";
  root.className = `ef-root ${entering ? "ef-enter" : "ef-exit"}`;
  root.setAttribute("aria-hidden", "true");
  root.innerHTML = buildContent(entering);
  document.body.appendChild(root);

  const canvas = root.querySelector(".ef-fx-canvas") as HTMLCanvasElement | null;
  const renderFx = canvas
    ? createEfCanvasFx(canvas, w, h, entering, (Date.now() ^ (entering ? 0xef00 : 0xef99)) >>> 0)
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
        console.error("[YoonSpace] Endfield transition midpoint failed:", e);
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
