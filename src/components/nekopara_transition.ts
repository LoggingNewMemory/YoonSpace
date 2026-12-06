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

// Forbidden Mode — Nekopara / Patisserie Visual-Novel Style Transition.
//
// ENTER  "ひみつのネコカフェ" (Midnight Vanilla & Berry):
//   two pastel-plum striped café curtains with scalloped lace edges draw shut ->
//   cat pawprints walk diagonally across the backdrop -> kawaii cat-eared lace
//   medallion bounces in with a winking kitty face, ear ribbon & jingling golden
//   collar bell -> swallowtail ribbon nameplate ("FORBIDDEN MODE") unfurls ->
//   burst of sakura petals, pastel hearts & 4-point sparkles -> curtains glide
//   open revealing Forbidden Mode.
//
// EXIT   "またね♪" (Warm Chocola Mocha & Peach):
//   warm cocoa-peach striped lace curtains draw shut -> happy smiling kitty
//   medallion bounces in with jingling bell & musical note -> pawprints sweep
//   across -> ribbon banner ("WELCOME BACK") unfurls -> expanding double-rimmed
//   peach & gold circular iris opens cleanly back to YoonSpace.

import "../styles/nekopara.css";

const ENTER_MIDPOINT_MS = 820;
const ENTER_TOTAL_MS = 1540;
const EXIT_MIDPOINT_MS = 700;
const EXIT_TOTAL_MS = 1400;

let activeTimers: number[] = [];
let activeRafId: number | null = null;

