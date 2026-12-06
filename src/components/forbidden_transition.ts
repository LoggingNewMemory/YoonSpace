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

// Forbidden Mode anime-style transitions (Judgement Cut Edition).
//
// ENTER  "Domain Expansion — Judgement Cut" (禁):
//   0ms    pitch void + cinema telemetry bars + live 24fps cut counter
//   30ms   opening twin cross-slashes rip open the darkness to ignite the seal
//   70ms   3D perspective arcane ring + ornate magic circle + 4 diagonal spectral
//          seal chains locking in from the corners + 8 orbiting ofuda + canvas
//          converging energy filaments
//   390ms  giant 禁 stamps with outline echo, dual shockwaves, anamorphic lens flare,
//          tapered Black Flash ink-lightning, sumi-e splatter, ドンッ!! manga SFX
//   520ms  tilted FORBIDDEN MODE title band slashes open
//   615ms  6-hit Judgement Cut katana barrage weaves hovering glowing blade scars
//          across 禁 with curved crescent wakes & micro-sparks
//   875ms  8-ray chromatic unsheathe star-glint on the cut origin
//   930ms  final reality cleave shatters all 6 blade scars + curved brush wake +
//          ザンッ!! manga SFX + tapered Black Flash #2
//   1040ms midpoint swap underneath -> Forbidden Mode home
//   1075ms hit-stop shear -> sliced stage (circle, 禁, chains, ofuda, band) flings
//          apart along glowing plasma cut-edges with 72 trailing sparks & petals
//
// EXIT   "Barrier Release — Memory Purge" (解):
//   0ms    two diagonal shutters slam shut + ember seam + telemetry bars
//   205ms  cracked seal + 3D ember ring + 4 taut spectral chains + 禁
//   470ms  禁 violently RGB-glitches into blazing 解 with outline echo + SEAL RELEASED
//   535ms  3-hit golden-ember katana cross-slash carves across the overcharging seal
//   660ms  4 chains snap & recoil to the corners + 砕ッ!! manga SFX + solar Black Flash
//          + dual shockwaves + 28 crystal shards + 6 burning ofuda + canvas sparks
//   720ms  midpoint swap underneath -> normal YoonSpace home
//   740ms  dual-ring ember/gold circular iris opens cleanly back to YoonSpace.

const ENTER_MIDPOINT_MS = 1040;
const ENTER_TOTAL_MS = 1680;
const EXIT_MIDPOINT_MS = 720;
const EXIT_TOTAL_MS = 1460;

