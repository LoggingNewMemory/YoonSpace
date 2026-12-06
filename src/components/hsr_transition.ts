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

// Forbidden Mode — Honkai: Star Rail (Astral Express Hyperjump) Transition.
//
// ENTER: Art-deco Astral Express bulkhead doors slide shut -> 3D radial
//   hyperspace starlight warp tunnel accelerating into a 5★ iridescent gold/
//   cyan/violet flash -> dual slanted orbital rings + Star Rail Special Pass
//   ticket card ("FORBIDDEN MODE") with holographic foil sweep -> doors open.
//
// EXIT: Bulkhead doors close over calm dawn-cobalt decelerating warp stars ->
//   platinum-and-gold Express Arrival Pass ("NEXT STOP: YOONSPACE") -> doors
//   glide apart back to YoonSpace.

import "../styles/hsr.css";

const ENTER_MIDPOINT_MS = 760;
const ENTER_TOTAL_MS = 1500;
const EXIT_MIDPOINT_MS = 670;
const EXIT_TOTAL_MS = 1340;

let activeTimers: number[] = [];
let activeRafId: number | null = null;

interface HsrTransitionRoot extends HTMLDivElement {
  __seekFx?: (elapsedMs: number) => void;
}

interface WarpStar {
  angle: number;
  baseR: number;
  speed: number;
  width: number;
  phase: number;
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

function buildOrbitSvg(): string {
  return `
    <svg class="hsr-orbit-svg" viewBox="0 0 640 420" fill="none" aria-hidden="true">
      <ellipse cx="320" cy="210" rx="286" ry="86" transform="rotate(-16 320 210)" stroke="currentColor" stroke-width="1.6" opacity="0.62" />
      <ellipse cx="320" cy="210" rx="254" ry="70" transform="rotate(14 320 210)" stroke="#38bdf8" stroke-width="1.2" stroke-dasharray="10 8" opacity="0.52" />
      <g class="hsr-ring-spin">
        <circle cx="320" cy="210" r="168" stroke="currentColor" stroke-width="1.4" stroke-dasharray="28 10 4 10" opacity="0.5" />
        <circle cx="320" cy="210" r="144" stroke="rgba(255,255,255,0.35)" stroke-width="1" />
        <circle cx="320" cy="42" r="4.5" fill="currentColor" />
        <circle cx="320" cy="378" r="4.5" fill="currentColor" />
      </g>
      <!-- Trailblaze 8-point subtle compass rays behind ticket -->
      <path d="M 320 52 L 326 196 L 476 210 L 326 224 L 320 368 L 314 224 L 164 210 L 314 196 Z" fill="currentColor" opacity="0.16" />
    </svg>
  `;
}

function buildRailMarkSvg(): string {
  return `
    <svg class="hsr-stub-icon" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <circle cx="24" cy="24" r="19" stroke="currentColor" stroke-width="2" />
      <path d="M 24 7 L 27.5 20.5 L 41 24 L 27.5 27.5 L 24 41 L 20.5 27.5 L 7 24 L 20.5 20.5 Z" fill="currentColor" />
      <ellipse cx="24" cy="24" rx="22" ry="7" transform="rotate(-24 24 24)" stroke="currentColor" stroke-width="1.6" />
    </svg>
  `;
}

function buildContent(entering: boolean): string {
  const stubTop = entering ? "SPECIAL PASS" : "EXPRESS PASS";
  const stubBottom = entering ? "WARP // 5★" : "ARRIVAL";
  const route = entering
    ? "ASTRAL EXPRESS  ·  WARP JUMP INITIATED"
    : "ASTRAL EXPRESS  ·  DEBOARDING CLEAR";
  const title = entering ? "FORBIDDEN MODE" : "NEXT STOP: YOONSPACE";
  const footerLeft = entering ? "TICKET NO. 0000-FBD" : "TICKET NO. 0000-CLR";
  const footerRight = entering ? "ZERO TRAIL LOGS" : "SESSION WIPED";
  const hudTL = entering ? "EXPRESS // PHASE JUMP" : "EXPRESS // CRUISE";
  const hudBR = entering ? "DEST: UNKNOWN SECTOR" : "TRACK: HOME STATION";

  return `
    <div class="hsr-doors" aria-hidden="true">
      <div class="hsr-door hsr-door-left">
        <div class="hsr-door-trim"></div>
        <div class="hsr-door-seam"></div>
      </div>
      <div class="hsr-door hsr-door-right">
        <div class="hsr-door-trim"></div>
        <div class="hsr-door-seam"></div>
      </div>
    </div>

    <div class="hsr-stage">
      <div class="hsr-nebula"></div>
      <canvas class="hsr-fx-canvas"></canvas>

      <div class="hsr-orbit-wrap">
        ${buildOrbitSvg()}
      </div>

      <div class="hsr-warp-flash"></div>

      <div class="hsr-hud hsr-hud-tl">${hudTL}</div>
      <div class="hsr-hud hsr-hud-tr">✦ TRAILBLAZE RAIL</div>
      <div class="hsr-hud hsr-hud-bl">CAR // 00-PRIVATE</div>
      <div class="hsr-hud hsr-hud-br">${hudBR}</div>

      <!-- Iconic Star Rail Pass Ticket -->
      <div class="hsr-ticket-wrap">
        <div class="hsr-ticket">
          <div class="hsr-ticket-stub">
            <span class="hsr-stub-kicker">${stubTop}</span>
            ${buildRailMarkSvg()}
            <span class="hsr-stub-code">${stubBottom}</span>
          </div>
          <div class="hsr-ticket-perf" aria-hidden="true"></div>
          <div class="hsr-ticket-body">
            <div class="hsr-ticket-foil"></div>
            <div class="hsr-route">
              <span class="hsr-route-star">✦</span>
              <span>${route}</span>
            </div>
            <div class="hsr-title">${title}</div>
            <div class="hsr-ticket-foot">
              <span>${footerLeft}</span>
              <span class="hsr-pips" aria-hidden="true">${entering ? "★ ★ ★ ★ ★" : "✦ ✦ ✦"}</span>
              <span>${footerRight}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

function createHsrCanvasFx(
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
  const maxR = Math.hypot(w, h) * 0.58;
  const enterPalette = ["#ffffff", "#fde68a", "#f3d082", "#38bdf8", "#c084fc", "#f472b6"];
  const exitPalette = ["#ffffff", "#e2e8f0", "#f3d082", "#7dd3fc", "#bae6fd"];
  const palette = entering ? enterPalette : exitPalette;

  const stars: WarpStar[] = [];
  for (let i = 0; i < 115; i++) {
    stars.push({
      angle: rand() * Math.PI * 2,
      baseR: 16 + rand() * 140,
      speed: 0.45 + rand() * 1.15,
      width: 1 + rand() * 2.4,
      phase: rand(),
      color: palette[Math.floor(rand() * palette.length)],
    });
  }

  return (elapsedMs: number) => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const total = entering ? ENTER_TOTAL_MS : EXIT_TOTAL_MS;
    if (elapsedMs < 130 || elapsedMs > total - 180) return;

    // Warp velocity curve: Enter surges to 5★ golden peak around 480-780ms; Exit decelerates smoothly
    const norm = Math.max(0, Math.min(1, (elapsedMs - 160) / (total - 380)));
    const streakFactor = entering
      ? 0.22 + 0.78 * Math.sin(Math.min(1, norm * 1.15) * Math.PI * 0.85)
      : Math.max(0.08, 0.85 * Math.pow(1 - norm, 1.55));

    // Radial glowing hyperspace core halo
    const coreR = entering ? 160 + streakFactor * 140 : 180;
    const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, coreR);
    if (entering) {
      const ssr = elapsedMs > 440;
      core.addColorStop(0, ssr ? "rgba(254, 240, 138, 0.48)" : "rgba(186, 230, 253, 0.42)");
      core.addColorStop(0.45, ssr ? "rgba(192, 132, 252, 0.24)" : "rgba(56, 189, 248, 0.2)");
      core.addColorStop(1, "rgba(5, 7, 18, 0)");
    } else {
      core.addColorStop(0, "rgba(243, 208, 130, 0.28)");
      core.addColorStop(0.5, "rgba(56, 189, 248, 0.14)");
      core.addColorStop(1, "rgba(10, 21, 46, 0)");
    }
    ctx.fillStyle = core;
    ctx.fillRect(0, 0, w, h);

    // 3D radial warp-speed starlight tunnel lines
    for (const st of stars) {
      const prog = (st.phase + (elapsedMs * 0.00145 * st.speed) * (entering ? 1 : 0.42)) % 1;
      const depth = prog * prog;
      const rHead = st.baseR * 0.35 + depth * maxR;
      const len = (10 + depth * 220 * st.speed) * streakFactor;
      const rTail = Math.max(8, rHead - len);

      const cos = Math.cos(st.angle);
      const sin = Math.sin(st.angle);
      const hx = cx + cos * rHead;
      const hy = cy + sin * rHead;
      const tx = cx + cos * rTail;
      const ty = cy + sin * rTail;

      const alpha = Math.min(1, prog * 2.4) * (1 - Math.max(0, (prog - 0.86) / 0.14));
      const grad = ctx.createLinearGradient(tx, ty, hx, hy);
      grad.addColorStop(0, "rgba(255,255,255,0)");
      grad.addColorStop(0.7, st.color);
      grad.addColorStop(1, "#ffffff");

      ctx.save();
      ctx.globalAlpha = alpha * (entering ? 0.88 : 0.72);
      ctx.strokeStyle = grad;
      ctx.lineWidth = st.width * (0.45 + depth * 0.9);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(hx, hy);
      ctx.stroke();
      ctx.restore();
    }

    // Twin iridescent warp jump ring pulse at 5★ peak
    const ringStart = entering ? 460 : 300;
    const rt = (elapsedMs - ringStart) / 560;
    if (rt > 0 && rt < 1) {
      const ease = 1 - Math.pow(1 - rt, 3);
      ctx.save();
      ctx.globalAlpha = (1 - rt) * 0.62;
      ctx.strokeStyle = entering ? "#f3d082" : "#bae6fd";
      ctx.lineWidth = Math.max(1, (1 - rt) * 5);
      ctx.beginPath();
      ctx.arc(cx, cy, 48 + ease * maxR * 0.95, 0, Math.PI * 2);
      ctx.stroke();

      ctx.globalAlpha = (1 - rt) * 0.35;
      ctx.strokeStyle = entering ? "#e879f9" : "#f3d082";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(cx, cy, 26 + ease * maxR * 0.72, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  };
}

export function playHsrTransition(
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
  const root = document.createElement("div") as HsrTransitionRoot;
  root.id = "hsr-transition-root";
  root.dataset.forbiddenTransition = "1";
  root.className = `hsr-root ${entering ? "hsr-enter" : "hsr-exit"}`;
  root.setAttribute("aria-hidden", "true");
  root.innerHTML = buildContent(entering);
  document.body.appendChild(root);

  const canvas = root.querySelector(".hsr-fx-canvas") as HTMLCanvasElement | null;
  const renderFx = canvas
    ? createHsrCanvasFx(canvas, w, h, entering, (Date.now() ^ (entering ? 0x57a2 : 0x5700)) >>> 0)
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
        console.error("[YoonSpace] Honkai: Star Rail transition midpoint failed:", e);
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