function clearActive(): void {
  for (const id of activeTimers) {
    window.clearTimeout(id);
  }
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

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function easeOutCubic(t: number): number {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

function buildPawSvg(color: string, cls = ""): string {
  return `
    <svg class="${cls}" viewBox="0 0 64 64" fill="${color}" aria-hidden="true">
      <!-- Plump main palm pad -->
      <path d="M32 30c-9.5 0-17 7.5-17 15.2 0 5.5 4.2 9.3 9.7 9.3 2.8 0 5.2-1 7.3-1s4.5 1 7.3 1c5.5 0 9.7-3.8 9.3-9.3C48.6 37.5 41.5 30 32 30z" />
      <!-- Four tiny toe beans -->
      <ellipse cx="14.5" cy="27" rx="5.6" ry="7.4" transform="rotate(-24 14.5 27)" />
      <ellipse cx="25.5" cy="18.5" rx="5.7" ry="7.8" transform="rotate(-8 25.5 18.5)" />
      <ellipse cx="38.5" cy="18.5" rx="5.7" ry="7.8" transform="rotate(8 38.5 18.5)" />
      <ellipse cx="49.5" cy="27" rx="5.6" ry="7.4" transform="rotate(24 49.5 27)" />
    </svg>
  `;
}

function buildScallopDoily(cx: number, cy: number, r: number, bumps: number): string {
  let out = "";
  const bumpR = ((2 * Math.PI * r) / bumps) * 0.56;
  for (let i = 0; i < bumps; i++) {
    const a = (i / bumps) * Math.PI * 2;
    const bx = cx + Math.cos(a) * r;
    const by = cy + Math.sin(a) * r;
    out += `<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="${bumpR.toFixed(1)}" />`;
  }
  return out;
}

function buildNekoCrest(uid: string, entering: boolean): string {
  const faceFill = entering ? "#26123a" : "#3a211c";
  const ringStroke = entering ? "#ffd6e8" : "#ffe8d6";
  const laceFill = entering ? "rgba(255, 214, 232, 0.22)" : "rgba(255, 232, 214, 0.24)";
  const accentPink = entering ? "#ff85b8" : "#ff9a62";
  const accentSoft = entering ? "#f5d0fe" : "#ffd6e0";
  const earInner = entering ? "#ff9ec8" : "#ffb59e";
  const ribbonMain = entering ? "#f472b6" : "#fb7185";
  const ribbonDark = entering ? "#be185d" : "#be123c";
  const goldStroke = "#fde68a";
  const doily = buildScallopDoily(200, 195, 118, 22);

  // Cute sparkling winking kitty face on Enter, happy smiling kitty on Exit
  const eyes = entering
    ? `
      <!-- Left sparkling anime eye -->
      <ellipse cx="163" cy="193" rx="14.5" ry="17" fill="#fff5fb" />
      <ellipse cx="163" cy="194" rx="11.5" ry="13.5" fill="url(#nkp-eye-${uid})" />
      <ellipse cx="163" cy="195" rx="6" ry="8" fill="#1b092b" />
      <circle cx="157.5" cy="187.5" r="4.6" fill="#ffffff" />
      <circle cx="168.5" cy="200.5" r="2.2" fill="#ffe4f2" />
      <path d="M145 186 Q162 171 179 184" stroke="#fff5fb" stroke-width="4" stroke-linecap="round" fill="none" />
      <!-- Right playful wink eye -->
      <path d="M220 194 Q236 177 253 194" stroke="#fff5fb" stroke-width="5" stroke-linecap="round" fill="none" />
      <path d="M248 189 L257 183" stroke="#ffd6e8" stroke-width="2.6" stroke-linecap="round" />
    `
    : `
      <!-- Happy closed ^  ^ smiling eyes -->
      <path d="M147 196 Q163 177 179 196" stroke="#fff7ed" stroke-width="5.2" stroke-linecap="round" fill="none" />
      <path d="M149 190 L141 184" stroke="#ffe4d4" stroke-width="2.6" stroke-linecap="round" />
      <path d="M221 196 Q237 177 253 196" stroke="#fff7ed" stroke-width="5.2" stroke-linecap="round" fill="none" />
      <path d="M251 190 L259 184" stroke="#ffe4d4" stroke-width="2.6" stroke-linecap="round" />
    `;

  const mouth = entering
    ? `
      <!-- Cute kitty ω mouth -->
      <path d="M184 214 Q192 224 200 214 Q208 224 216 214" stroke="#fff5fb" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" fill="none" />
    `
    : `
      <!-- Happy open kitty smile -->
      <path d="M184 212 Q192 222 200 213 Q208 222 216 212" stroke="#fff7ed" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" fill="none" />
      <path d="M192 217 Q200 231 208 217 Z" fill="#ff85a2" />
    `;

  const floatBadge = entering
    ? `
      <!-- Cute floating pink heart above right ear -->
      <path class="nkp-emote" d="M308 98 c-6-10-20-6-20 5 0 9 11 16 20 24 9-8 20-15 20-24 0-11-14-15-20-5z" fill="#ff7eb6" stroke="#fff5fb" stroke-width="2.2" />
    `
    : `
      <!-- Cute floating eighth note ♪ above right ear -->
      <g class="nkp-emote" fill="#fde68a" stroke="#fff7ed" stroke-width="1.4">
        <ellipse cx="298" cy="116" rx="8.5" ry="6.5" transform="rotate(-18 298 116)" />
        <path d="M305 114 V82 L326 89 V100 L309 94 V114 Z" />
      </g>
    `;

  return `
    <svg class="nkp-crest-svg" viewBox="0 0 400 370" fill="none" aria-hidden="true">
      <defs>
        <radialGradient id="nkp-halo-${uid}" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="${accentPink}" stop-opacity="0.45" />
          <stop offset="60%" stop-color="${accentSoft}" stop-opacity="0.12" />
          <stop offset="100%" stop-color="${accentSoft}" stop-opacity="0" />
        </radialGradient>
        <linearGradient id="nkp-eye-${uid}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#7c3aed" />
          <stop offset="55%" stop-color="#c084fc" />
          <stop offset="100%" stop-color="#f9a8d4" />
        </linearGradient>
        <radialGradient id="nkp-bell-${uid}" cx="38%" cy="32%" r="65%">
          <stop offset="0%" stop-color="#fffbeb" />
          <stop offset="35%" stop-color="#fde68a" />
          <stop offset="78%" stop-color="#f59e0b" />
          <stop offset="100%" stop-color="#b45309" />
        </radialGradient>
        <filter id="nkp-soft-${uid}" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="3.5" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>

      <!-- Soft ambient patisserie halo -->
      <circle cx="200" cy="195" r="168" fill="url(#nkp-halo-${uid})" />

      <!-- Slowly spinning scalloped lace doily -->
      <g class="nkp-doily" fill="${laceFill}" stroke="${ringStroke}" stroke-width="1.6" stroke-opacity="0.72">
        ${doily}
      </g>

      <!-- Delicate outer gold stitch & orbiting 4-point sparkles -->
      <g class="nkp-orbit">
        <circle cx="200" cy="195" r="142" stroke="${goldStroke}" stroke-width="1.4" stroke-dasharray="6 10" opacity="0.65" />
        <path d="M200 43 L203 51 L211 54 L203 57 L200 65 L197 57 L189 54 L197 51 Z" fill="#fffbeb" />
        <path d="M346 195 L350 198 L353 202 L350 206 L346 210 L342 206 L339 202 L342 198 Z" fill="${ringStroke}" />
        <path d="M54 195 L58 198 L61 202 L58 206 L54 210 L50 206 L47 202 L50 198 Z" fill="${ringStroke}" />
      </g>

      <!-- Fluffy Cat Ears poking above the medallion -->
      <g class="nkp-ears" filter="url(#nkp-soft-${uid})">
        <!-- Left ear -->
        <path d="M108 150 Q94 74 134 56 Q168 82 174 114 Z" fill="${faceFill}" stroke="${ringStroke}" stroke-width="4" stroke-linejoin="round" />
        <path d="M119 135 Q113 88 135 75 Q154 92 159 114 Z" fill="${earInner}" opacity="0.88" />
        <!-- Right ear -->
        <path d="M292 150 Q306 74 266 56 Q232 82 226 114 Z" fill="${faceFill}" stroke="${ringStroke}" stroke-width="4" stroke-linejoin="round" />
        <path d="M281 135 Q287 88 265 75 Q246 92 241 114 Z" fill="${earInner}" opacity="0.88" />
      </g>

      <!-- Tiny Chocola/Vanilla style ribbon bow pinned on the left ear -->
      <g transform="translate(114 96) rotate(-26)">
        <path d="M0 0 C-14 -12 -22 2 -12 10 C-6 14 -1 6 0 2 Z" fill="${ribbonMain}" stroke="#fff5fb" stroke-width="1.6" />
        <path d="M0 0 C14 -12 22 2 12 10 C6 14 1 6 0 2 Z" fill="${ribbonMain}" stroke="#fff5fb" stroke-width="1.6" />
        <circle cx="0" cy="2" r="4.5" fill="${goldStroke}" stroke="#fff5fb" stroke-width="1.2" />
      </g>

      <!-- Main circular cat-head medallion -->
      <circle cx="200" cy="195" r="106" fill="${faceFill}" stroke="${ringStroke}" stroke-width="4.5" />
      <circle cx="200" cy="195" r="95" stroke="${goldStroke}" stroke-width="1.3" stroke-dasharray="5 6" opacity="0.7" />
      <!-- Cute subtle maid-frill headband highlight at top of circle -->
      <path d="M144 121 Q200 102 256 121" stroke="${ringStroke}" stroke-width="3" stroke-linecap="round" stroke-dasharray="2 10" opacity="0.85" />

      <!-- Soft rosy anime blush cheeks -->
      <ellipse cx="137" cy="214" rx="16" ry="8.5" fill="#ff7eb6" opacity="0.38" />
      <ellipse cx="263" cy="214" rx="16" ry="8.5" fill="#ff7eb6" opacity="0.38" />
      <path d="M129 216 L133 211 M136 217 L140 212 M143 216 L147 211" stroke="#ffb3d1" stroke-width="1.6" stroke-linecap="round" opacity="0.75" />
      <path d="M253 216 L257 211 M260 217 L264 212 M267 216 L271 211" stroke="#ffb3d1" stroke-width="1.6" stroke-linecap="round" opacity="0.75" />

      <!-- Eyes -->
      ${eyes}

      <!-- Tiny pink heart-triangle nose -->
      <path d="M195 204 Q200 201 205 204 L200 210 Z" fill="#ff9ec8" />

      <!-- Mouth -->
      ${mouth}

      <!-- Delicate whiskers -->
      <g stroke="${ringStroke}" stroke-width="2" stroke-linecap="round" opacity="0.7">
        <path d="M112 204 Q92 200 76 196" />
        <path d="M111 216 Q91 217 75 219" />
        <path d="M288 204 Q308 200 324 196" />
        <path d="M289 216 Q309 217 325 219" />
      </g>

      <!-- Bottom Collar Ribbon Bow -->
      <g transform="translate(200 300)">
        <!-- Swallowtail ribbon tails -->
        <path d="M-8 6 L-36 48 L-18 40 L-10 52 L2 10 Z" fill="${ribbonDark}" stroke="${ringStroke}" stroke-width="1.8" stroke-linejoin="round" />
        <path d="M8 6 L36 48 L18 40 L10 52 L-2 10 Z" fill="${ribbonDark}" stroke="${ringStroke}" stroke-width="1.8" stroke-linejoin="round" />
        <!-- Puffy bow loops -->
        <path d="M-4 2 C-34 -24 -64 -2 -44 18 C-28 32 -10 14 -4 6 Z" fill="${ribbonMain}" stroke="${ringStroke}" stroke-width="2.2" />
        <path d="M4 2 C34 -24 64 -2 44 18 C28 32 10 14 4 6 Z" fill="${ribbonMain}" stroke="${ringStroke}" stroke-width="2.2" />
        <path d="M-12 3 C-28 -8 -40 2 -30 11" stroke="#fff5fb" stroke-width="1.5" stroke-linecap="round" opacity="0.65" />
        <path d="M12 3 C28 -8 40 2 30 11" stroke="#fff5fb" stroke-width="1.5" stroke-linecap="round" opacity="0.65" />

        <!-- Jingling Golden Collar Bell (suzu) -->
        <g class="nkp-bell">
          <circle cx="0" cy="14" r="18" fill="url(#nkp-bell-${uid})" stroke="#fffbeb" stroke-width="2" />
          <path d="M-17 12 Q0 18 17 12" stroke="#b45309" stroke-width="2.4" stroke-linecap="round" fill="none" />
          <circle cx="0" cy="21" r="3.6" fill="#78350f" />
          <path d="M0 24 V31" stroke="#78350f" stroke-width="2.4" stroke-linecap="round" />
          <ellipse cx="-6" cy="6" rx="4.5" ry="2.6" transform="rotate(-28 -6 6)" fill="#ffffff" opacity="0.9" />
        </g>
      </g>

      ${floatBadge}
    </svg>
  `;
}

function buildPawTrail(entering: boolean): string {
  const color = entering ? "rgba(255, 198, 226, 0.34)" : "rgba(255, 224, 198, 0.36)";
  const steps = entering
    ? [
        { x: 11, y: 78, rot: 28, d: 190, s: 44 },
        { x: 19, y: 65, rot: 42, d: 255, s: 40 },
        { x: 14, y: 49, rot: 24, d: 320, s: 38 },
        { x: 84, y: 26, rot: -145, d: 230, s: 40 },
        { x: 90, y: 41, rot: -128, d: 295, s: 44 },
        { x: 82, y: 56, rot: -148, d: 360, s: 38 },
      ]
    : [
        { x: 12, y: 28, rot: 138, d: 160, s: 42 },
        { x: 20, y: 43, rot: 122, d: 220, s: 38 },
        { x: 13, y: 58, rot: 142, d: 280, s: 40 },
        { x: 85, y: 76, rot: -32, d: 180, s: 44 },
        { x: 78, y: 61, rot: -46, d: 240, s: 38 },
        { x: 87, y: 46, rot: -28, d: 300, s: 40 },
      ];

  return `<div class="nkp-paws" aria-hidden="true">${steps
    .map(
      (p) =>
        `<span class="nkp-paw" style="left:${p.x}%;top:${p.y}%;width:${p.s}px;height:${p.s}px;--pr:${p.rot}deg;animation-delay:${p.d}ms">${buildPawSvg(color)}</span>`
    )
    .join("")}</div>`;
}

function buildAwningBars(entering: boolean): string {
  const topLeft = entering ? "LA SOLEIL · SECRET MODE" : "LA SOLEIL · HOME";
  const topRight = entering ? "♡ NYA~ NO TRACE ♡" : "♪ PAWPRINTS CLEANED ♪";
  const botLeft = entering ? "FORBIDDEN PATISSERIE" : "YOONSPACE BROWSER";
  const botRight = entering ? "EPHEMERAL SESSION" : "WELCOME BACK";
  return `
    <div class="nkp-bar nkp-bar-top" aria-hidden="true">
      <span class="nkp-bar-txt">${topLeft}</span>
      <span class="nkp-bar-center">${buildPawSvg("currentColor", "nkp-bar-paw")} <span>NEKOPARA</span> ${buildPawSvg("currentColor", "nkp-bar-paw")}</span>
      <span class="nkp-bar-txt">${topRight}</span>
      <div class="nkp-scallop nkp-scallop-top"></div>
    </div>
    <div class="nkp-bar nkp-bar-bot" aria-hidden="true">
      <div class="nkp-scallop nkp-scallop-bot"></div>
      <span class="nkp-bar-txt">${botLeft}</span>
      <span class="nkp-bar-dots">✦ &nbsp; ♥ &nbsp; ✦</span>
      <span class="nkp-bar-txt">${botRight}</span>
    </div>
  `;
}

// ============================================================================
// High-FPS <canvas> Layer: Sakura petals, floating pastel hearts, 4-point
// sparkles, and glossy burst pawprints
// ============================================================================

type ParticleKind = "heart" | "petal" | "sparkle" | "paw";

interface NekoParticle {
  kind: ParticleKind;
  x0: number;
  y0: number;
  vx: number;
  vy: number;
  size: number;
  rot0: number;
  vRot: number;
  delay: number;
  life: number;
  color: string;
  sway: number;
}

function createNekoCanvasFx(
  canvas: HTMLCanvasElement,
  w: number,
  h: number,
  entering: boolean,
  seed: number
): (t: number) => void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};

  const rng = mulberry32(seed);
  const rr = (min: number, max: number) => min + rng() * (max - min);
  const cx = w / 2;
  const cy = h / 2 - h * 0.03;

  const palette = entering
    ? ["#ffd6e8", "#ff85b8", "#e9d5ff", "#c084fc", "#fde68a", "#ffffff"]
    : ["#ffe4d4", "#ff9a62", "#ffb3c6", "#fde68a", "#ffd6e8", "#ffffff"];

  const particles: NekoParticle[] = [];

  // 1. Crest pop-in burst (hearts, sparkles & petals bursting around the kitty badge)
  const popDelay = entering ? 240 : 210;
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2 + rr(-0.18, 0.18);
    const speed = rr(180, 480);
    const kinds: ParticleKind[] = ["heart", "sparkle", "petal", "sparkle"];
    particles.push({
      kind: kinds[i % kinds.length],
      x0: cx + Math.cos(a) * rr(50, 100),
      y0: cy + Math.sin(a) * rr(50, 100),
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed - rr(20, 80),
      size: rr(8, 17),
      rot0: rr(0, Math.PI * 2),
      vRot: rr(-3.2, 3.2),
      delay: popDelay + rr(0, 120),
      life: rr(560, 860),
      color: palette[i % palette.length],
      sway: rr(14, 34),
    });
  }

  // 2. Curtain-open / Iris-wipe celebratory shower (sakura petals, hearts, mini paws!)
  const openDelay = entering ? 840 : 690;
  for (let i = 0; i < 38; i++) {
    const a = rr(0, Math.PI * 2);
    const speed = rr(220, 680);
    const rKind = rng();
    const kind: ParticleKind =
      rKind < 0.34 ? "petal" : rKind < 0.62 ? "heart" : rKind < 0.86 ? "sparkle" : "paw";
    particles.push({
      kind,
      x0: cx + rr(-w * 0.24, w * 0.24),
      y0: cy + rr(-h * 0.22, h * 0.22),
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed - rr(30, 110),
      size: kind === "paw" ? rr(12, 18) : rr(7, 16),
      rot0: rr(0, Math.PI * 2),
      vRot: rr(-4, 4),
      delay: openDelay + rr(0, 140),
      life: rr(460, 720),
      color: palette[i % palette.length],
      sway: rr(18, 42),
    });
  }

  const drawHeart = (s: number) => {
    ctx.beginPath();
    ctx.moveTo(0, s * 0.32);
    ctx.bezierCurveTo(-s * 0.55, -s * 0.2, -s * 0.95, s * 0.28, 0, s * 0.95);
    ctx.bezierCurveTo(s * 0.95, s * 0.28, s * 0.55, -s * 0.2, 0, s * 0.32);
    ctx.fill();
  };

  const drawPetal = (s: number) => {
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.85);
    ctx.bezierCurveTo(s * 0.72, -s * 0.5, s * 0.65, s * 0.45, 0, s * 0.9);
    ctx.bezierCurveTo(-s * 0.65, s * 0.45, -s * 0.72, -s * 0.5, 0, -s * 0.85);
    ctx.fill();
  };

  const drawSparkle = (s: number) => {
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const b = a + Math.PI / 4;
      const ox = Math.cos(a) * s;
      const oy = Math.sin(a) * s;
      const ix = Math.cos(b) * s * 0.26;
      const iy = Math.sin(b) * s * 0.26;
      if (i === 0) ctx.moveTo(ox, oy);
      else ctx.lineTo(ox, oy);
      ctx.lineTo(ix, iy);
    }
    ctx.closePath();
    ctx.fill();
  };

  const drawMiniPaw = (s: number) => {
    ctx.beginPath();
    ctx.ellipse(0, s * 0.22, s * 0.46, s * 0.36, 0, 0, Math.PI * 2);
    ctx.fill();
    const toes: Array<[number, number]> = [
      [-0.46, -0.18],
      [-0.18, -0.44],
      [0.18, -0.44],
      [0.46, -0.18],
    ];
    for (const [tx, ty] of toes) {
      ctx.beginPath();
      ctx.arc(tx * s, ty * s, s * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  return (t: number) => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const drag = 2.6;
    const gravity = 155;

    for (const p of particles) {
      const age = t - p.delay;
      if (age <= 0 || age >= p.life) continue;
      const dt = age / 1000;
      const norm = age / p.life;
      const factor = (1 - Math.exp(-drag * dt)) / drag;
      const x = p.x0 + p.vx * factor + Math.sin(dt * 6 + p.rot0) * p.sway * norm;
      const y = p.y0 + p.vy * factor + 0.5 * gravity * dt * dt;

      const fadeIn = clamp01(norm / 0.16);
      const fadeOut = norm > 0.62 ? 1 - (norm - 0.62) / 0.38 : 1;
      const scale = (0.55 + easeOutCubic(clamp01(norm / 0.25)) * 0.55) * (1 - norm * 0.22);

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(p.rot0 + p.vRot * dt);
      ctx.scale(scale, scale);
      ctx.globalAlpha = fadeIn * fadeOut * 0.92;
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = p.kind === "sparkle" ? 10 : 6;

      if (p.kind === "heart") drawHeart(p.size);
      else if (p.kind === "petal") drawPetal(p.size);
      else if (p.kind === "sparkle") drawSparkle(p.size);
      else drawMiniPaw(p.size);

      ctx.restore();
    }
  };
}

function buildContent(uid: string, entering: boolean): string {
  const title = entering ? "FORBIDDEN MODE" : "WELCOME BACK";
  const sub = entering
    ? "♡ ひみつのじかん &nbsp;·&nbsp; NYA~ NO HISTORY SAVED ♡"
    : "♪ またね &nbsp;·&nbsp; ALL PAWPRINTS SWEPT CLEAN ♪";

  const ribbon = `
    <div class="nkp-ribbon">
      <div class="nkp-ribbon-tail nkp-tail-l"></div>
      <div class="nkp-ribbon-tail nkp-tail-r"></div>
      <div class="nkp-ribbon-body">
        <span class="nkp-ribbon-paw">${buildPawSvg("currentColor")}</span>
        <div class="nkp-ribbon-text">
          <div class="nkp-ribbon-title">${title}</div>
          <div class="nkp-ribbon-sub">${sub}</div>
        </div>
        <span class="nkp-ribbon-paw">${buildPawSvg("currentColor")}</span>
      </div>
    </div>
  `;

  if (entering) {
    return `
      <div class="nkp-curtain nkp-curtain-l">
        <div class="nkp-curtain-stripes"></div>
        <div class="nkp-curtain-dots"></div>
        <div class="nkp-curtain-lace nkp-lace-r"></div>
      </div>
      <div class="nkp-curtain nkp-curtain-r">
        <div class="nkp-curtain-stripes"></div>
        <div class="nkp-curtain-dots"></div>
        <div class="nkp-curtain-lace nkp-lace-l"></div>
      </div>
      <div class="nkp-glow-flash"></div>
      ${buildPawTrail(true)}
      <div class="nkp-center">
        <div class="nkp-crest">${buildNekoCrest(uid, true)}</div>
        ${ribbon}
      </div>
      <canvas class="nkp-fx-canvas" aria-hidden="true"></canvas>
      ${buildAwningBars(true)}
    `;
  }

  return `
    <div class="nkp-iris">
      <div class="nkp-curtain nkp-curtain-l">
        <div class="nkp-curtain-stripes"></div>
        <div class="nkp-curtain-dots"></div>
        <div class="nkp-curtain-lace nkp-lace-r"></div>
      </div>
      <div class="nkp-curtain nkp-curtain-r">
        <div class="nkp-curtain-stripes"></div>
        <div class="nkp-curtain-dots"></div>
        <div class="nkp-curtain-lace nkp-lace-l"></div>
      </div>
      ${buildPawTrail(false)}
      <div class="nkp-center">
        <div class="nkp-crest">${buildNekoCrest(uid, false)}</div>
        ${ribbon}
      </div>
    </div>
    <div class="nkp-iris-ring"></div>
    <div class="nkp-iris-ring nkp-iris-ring-2"></div>
    <div class="nkp-glow-flash"></div>
    <canvas class="nkp-fx-canvas" aria-hidden="true"></canvas>
    ${buildAwningBars(false)}
  `;
}

export interface NekoparaTransitionRoot extends HTMLDivElement {
  __seekFx?: (elapsedMs: number) => void;
}

export interface NekoparaTransitionOptions {
  skipAnimation?: boolean;
}

/**
 * Plays the Nekopara / patisserie visual-novel style enter/exit transition.
 * `onMidpoint` fires while the screen is fully covered so the underlying UI
 * swaps invisibly. Resolves once the overlay is removed.
 */
export function playNekoparaTransition(
  entering: boolean,
  onMidpoint: () => void,
  options?: NekoparaTransitionOptions
): Promise<void> {
  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (reduceMotion || options?.skipAnimation) {
    onMidpoint();
    return Promise.resolve();
  }

  clearActive();
  document.getElementById("fbd-transition-root")?.remove();
  document.getElementById("nkp-transition-root")?.remove();

  const w = window.innerWidth;
  const h = window.innerHeight;
  const uid = `${entering ? "ne" : "nx"}${Date.now().toString(36)}`;

  const root = document.createElement("div") as NekoparaTransitionRoot;
  root.id = "nkp-transition-root";
  root.className = `nkp-root ${entering ? "nkp-enter" : "nkp-exit"}`;
  root.setAttribute("aria-hidden", "true");
  root.style.setProperty("--nkp-diag", `${Math.hypot(w, h).toFixed(1)}px`);
  root.innerHTML = buildContent(uid, entering);
  document.body.appendChild(root);

  const canvas = root.querySelector(".nkp-fx-canvas") as HTMLCanvasElement | null;
  const renderFx = canvas
    ? createNekoCanvasFx(canvas, w, h, entering, (Date.now() ^ (entering ? 0x2e40 : 0xcafe)) >>> 0)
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
        console.error("[YoonSpace] Nekopara transition midpoint failed:", e);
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