// Halves/panels overscan the viewport so screen shake never exposes the edges.
const OVERSCAN = 24;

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

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function r1(min: number, max: number): string {
  return rand(min, max).toFixed(1);
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function easeOutCubic(t: number): number {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

function easeInExpo(t: number): number {
  const c = clamp01(t);
  return c === 0 ? 0 : Math.pow(2, 10 * (c - 1));
}

function buildTicks(): string {
  let out = "";
  const count = 48;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const major = i % 4 === 0;
    const rIn = major ? 166 : 180;
    const rOut = 188;
    out += `<line x1="${(200 + Math.cos(a) * rIn).toFixed(1)}" y1="${(200 + Math.sin(a) * rIn).toFixed(1)}" x2="${(200 + Math.cos(a) * rOut).toFixed(1)}" y2="${(200 + Math.sin(a) * rOut).toFixed(1)}" stroke-width="${major ? 2.2 : 1}" />`;
  }
  return out;
}

function buildHexNodes(): string {
  let out = "";
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 - Math.PI / 2;
    const cx = 200 + Math.cos(a) * 138;
    const cy = 200 + Math.sin(a) * 138;
    const d = 6.5;
    out += `<polygon class="fbd-node" points="${cx.toFixed(1)},${(cy - d).toFixed(1)} ${(cx + d).toFixed(1)},${cy.toFixed(1)} ${cx.toFixed(1)},${(cy + d).toFixed(1)} ${(cx - d).toFixed(1)},${cy.toFixed(1)}" fill="currentColor" stroke="none" />`;
    out += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="12" stroke-width="0.9" opacity="0.55" />`;
  }
  return out;
}

function buildCracks(uid: string): string {
  let out = "";
  const count = 10;
  for (let i = 0; i < count; i++) {
    const base = (i / count) * Math.PI * 2 + rand(-0.24, 0.24);
    const pts: string[] = ["200,200"];
    let r = 0;
    let a = base;
    while (r < 204) {
      r += rand(20, 42);
      a += rand(-0.36, 0.36);
      pts.push(`${(200 + Math.cos(a) * r).toFixed(1)},${(200 + Math.sin(a) * r).toFixed(1)}`);
    }
    if (i % 2 === 0 && pts.length > 3) {
      const forkPt = pts[2].split(",").map(Number);
      const fa = a + (Math.random() < 0.5 ? 0.65 : -0.65);
      const fx = forkPt[0] + Math.cos(fa) * rand(28, 52);
      const fy = forkPt[1] + Math.sin(fa) * rand(28, 52);
      out += `<polyline class="fbd-crack fbd-crack-branch" style="animation-delay:${310 + i * 20}ms" points="${forkPt[0].toFixed(1)},${forkPt[1].toFixed(1)} ${fx.toFixed(1)},${fy.toFixed(1)}" pathLength="1" />`;
    }
    out += `<polyline class="fbd-crack" style="animation-delay:${265 + i * 22}ms" points="${pts.join(" ")}" pathLength="1" />`;
  }
  return `<g class="fbd-cracks" filter="url(#fbd-glow-${uid})">${out}</g>`;
}

function buildLightningPaths(count: number, delays: number[]): string {
  let out = "";
  for (let i = 0; i < count; i++) {
    const startA = (i / count) * Math.PI * 2 + rand(-0.28, 0.28);
    const rStart = rand(54, 105);
    const rEnd = rand(215, 315);
    const steps = 6;
    const pts: string[] = [];
    for (let s = 0; s <= steps; s++) {
      const frac = s / steps;
      const r = rStart + (rEnd - rStart) * frac;
      const jitter = s === 0 ? 0 : rand(-0.18, 0.18);
      const a = startA + jitter;
      pts.push(`${(320 + Math.cos(a) * r).toFixed(1)},${(320 + Math.sin(a) * r).toFixed(1)}`);
    }
    const delay = delays[i % delays.length];
    const width = rand(1.4, 2.8).toFixed(1);
    out += `<polyline class="fbd-bolt" points="${pts.join(" ")}" stroke-width="${width}" style="animation-delay:${delay}ms" />`;
    if (i % 2 === 0) {
      const mid = pts[3].split(",").map(Number);
      const ba = startA + (Math.random() < 0.5 ? 0.55 : -0.55);
      const b1x = mid[0] + Math.cos(ba) * rand(28, 46);
      const b1y = mid[1] + Math.sin(ba) * rand(28, 46);
      const b2x = b1x + Math.cos(ba + rand(-0.4, 0.4)) * rand(24, 42);
      const b2y = b1y + Math.sin(ba + rand(-0.4, 0.4)) * rand(24, 42);
      out += `<polyline class="fbd-bolt fbd-bolt-sub" points="${mid[0].toFixed(1)},${mid[1].toFixed(1)} ${b1x.toFixed(1)},${b1y.toFixed(1)} ${b2x.toFixed(1)},${b2y.toFixed(1)}" style="animation-delay:${delay + 18}ms" />`;
    }
  }
  return out;
}

function lightningSvg(uid: string, paths: string): string {
  return `
    <div class="fbd-lightning" aria-hidden="true">
      <svg viewBox="0 0 640 640" fill="none">
        <defs>
          <filter id="fbd-bolt-glow-${uid}" x="-25%" y="-25%" width="150%" height="150%">
            <feGaussianBlur stdDeviation="3.2" result="g" />
            <feMerge><feMergeNode in="g" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
        </defs>
        <g filter="url(#fbd-bolt-glow-${uid})">${paths}</g>
      </svg>
    </div>
  `;
}

function buildOfuda(entering: boolean): string {
  const glyphs = entering
    ? ["封", "禁", "断", "無", "零", "遮", "秘", "影"]
    : ["解", "滅", "放", "消", "浄", "還"];
  const count = glyphs.length;
  let out = "";
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + (entering ? -0.35 : 0.25);
    const orbitR = entering ? rand(33, 41) : rand(28, 36);
    const startR = entering ? orbitR + rand(22, 34) : orbitR;
    const endR = entering ? orbitR : orbitR + rand(34, 52);
    const sx = (Math.cos(a) * startR).toFixed(1);
    const sy = (Math.sin(a) * startR).toFixed(1);
    const ex = (Math.cos(a) * endR).toFixed(1);
    const ey = (Math.sin(a) * endR).toFixed(1);
    const tilt = ((a * 180) / Math.PI + 90 + rand(-14, 14)).toFixed(1);
    const spin = (Number(tilt) + rand(-110, 110)).toFixed(1);
    const delay = entering ? (170 + i * 24).toFixed(0) : (645 + i * 20).toFixed(0);
    out += `<span class="fbd-ofuda" style="--sx:${sx}vmin;--sy:${sy}vmin;--ex:${ex}vmin;--ey:${ey}vmin;--r0:${tilt}deg;--r1:${spin}deg;animation-delay:${delay}ms"><i class="fbd-ofuda-k">${glyphs[i]}</i><em class="fbd-ofuda-s">封印</em></span>`;
  }
  return `<div class="fbd-ofuda-ring" aria-hidden="true">${out}</div>`;
}

function buildPerspectiveRing(): string {
  return `
    <div class="fbd-floor-wrap" aria-hidden="true">
      <div class="fbd-floor-ring">
        <svg viewBox="0 0 400 400" fill="none" stroke="currentColor">
          <circle cx="200" cy="200" r="190" stroke-width="1.6" stroke-dasharray="14 8 4 8" opacity="0.65" />
          <circle cx="200" cy="200" r="162" stroke-width="1" stroke-dasharray="4 6" opacity="0.45" />
          <circle cx="200" cy="200" r="126" stroke-width="2" stroke-dasharray="32 14" opacity="0.55" />
          <polygon points="200,24 352,288 48,288" stroke-width="0.9" opacity="0.35" />
          <polygon points="200,376 48,112 352,112" stroke-width="0.9" opacity="0.35" />
        </svg>
      </div>
    </div>
  `;
}

function magicCircle(uid: string, ticks: string, nodes: string, extra = ""): string {
  return `
    <svg viewBox="0 0 400 400" fill="none" aria-hidden="true">
      <defs>
        <path id="fbd-rune-path-${uid}" d="M200,200 m-154,0 a154,154 0 1,1 308,0 a154,154 0 1,1 -308,0" />
        <filter id="fbd-glow-${uid}" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="2.4" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>
      <g filter="url(#fbd-glow-${uid})" stroke="currentColor">
        <g class="fbd-rot-cw">
          <circle class="fbd-draw" cx="200" cy="200" r="196" stroke-width="1" stroke-dasharray="18 10 3 10" opacity="0.55" pathLength="1" />
          <circle class="fbd-draw" cx="200" cy="200" r="190" stroke-width="2.4" pathLength="1" />
          <circle class="fbd-draw fbd-d1" cx="200" cy="200" r="174" stroke-width="1" pathLength="1" />
          <g class="fbd-ticks">${ticks}</g>
        </g>
        <g class="fbd-rot-ccw">
          <text class="fbd-runes" fill="currentColor" stroke="none" font-size="12" letter-spacing="3.2">
            <textPath href="#fbd-rune-path-${uid}">禁 ✦ NO TRACE ✦ 断 ✦ NO HISTORY ✦ 禁 ✦ NO COOKIES ✦ 断 ✦ NOTHING REMAINS ✦ 禁 ✦ NO TRACE ✦ 断 ✦ NO HISTORY ✦ 禁 ✦</textPath>
          </text>
          <circle cx="200" cy="200" r="118" stroke-width="1" stroke-dasharray="6 10" opacity="0.5" />
        </g>
        <g class="fbd-rot-slow">
          <polygon class="fbd-draw fbd-d2" points="200,62 319.5,269 80.5,269" stroke-width="1.8" pathLength="1" />
          <polygon class="fbd-draw fbd-d2" points="200,338 80.5,131 319.5,131" stroke-width="1.8" pathLength="1" />
          <circle class="fbd-draw fbd-d3" cx="200" cy="200" r="138" stroke-width="1.4" pathLength="1" />
          <circle class="fbd-draw fbd-d3" cx="200" cy="200" r="98" stroke-width="1.1" pathLength="1" />
          <circle class="fbd-draw fbd-d3" cx="200" cy="200" r="88" stroke-width="0.7" opacity="0.5" pathLength="1" />
          ${nodes}
        </g>
      </g>
      ${extra}
    </svg>
  `;
}

function buildMotes(count: number): string {
  let out = "";
  for (let i = 0; i < count; i++) {
    const size = r1(2, 5.2);
    out += `<span class="fbd-mote" style="left:${r1(4, 96)}%;top:${r1(20, 98)}%;width:${size}px;height:${size}px;--drift:${rand(-55, 55).toFixed(0)}px;--rise:${(-rand(100, 280)).toFixed(0)}px;animation-delay:${rand(50, 560).toFixed(0)}ms;animation-duration:${rand(900, 1450).toFixed(0)}ms"></span>`;
  }
  return out;
}

function buildPetals(count: number, entering: boolean): string {
  let out = "";
  for (let i = 0; i < count; i++) {
    const size = r1(6, 13);
    const baseDelay = entering ? 1040 : 690;
    const x = r1(8, 92);
    const y = r1(24, 76);
    const dx = rand(-190, 190).toFixed(0);
    const dy = rand(-180, 170).toFixed(0);
    const rot = rand(-420, 420).toFixed(0);
    out += `<span class="fbd-petal" style="left:${x}%;top:${y}%;width:${size}px;height:${(Number(size) * 1.45).toFixed(1)}px;--dx:${dx}px;--dy:${dy}px;--rot:${rot}deg;animation-delay:${(baseDelay + rand(0, 150)).toFixed(0)}ms"></span>`;
  }
  return out;
}

function buildShards(count: number, w: number, h: number): string {
  const vmin = Math.min(w, h);
  const vmax = Math.max(w, h);
  let out = "";
  for (let i = 0; i < count; i++) {
    const a = rand(0, Math.PI * 2);
    const r0 = rand(0, vmin * 0.24);
    const size = rand(22, 86);
    const dist = rand(vmax * 0.36, vmax * 0.72);
    const poly =
      Math.random() < 0.5
        ? `polygon(${r1(0, 30)}% ${r1(0, 30)}%, ${r1(70, 100)}% ${r1(10, 50)}%, ${r1(20, 80)}% ${r1(75, 100)}%)`
        : `polygon(${r1(0, 25)}% ${r1(0, 25)}%, ${r1(65, 100)}% ${r1(0, 30)}%, ${r1(75, 100)}% ${r1(70, 100)}%, ${r1(0, 35)}% ${r1(65, 100)}%)`;
    const variant = i % 4 === 0 ? " fbd-shard-gold" : i % 3 === 0 ? " fbd-shard-hot" : "";
    out += `<span class="fbd-shard${variant}" style="left:calc(50% + ${(Math.cos(a) * r0).toFixed(1)}px);top:calc(50% + ${(Math.sin(a) * r0).toFixed(1)}px);width:${size.toFixed(1)}px;height:${(size * rand(0.58, 1.25)).toFixed(1)}px;clip-path:${poly};--dx:${(Math.cos(a) * dist).toFixed(1)}px;--dy:${(Math.sin(a) * dist).toFixed(1)}px;--rot:${rand(-720, 720).toFixed(0)}deg;animation-delay:${(660 + rand(0, 65)).toFixed(0)}ms"></span>`;
  }
  return out;
}

function buildBrackets(): string {
  return `
    <div class="fbd-brackets" aria-hidden="true">
      <span class="fbd-brk fbd-brk-tl"></span>
      <span class="fbd-brk fbd-brk-tr"></span>
      <span class="fbd-brk fbd-brk-bl"></span>
      <span class="fbd-brk fbd-brk-br"></span>
    </div>
  `;
}

function buildCinemaBars(entering: boolean): string {
  const topLeft = entering ? "DOMAIN // 禁断領域" : "RELEASE // 結界解除";
  const topMid = entering ? "PARTITION: EPHEMERAL-RAM" : "PURGE: 0xDEAD → 0x0000";
  const botLeft = entering ? "YOONSHIELD: ARMED" : "COOKIES & CACHE: WIPED";
  const botRight = entering ? "SEAL 禁-01" : "SEAL 解-01";
  return `
    <div class="fbd-bar fbd-bar-top" aria-hidden="true">
      <span class="fbd-bar-txt"><b class="fbd-rec">●</b> ${topLeft}</span>
      <span class="fbd-bar-txt fbd-bar-mid">${topMid}</span>
      <span class="fbd-bar-txt fbd-bar-tc" data-fbd-tc>CUT 01 · 00:00</span>
    </div>
    <div class="fbd-bar fbd-bar-bot" aria-hidden="true">
      <span class="fbd-bar-txt">${botLeft}</span>
      <span class="fbd-bar-meter"><i></i></span>
      <span class="fbd-bar-txt">${botRight}</span>
    </div>
  `;
}

// ============================================================================
// High-FPS Sakuga <canvas> Layer (Judgement Cut Katana Flurry + hovering scars,
// tapered Black Flash ink-lightning, converging energy filaments, sumi-e ink
// splatter, curved katana brush wakes & 72 trailing physics sparks)
// ============================================================================

interface Filament {
  angle: number;
  curve: number;
  r0: number;
  width: number;
  color: string;
  delay: number;
}

interface FlashBolt {
  pts: Array<[number, number]>;
  sub?: Array<[number, number]>;
  thickness: number;
}

interface InkDrop {
  angle: number;
  dist: number;
  len: number;
  rad: number;
  isHot: boolean;
}

interface PhysSpark {
  x0: number;
  y0: number;
  vx: number;
  vy: number;
  len: number;
  delay: number;
  life: number;
  color: string;
}

interface KatanaCut {
  ox: number; // offset from center (fraction of w)
  oy: number; // offset from center (fraction of h)
  deg: number;
  dir: 1 | -1; // 1 = left->right, -1 = right->left
  start: number;
  sweepDur: number;
  scarEnd: number; // when lingering reality-scar shatters/fades
  thick: number;
  curveBow: number; // slight crescent arc height in px
  cStart: string;
  cEnd: string;
  glow: string;
}

function createCanvasFx(
  canvas: HTMLCanvasElement,
  w: number,
  h: number,
  angle: number,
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
  const cy = h / 2;
  const vmin = Math.min(w, h);
  const vmax = Math.max(w, h);

  // Katana slash barrage specs (Judgement Cut lattice!)
  const enterCuts: KatanaCut[] = [
    // Opening twin cross-slashes that rip open the dark void (replaces eye!)
    { ox: -0.02, oy: 0.01, deg: -24, dir: 1, start: 28, sweepDur: 105, scarEnd: 340, thick: 12, curveBow: -22, cStart: "#22d3ee", cEnd: "#a855f7", glow: "#c084fc" },
    { ox: 0.02, oy: -0.02, deg: 26, dir: -1, start: 82, sweepDur: 105, scarEnd: 360, thick: 13, curveBow: 24, cStart: "#ff2bd6", cEnd: "#c084fc", glow: "#ff2bd6" },
    // 6-hit rapid-fire Judgement Cut barrage crisscrossing 禁 before the final cleave
    { ox: 0.0, oy: -0.09, deg: 29, dir: -1, start: 605, sweepDur: 95, scarEnd: 995, thick: 10, curveBow: 18, cStart: "#22d3ee", cEnd: "#c084fc", glow: "#22d3ee" },
    { ox: -0.04, oy: 0.09, deg: -33, dir: 1, start: 650, sweepDur: 90, scarEnd: 995, thick: 11, curveBow: -20, cStart: "#ff2bd6", cEnd: "#a855f7", glow: "#ff2bd6" },
    { ox: 0.11, oy: -0.01, deg: 58, dir: -1, start: 692, sweepDur: 88, scarEnd: 995, thick: 9.5, curveBow: 16, cStart: "#c084fc", cEnd: "#22d3ee", glow: "#c084fc" },
    { ox: -0.1, oy: -0.02, deg: -54, dir: 1, start: 732, sweepDur: 88, scarEnd: 995, thick: 10.5, curveBow: -16, cStart: "#a855f7", cEnd: "#ff2bd6", glow: "#a855f7" },
    { ox: 0.01, oy: -0.14, deg: 5, dir: 1, start: 772, sweepDur: 86, scarEnd: 995, thick: 9, curveBow: -12, cStart: "#e9d5ff", cEnd: "#22d3ee", glow: "#c084fc" },
    { ox: 0.0, oy: 0.0, deg: 15, dir: -1, start: 812, sweepDur: 100, scarEnd: 1005, thick: 14, curveBow: 22, cStart: "#22d3ee", cEnd: "#ff2bd6", glow: "#ff2bd6" },
  ];

  const exitCuts: KatanaCut[] = [
    // 3 blazing golden-ember slashes carving across the cracking seal right before shatter
    { ox: -0.02, oy: -0.04, deg: 32, dir: -1, start: 530, sweepDur: 85, scarEnd: 695, thick: 11, curveBow: 18, cStart: "#fde68a", cEnd: "#f85e2a", glow: "#f85e2a" },
    { ox: 0.03, oy: 0.05, deg: -36, dir: 1, start: 572, sweepDur: 85, scarEnd: 695, thick: 12, curveBow: -20, cStart: "#ff9a62", cEnd: "#fde68a", glow: "#fde68a" },
    { ox: 0.0, oy: 0.0, deg: 11, dir: -1, start: 612, sweepDur: 82, scarEnd: 705, thick: 13.5, curveBow: 15, cStart: "#f85e2a", cEnd: "#ffffff", glow: "#ff9a62" },
  ];

  // 1. Converging / surging spiral energy filaments
  const filaments: Filament[] = [];
  const fPalette = entering
    ? ["#c084fc", "#e9d5ff", "#ff2bd6", "#22d3ee"]
    : ["#ff9a62", "#fde68a", "#f85e2a", "#c084fc"];
  for (let i = 0; i < 28; i++) {
    filaments.push({
      angle: (i / 28) * Math.PI * 2 + rr(-0.14, 0.14),
      curve: (i % 2 === 0 ? 1 : -1) * rr(0.35, 0.9),
      r0: rr(vmax * 0.36, vmax * 0.62),
      width: rr(1.1, 2.8),
      color: fPalette[i % fPalette.length],
      delay: rr(0, 120),
    });
  }

  // 2. Jagged tapered Black Flash lightning bolts
  const makeBoltCluster = (count: number, rMin: number, rMax: number): FlashBolt[] => {
    const out: FlashBolt[] = [];
    for (let i = 0; i < count; i++) {
      const baseA = (i / count) * Math.PI * 2 + rr(-0.22, 0.22);
      const pts: Array<[number, number]> = [];
      const segs = 7;
      for (let s = 0; s <= segs; s++) {
        const f = s / segs;
        const r = rMin + (rMax - rMin) * f;
        const jitter = s === 0 ? 0 : rr(-0.22, 0.22);
        pts.push([cx + Math.cos(baseA + jitter) * r, cy + Math.sin(baseA + jitter) * r]);
      }
      let sub: Array<[number, number]> | undefined;
      if (i % 2 === 0) {
        const [mx, my] = pts[3];
        const ba = baseA + (rng() < 0.5 ? 0.65 : -0.65);
        const p1: [number, number] = [mx + Math.cos(ba) * rr(42, 78), my + Math.sin(ba) * rr(42, 78)];
        const p2: [number, number] = [
          p1[0] + Math.cos(ba + rr(-0.45, 0.45)) * rr(35, 70),
          p1[1] + Math.sin(ba + rr(-0.45, 0.45)) * rr(35, 70),
        ];
        sub = [[mx, my], p1, p2];
      }
      out.push({ pts, sub, thickness: rr(4.5, 8.5) });
    }
    return out;
  };
  const boltsA = makeBoltCluster(10, vmin * 0.08, vmax * 0.46);
  const boltsB = makeBoltCluster(9, vmin * 0.06, vmax * 0.52);

  // 3. Sumi-e ink splatter droplets
  const drops: InkDrop[] = [];
  for (let i = 0; i < 36; i++) {
    drops.push({
      angle: rr(0, Math.PI * 2),
      dist: rr(vmin * 0.2, vmax * 0.48),
      len: rr(14, 48),
      rad: rr(2.2, 6.2),
      isHot: i % 3 === 0,
    });
  }

  // 4. Trailing physics sparks (both flurry micro-sparks & main cleave/shatter burst!)
  const sparks: PhysSpark[] = [];
  const sPalette = entering
    ? ["#ffffff", "#e9d5ff", "#c084fc", "#22d3ee", "#ff2bd6"]
    : ["#ffffff", "#fde68a", "#ff9a62", "#f85e2a", "#c084fc"];

  const cutsList = entering ? enterCuts : exitCuts;
  // Micro-sparks emitted along each flurry cut!
  for (const cut of cutsList) {
    const rad = (cut.deg * Math.PI) / 180;
    const scx = cx + cut.ox * w;
    const scy = cy + cut.oy * h;
    for (let k = 0; k < 6; k++) {
      const along = rr(-0.28, 0.28) * vmax;
      const side = rng() < 0.5 ? -1 : 1;
      const theta = rad + side * (Math.PI / 2) + rr(-0.85, 0.85);
      const speed = rr(220, 620);
      sparks.push({
        x0: scx + Math.cos(rad) * along,
        y0: scy + Math.sin(rad) * along,
        vx: Math.cos(theta) * speed,
        vy: Math.sin(theta) * speed,
        len: rr(8, 22),
        delay: cut.start + rr(20, cut.sweepDur),
        life: rr(180, 320),
        color: k % 2 === 0 ? "#ffffff" : cut.cStart,
      });
    }
  }

  // Main cleave / shatter spark storm (72 sparks)
  for (let i = 0; i < 72; i++) {
    if (entering) {
      const along = rr(-0.52, 0.52) * w;
      const x0 = cx + Math.cos(angle) * along;
      const y0 = cy + Math.sin(angle) * along;
      const side = rng() < 0.5 ? -1 : 1;
      const theta = angle + side * (Math.PI / 2) + rr(-0.95, 0.95);
      const speed = rr(340, 1240);
      sparks.push({
        x0,
        y0,
        vx: Math.cos(theta) * speed,
        vy: Math.sin(theta) * speed,
        len: rr(14, 44),
        delay: 935 + rr(0, 165),
        life: rr(360, 620),
        color: sPalette[i % sPalette.length],
      });
    } else {
      const theta = rr(0, Math.PI * 2);
      const r0 = rr(0, vmin * 0.14);
      const speed = rr(380, 1280);
      sparks.push({
        x0: cx + Math.cos(theta) * r0,
        y0: cy + Math.sin(theta) * r0,
        vx: Math.cos(theta) * speed,
        vy: Math.sin(theta) * speed,
        len: rr(16, 44),
        delay: 660 + rr(0, 120),
        life: rr(380, 660),
        color: sPalette[i % sPalette.length],
      });
    }
  }

  const drawKatanaCut = (cut: KatanaCut, t: number, detonateAt: number) => {
    if (t < cut.start || t > cut.scarEnd) return;
    const age = t - cut.start;
    const halfLen = vmax * 0.84;
    const rad = (cut.deg * Math.PI) / 180;
    const scx = cx + cut.ox * w;
    const scy = cy + cut.oy * h;

    ctx.save();
    ctx.translate(scx, scy);
    ctx.rotate(rad);
    if (cut.dir === -1) ctx.scale(-1, 1);

    // Phase 1: Blinding crescent katana swipe racing across the screen
    if (age <= cut.sweepDur * 1.45) {
      const sp = clamp01(age / cut.sweepDur);
      const headX = -halfLen + halfLen * 2 * easeOutCubic(sp);
      const fadeP = age > cut.sweepDur ? 1 - (age - cut.sweepDur) / (cut.sweepDur * 0.45) : 1;
      const tailX = -halfLen + halfLen * 2 * Math.max(0, easeOutCubic(sp) - 0.85);
      const bow = cut.curveBow * (1 - sp * 0.3);
      const th = cut.thick * fadeP;

      ctx.globalAlpha = fadeP * 0.96;
      ctx.beginPath();
      ctx.moveTo(tailX, 0);
      ctx.quadraticCurveTo((tailX + headX) * 0.5, bow - th, headX, 0);
      ctx.quadraticCurveTo((tailX + headX) * 0.5, bow + th * 0.42, tailX, 0);
      const grad = ctx.createLinearGradient(tailX, 0, headX, 0);
      grad.addColorStop(0, "rgba(255,255,255,0)");
      grad.addColorStop(0.28, cut.cStart);
      grad.addColorStop(0.72, "#ffffff");
      grad.addColorStop(1, cut.cEnd);
      ctx.fillStyle = grad;
      ctx.shadowColor = cut.glow;
      ctx.shadowBlur = 18;
      ctx.fill();
    }

    // Phase 2: Lingering razor-thin "Judgement Cut" reality-scar suspended in air
    const scarP = clamp01((age - cut.sweepDur * 0.35) / 60);
    if (scarP > 0) {
      const isDetonating = t >= detonateAt && cut.scarEnd > detonateAt;
      const tailFade =
        t > cut.scarEnd - 75 ? clamp01((cut.scarEnd - t) / 75) : 1;
      const flashBoost = isDetonating ? 2.6 : 1;
      ctx.globalAlpha = scarP * tailFade * (isDetonating ? 1 : 0.72);
      ctx.strokeStyle = cut.glow;
      ctx.lineWidth = (isDetonating ? 5.5 : 2.8);
      ctx.shadowColor = cut.glow;
      ctx.shadowBlur = 12 * flashBoost;
      ctx.beginPath();
      ctx.moveTo(-halfLen, 0);
      ctx.quadraticCurveTo(0, cut.curveBow * 0.5, halfLen, 0);
      ctx.stroke();

      // Razor-sharp white inner scar line
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = isDetonating ? 2.4 : 1.05;
      ctx.stroke();
    }

    ctx.restore();
  };

  const drawTaperedPolyline = (pts: Array<[number, number]>, baseWidth: number) => {
    const segs = pts.length - 1;
    for (let i = 0; i < segs; i++) {
      const f = 1 - (i / segs) * 0.68;
      ctx.lineWidth = Math.max(0.8, baseWidth * f);
      ctx.beginPath();
      ctx.moveTo(pts[i][0], pts[i][1]);
      ctx.lineTo(pts[i + 1][0], pts[i + 1][1]);
      ctx.stroke();
    }
  };

  const drawBlackFlash = (
    cluster: FlashBolt[],
    alpha: number,
    outerGlow: string,
    midStroke: string
  ) => {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "miter";
    ctx.globalAlpha = alpha;
    for (const b of cluster) {
      ctx.strokeStyle = outerGlow;
      ctx.shadowColor = outerGlow;
      ctx.shadowBlur = 18;
      drawTaperedPolyline(b.pts, b.thickness * 2.5);
      if (b.sub) {
        drawTaperedPolyline(b.sub, b.thickness * 1.25);
      }
      ctx.shadowBlur = 0;
      ctx.strokeStyle = midStroke;
      drawTaperedPolyline(b.pts, b.thickness * 1.25);
      ctx.strokeStyle = "#04010a";
      drawTaperedPolyline(b.pts, Math.max(2, b.thickness * 0.62));
      if (b.sub) {
        drawTaperedPolyline(b.sub, Math.max(1.1, b.thickness * 0.34));
      }
    }
    ctx.restore();
  };

  const drawInkBurst = (tLocal: number, dur: number, rimColor: string, hotColor: string) => {
    if (tLocal < 0 || tLocal > dur) return;
    const p = tLocal / dur;
    const ep = easeOutCubic(p);
    const alpha = p < 0.2 ? 1 : 1 - (p - 0.2) / 0.8;
    ctx.save();
    ctx.globalAlpha = alpha * 0.92;
    for (const d of drops) {
      const r = d.dist * (0.18 + ep * 0.82);
      const x = cx + Math.cos(d.angle) * r;
      const y = cy + Math.sin(d.angle) * r;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(d.angle);
      const stretch = d.len * (1 - p * 0.45);
      ctx.beginPath();
      ctx.moveTo(stretch * 0.5, 0);
      ctx.quadraticCurveTo(0, d.rad, -stretch * 0.65, 0);
      ctx.quadraticCurveTo(0, -d.rad, stretch * 0.5, 0);
      ctx.fillStyle = d.isHot ? hotColor : "#070210";
      ctx.fill();
      ctx.lineWidth = 1.3;
      ctx.strokeStyle = d.isHot ? "#ffffff" : rimColor;
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  };

  return (t: number) => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    if (entering) {
      // A. Converging spiral energy filaments pulling into center (75ms -> 430ms)
      if (t >= 75 && t <= 450) {
        ctx.save();
        ctx.lineCap = "round";
        for (const f of filaments) {
          const lt = (t - (75 + f.delay * 0.7)) / 270;
          if (lt <= 0 || lt >= 1) continue;
          const head = 1 - easeInExpo(lt);
          const tail = 1 - easeInExpo(Math.max(0, lt - 0.26));
          const rHead = f.r0 * head;
          const rTail = f.r0 * tail;
          const aHead = f.angle + (1 - head) * f.curve;
          const aTail = f.angle + (1 - tail) * f.curve;
          const rMid = (rHead + rTail) * 0.5;
          const aMid = (aHead + aTail) * 0.5 + f.curve * 0.08;
          ctx.globalAlpha = Math.sin(lt * Math.PI) * 0.85;
          ctx.strokeStyle = f.color;
          ctx.lineWidth = f.width;
          ctx.shadowColor = f.color;
          ctx.shadowBlur = 10;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(aTail) * rTail, cy + Math.sin(aTail) * rTail);
          ctx.quadraticCurveTo(
            cx + Math.cos(aMid) * rMid,
            cy + Math.sin(aMid) * rMid,
            cx + Math.cos(aHead) * rHead,
            cy + Math.sin(aHead) * rHead
          );
          ctx.stroke();
        }
        ctx.restore();
      }

      // B. Tapered Black Flash #1 on 禁 stamp (385ms -> 545ms)
      if (t >= 385 && t <= 545) {
        const lt = t - 385;
        const flicker = lt < 48 ? 1 : lt < 76 ? 0.22 : lt < 120 ? 0.85 : 1 - (lt - 120) / 40;
        drawBlackFlash(boltsA, flicker, "rgba(255, 43, 214, 0.85)", "#f5ecff");
      }

      // C. Sumi-e ink splatter on 禁 stamp (390ms -> 780ms)
      drawInkBurst(t - 390, 390, "#c084fc", "#ff2bd6");

      // D. Opening twin slashes + 6-hit Judgement Cut katana barrage & hovering scars!
      for (const cut of enterCuts) {
        drawKatanaCut(cut, t, 930);
      }

      // E. Curved anime katana ink-arc wake during final main cleave (915ms -> 1140ms)
      if (t >= 915 && t <= 1140) {
        const p = (t - 915) / 225;
        const alpha = p < 0.25 ? p / 0.25 : 1 - (p - 0.25) / 0.75;
        const halfLen = vmax * 0.86;
        const thick = (1 - p * 0.55) * 28;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(angle);
        ctx.globalAlpha = alpha * 0.92;
        ctx.beginPath();
        ctx.moveTo(-halfLen, 0);
        ctx.quadraticCurveTo(0, -thick, halfLen, 0);
        ctx.quadraticCurveTo(0, thick * 0.45, -halfLen, 0);
        const grad = ctx.createLinearGradient(-halfLen, 0, halfLen, 0);
        grad.addColorStop(0, "rgba(168,85,247,0)");
        grad.addColorStop(0.2, "#a855f7");
        grad.addColorStop(0.5, "#ffffff");
        grad.addColorStop(0.8, "#ff2bd6");
        grad.addColorStop(1, "rgba(34,211,238,0)");
        ctx.fillStyle = grad;
        ctx.shadowColor = "#c084fc";
        ctx.shadowBlur = 26;
        ctx.fill();
        ctx.restore();
      }

      // F. Tapered Black Flash #2 on main katana cleave (925ms -> 1085ms)
      if (t >= 925 && t <= 1085) {
        const lt = t - 925;
        const flicker = lt < 50 ? 0.95 : lt < 85 ? 0.3 : 1 - (lt - 85) / 75;
        drawBlackFlash(boltsB, flicker, "rgba(168, 85, 247, 0.9)", "#22d3ee");
      }
    } else {
      // EXIT A. Overcharging energy filaments whipping inward before shatter (360ms -> 665ms)
      if (t >= 360 && t <= 665) {
        ctx.save();
        ctx.lineCap = "round";
        for (const f of filaments) {
          const lt = (t - (360 + f.delay * 0.5)) / 240;
          if (lt <= 0 || lt >= 1) continue;
          const head = 1 - easeInExpo(lt);
          const tail = 1 - easeInExpo(Math.max(0, lt - 0.28));
          const rHead = f.r0 * head;
          const rTail = f.r0 * tail;
          const aHead = f.angle - (1 - head) * f.curve;
          const aTail = f.angle - (1 - tail) * f.curve;
          ctx.globalAlpha = Math.sin(lt * Math.PI) * 0.8;
          ctx.strokeStyle = f.color;
          ctx.lineWidth = f.width;
          ctx.shadowColor = f.color;
          ctx.shadowBlur = 10;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(aTail) * rTail, cy + Math.sin(aTail) * rTail);
          ctx.lineTo(cx + Math.cos(aHead) * rHead, cy + Math.sin(aHead) * rHead);
          ctx.stroke();
        }
        ctx.restore();
      }

      // EXIT B. 3-hit Golden-Ember Katana Cross-Slash carving across the seal!
      for (const cut of exitCuts) {
        drawKatanaCut(cut, t, 660);
      }

      // EXIT C. Tapered Solar Black Flash on seal shatter (655ms -> 835ms)
      if (t >= 655 && t <= 835) {
        const lt = t - 655;
        const flicker = lt < 52 ? 1 : lt < 85 ? 0.25 : lt < 130 ? 0.82 : 1 - (lt - 130) / 50;
        drawBlackFlash(boltsA, flicker, "rgba(248, 94, 42, 0.92)", "#fde68a");
      }

      // EXIT D. Ember & ink splatter droplets on shatter (660ms -> 1080ms)
      drawInkBurst(t - 660, 420, "#ff9a62", "#fde68a");
    }

    // Trailing velocity-streaked physics sparks (both Enter & Exit)
    ctx.save();
    ctx.lineCap = "round";
    const drag = 3.2;
    const gravity = 280;
    for (const s of sparks) {
      const age = t - s.delay;
      if (age <= 0 || age >= s.life) continue;
      const dt = age / 1000;
      const p = age / s.life;
      const factor = (1 - Math.exp(-drag * dt)) / drag;
      const x = s.x0 + s.vx * factor;
      const y = s.y0 + s.vy * factor + 0.5 * gravity * dt * dt;
      const vDecay = Math.exp(-drag * dt);
      const curVx = s.vx * vDecay;
      const curVy = s.vy * vDecay + gravity * dt;
      const vMag = Math.hypot(curVx, curVy) || 1;
      const trail = s.len * (1 - p * 0.65);
      const tx = x - (curVx / vMag) * trail;
      const ty = y - (curVy / vMag) * trail;

      ctx.globalAlpha = (1 - p) * (1 - p * 0.35);
      ctx.strokeStyle = s.color;
      ctx.lineWidth = Math.max(1, 2.6 * (1 - p * 0.55));
      ctx.shadowColor = s.color;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(x, y);
      ctx.stroke();
    }
    ctx.restore();
  };
}

function buildEnter(w: number, h: number, angle: number): string {
  const uidBase = `e${Date.now().toString(36)}`;
  const ticks = buildTicks();
  const nodes = buildHexNodes();
  const motes = buildMotes(26);
  const brackets = buildBrackets();
  const floor = buildPerspectiveRing();
  const ofuda = buildOfuda(true);
  const bolts = buildLightningPaths(8, [390, 420, 610, 700, 815, 935, 655, 775]);

  // Compute glint coordinates directly on the left side of the main cut line
  const glintX = w * 0.12;
  const glintY = h / 2 + Math.tan(angle) * (glintX - w / 2);

  // Both halves render the identical stage so the split looks like one image being cut.
  const stage = (uid: string, edgeClass: string) => `
    <div class="fbd-stage">
      <div class="fbd-bg"></div>
      <div class="fbd-tone"></div>
      <div class="fbd-speed"></div>
      ${floor}
      ${motes}
      ${ofuda}
      <div class="fbd-circle">${magicCircle(uid, ticks, nodes)}</div>
      ${lightningSvg(uid, bolts)}
      ${brackets}
      <div class="fbd-k fbd-kanji-echo" aria-hidden="true">禁</div>
      <div class="fbd-k fbd-kanji" data-k="禁">禁</div>
      <div class="fbd-vtext fbd-vtext-l">領域展開・禁断空間</div>
      <div class="fbd-vtext fbd-vtext-r">痕跡零・完全遮断</div>
      <div class="fbd-band">
        <div class="fbd-band-title">FORBIDDEN MODE</div>
        <div class="fbd-band-sub">禁断モード &nbsp;·&nbsp; NO TRACE &nbsp;·&nbsp; NO HISTORY</div>
      </div>
      <div class="fbd-hud fbd-hud-tl">■ SEAL 禁-01<br />KINDAN PROTOCOL</div>
      <div class="fbd-hud fbd-hud-br">NO TRACE // NO HISTORY<br />LOCAL STORAGE: SEVERED</div>
      <div class="fbd-cut-edge ${edgeClass}"></div>
      <div class="fbd-vignette"></div>
      <div class="fbd-scan"></div>
    </div>
  `;

  return `
    <div class="fbd-shake">
      <div class="fbd-half fbd-half-a">${stage(`${uidBase}a`, "fbd-cut-edge-a")}</div>
      <div class="fbd-half fbd-half-b">${stage(`${uidBase}b`, "fbd-cut-edge-b")}</div>
      <div class="fbd-shock"></div>
      <div class="fbd-shock fbd-shock-2"></div>
      <div class="fbd-flare"></div>
      <div class="fbd-flash fbd-flash-1"></div>
      <div class="fbd-glint" style="left:${glintX.toFixed(1)}px;top:${glintY.toFixed(1)}px"></div>
      <div class="fbd-slash-wrap"><div class="fbd-slash"></div></div>
      <div class="fbd-flash fbd-flash-2"></div>
      <div class="fbd-impact fbd-impact-1"></div>
      <div class="fbd-impact fbd-impact-2"></div>
    </div>
    <canvas class="fbd-fx-canvas" aria-hidden="true"></canvas>
    ${buildPetals(16, true)}
    ${buildCinemaBars(true)}
  `;
}

function buildExit(w: number, h: number): string {
  const uid = `x${Date.now().toString(36)}`;
  const ticks = buildTicks();
  const nodes = buildHexNodes();
  const motes = buildMotes(20);
  const brackets = buildBrackets();
  const floor = buildPerspectiveRing();
  const ofuda = buildOfuda(false);
  const bolts = buildLightningPaths(8, [300, 380, 495, 550, 615, 655, 575, 670]);
  const bgStage = `
    <div class="fbd-stage">
      <div class="fbd-bg"></div>
      <div class="fbd-tone"></div>
      <div class="fbd-speed"></div>
      ${motes}
    </div>
  `;

  return `
    <div class="fbd-shake">
      <div class="fbd-iris">
        <div class="fbd-panel fbd-panel-a">${bgStage}</div>
        <div class="fbd-panel fbd-panel-b">${bgStage}</div>
        ${floor}
        <div class="fbd-slash-wrap"><div class="fbd-slash"></div></div>
        <div class="fbd-seal">
          <div class="fbd-circle">${magicCircle(uid, ticks, nodes, buildCracks(uid))}</div>
          ${lightningSvg(uid, bolts)}
          ${brackets}
          <div class="fbd-kanji-stack">
            <span class="fbd-k fbd-k-old">禁</span>
            <span class="fbd-k fbd-kanji-echo fbd-kanji-echo-exit" aria-hidden="true">解</span>
            <span class="fbd-k fbd-k-new">解</span>
          </div>
        </div>
        <div class="fbd-vtext fbd-vtext-l">結界解除・記憶消去</div>
        <div class="fbd-vtext fbd-vtext-r">通常領域へ帰還</div>
        <div class="fbd-band">
          <div class="fbd-band-title">SEAL RELEASED</div>
          <div class="fbd-band-sub">解除 &nbsp;·&nbsp; SESSION WIPED &nbsp;·&nbsp; WELCOME BACK</div>
        </div>
        <div class="fbd-hud fbd-hud-tl">■ SEAL 解-01<br />RELEASE PROTOCOL</div>
        <div class="fbd-hud fbd-hud-br">TABS SEVERED // SESSION WIPED<br />RETURNING TO YOONSPACE</div>
        <div class="fbd-vignette"></div>
        <div class="fbd-scan"></div>
      </div>
      <div class="fbd-iris-ring"></div>
      <div class="fbd-iris-ring fbd-iris-ring-2"></div>
      <div class="fbd-shock"></div>
      <div class="fbd-shock fbd-shock-2"></div>
      <div class="fbd-flare"></div>
      <div class="fbd-flash fbd-flash-1"></div>
      <div class="fbd-flash fbd-flash-2"></div>
      <div class="fbd-impact fbd-impact-exit"></div>
    </div>
    <canvas class="fbd-fx-canvas" aria-hidden="true"></canvas>
    ${ofuda}
    ${buildShards(28, w, h)}
    ${buildPetals(12, false)}
    ${buildCinemaBars(false)}
  `;
}

export interface ForbiddenTransitionRoot extends HTMLDivElement {
  __seekFx?: (elapsedMs: number) => void;
}

export interface ForbiddenTransitionOptions {
  skipAnimation?: boolean;
}

/**
 * Plays the Forbidden Mode anime transition.
 * `onMidpoint` fires while the screen is fully covered so the caller can swap
 * the underlying UI invisibly. Resolves when the overlay has been removed.
 */
export function playForbiddenTransition(
  entering: boolean,
  onMidpoint: () => void,
  options?: ForbiddenTransitionOptions
): Promise<void> {
  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (reduceMotion || options?.skipAnimation) {
    onMidpoint();
    return Promise.resolve();
  }

  clearActive();
  document.getElementById("fbd-transition-root")?.remove();

  const w = window.innerWidth;
  const h = window.innerHeight;
  const boxW = w + OVERSCAN * 2;
  const boxH = h + OVERSCAN * 2;
  // The cut runs corner-to-corner-ish (62% -> 38% of the height) through the screen center.
  const angle = Math.atan2((entering ? -1 : 1) * 0.24 * boxH, boxW);

  const root = document.createElement("div") as ForbiddenTransitionRoot;
  root.id = "fbd-transition-root";
  root.className = `fbd-root ${entering ? "fbd-enter" : "fbd-exit"}`;
  root.setAttribute("aria-hidden", "true");
  root.style.setProperty("--fbd-angle", `${angle}rad`);
  root.style.setProperty("--fbd-diag2", `${Math.hypot(boxW, boxH).toFixed(1)}px`);
  root.innerHTML = entering ? buildEnter(w, h, angle) : buildExit(w, h);
  document.body.appendChild(root);

  const canvas = root.querySelector(".fbd-fx-canvas") as HTMLCanvasElement | null;
  const tcEl = root.querySelector("[data-fbd-tc]") as HTMLElement | null;
  const renderFx = canvas
    ? createCanvasFx(canvas, w, h, angle, entering, (Date.now() ^ (entering ? 0x51a7 : 0xe417)) >>> 0)
    : () => {};

  const updateTimecode = (elapsed: number) => {
    if (!tcEl) return;
    const total = entering ? ENTER_TOTAL_MS : EXIT_TOTAL_MS;
    const clamped = Math.max(0, Math.min(total, elapsed));
    if (entering) {
      const sec = Math.floor(clamped / 1000);
      const frame = Math.floor(((clamped % 1000) / 1000) * 24);
      tcEl.textContent = `CUT 01 · ${String(sec).padStart(2, "0")}:${String(frame).padStart(2, "0")}f`;
    } else {
      const pct = Math.min(100, Math.round((clamped / 720) * 100));
      tcEl.textContent = `PURGE ${String(pct).padStart(3, "0")}%`;
    }
  };

  let manualSeek = false;
  root.__seekFx = (elapsedMs: number) => {
    manualSeek = true;
    renderFx(elapsedMs);
    updateTimecode(elapsedMs);
  };

  const tStart = performance.now();
  const midpointMs = entering ? ENTER_MIDPOINT_MS : EXIT_MIDPOINT_MS;
  const totalMs = entering ? ENTER_TOTAL_MS : EXIT_TOTAL_MS;

  const tick = (now: number) => {
    if (!root.isConnected || manualSeek) return;
    const elapsed = now - tStart;
    renderFx(elapsed);
    updateTimecode(elapsed);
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
        console.error("[YoonSpace] Forbidden transition midpoint failed:", e);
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
