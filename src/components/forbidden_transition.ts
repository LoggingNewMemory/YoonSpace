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

// Forbidden Mode anime-style transitions (Sakuga Edition).
//
// ENTER  "Domain Expansion — Seal of the Forbidden" (禁):
//   cinema bars + speed lines + 3D perspective arcane ring + swirling ofuda talismans
//   -> ornate magic circle draws itself -> giant 禁 stamps with ghost echo, dual
//   shockwaves, anamorphic flare, cursed-energy lightning, impact frame & screen shake
//   -> tilted title card -> opposite-angle feint pre-slash -> unsheathe star-glint
//   -> main katana cleave -> entire stage splits along glowing plasma edges with sparks
//   & drifting void petals, revealing the living Forbidden Mode domain.
//
// EXIT   "Barrier Release — Memory Purge" (解):
//   two diagonal shutters slam shut -> cracked seal + 3D ember ring + amber lightning
//   -> 禁 violently glitches into 解 with ghost echo -> seal overcharges & shatters
//   into shards + burning ofuda -> dual-ring ember iris opens back to YoonSpace.

const ENTER_MIDPOINT_MS = 920;
const ENTER_TOTAL_MS = 1600;
const EXIT_MIDPOINT_MS = 680;
const EXIT_TOTAL_MS = 1380;

// Halves/panels overscan the viewport so screen shake never exposes the edges.
const OVERSCAN = 24;

let activeTimers: number[] = [];

function clearActiveTimers(): void {
  for (const id of activeTimers) {
    window.clearTimeout(id);
  }
  activeTimers = [];
}

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function r1(min: number, max: number): string {
  return rand(min, max).toFixed(1);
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
  // 6 glowing diamond nodes anchored on the hexagram vertices (radius 138)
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
    // Optional micro-branch halfway along the main crack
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
    const rEnd = rand(215, 310);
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
    const orbitR = entering ? rand(33, 41) : rand(28, 36); // vmin
    const startR = entering ? orbitR + rand(22, 34) : orbitR;
    const endR = entering ? orbitR : orbitR + rand(34, 52);
    const sx = (Math.cos(a) * startR).toFixed(1);
    const sy = (Math.sin(a) * startR).toFixed(1);
    const ex = (Math.cos(a) * endR).toFixed(1);
    const ey = (Math.sin(a) * endR).toFixed(1);
    const tilt = ((a * 180) / Math.PI + 90 + rand(-14, 14)).toFixed(1);
    const spin = (Number(tilt) + rand(-110, 110)).toFixed(1);
    const delay = entering ? (170 + i * 28).toFixed(0) : (610 + i * 22).toFixed(0);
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
    out += `<span class="fbd-mote" style="left:${r1(4, 96)}%;top:${r1(20, 98)}%;width:${size}px;height:${size}px;--drift:${rand(-55, 55).toFixed(0)}px;--rise:${(-rand(100, 280)).toFixed(0)}px;animation-delay:${rand(50, 520).toFixed(0)}ms;animation-duration:${rand(900, 1450).toFixed(0)}ms"></span>`;
  }
  return out;
}

function buildSparks(w: number, h: number, angle: number, count: number): string {
  let out = "";
  for (let i = 0; i < count; i++) {
    const t = rand(-0.48, 0.48) * w;
    const x = w / 2 + Math.cos(angle) * t;
    const y = h / 2 + Math.sin(angle) * t;
    const side = Math.random() < 0.5 ? -1 : 1;
    const theta = angle + side * (Math.PI / 2) + rand(-0.9, 0.9);
    const rotDeg = (theta * 180) / Math.PI - 90;
    const hot = i % 5 === 0 ? " fbd-spark-cyan" : "";
    out += `<span class="fbd-spark${hot}" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;--len:${r1(12, 38)}px;--dist:${r1(75, 310)}px;rotate:${rotDeg.toFixed(1)}deg;animation-delay:${(890 + rand(0, 140)).toFixed(0)}ms"></span>`;
  }
  return out;
}

function buildPetals(count: number, entering: boolean): string {
  let out = "";
  for (let i = 0; i < count; i++) {
    const size = r1(6, 13);
    const baseDelay = entering ? 940 : 660;
    const x = r1(8, 92);
    const y = entering ? r1(26, 74) : r1(25, 75);
    const dx = rand(-180, 180).toFixed(0);
    const dy = (entering ? rand(-160, 140) : rand(-180, 180)).toFixed(0);
    const rot = rand(-420, 420).toFixed(0);
    out += `<span class="fbd-petal" style="left:${x}%;top:${y}%;width:${size}px;height:${(Number(size) * 1.45).toFixed(1)}px;--dx:${dx}px;--dy:${dy}px;--rot:${rot}deg;animation-delay:${(baseDelay + rand(0, 140)).toFixed(0)}ms"></span>`;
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
    out += `<span class="fbd-shard${variant}" style="left:calc(50% + ${(Math.cos(a) * r0).toFixed(1)}px);top:calc(50% + ${(Math.sin(a) * r0).toFixed(1)}px);width:${size.toFixed(1)}px;height:${(size * rand(0.58, 1.25)).toFixed(1)}px;clip-path:${poly};--dx:${(Math.cos(a) * dist).toFixed(1)}px;--dy:${(Math.sin(a) * dist).toFixed(1)}px;--rot:${rand(-720, 720).toFixed(0)}deg;animation-delay:${(635 + rand(0, 65)).toFixed(0)}ms"></span>`;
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
  const topRight = entering ? "TRACE: 0x00" : "STATUS: CLEAN";
  const botLeft = entering ? "YOONSHIELD: ARMED" : "COOKIES & CACHE: WIPED";
  const botRight = entering ? "SEAL 禁-01" : "SEAL 解-01";
  return `
    <div class="fbd-bar fbd-bar-top" aria-hidden="true">
      <span class="fbd-bar-txt">${topLeft}</span>
      <span class="fbd-bar-txt fbd-bar-mid">${topMid}</span>
      <span class="fbd-bar-txt">${topRight}</span>
    </div>
    <div class="fbd-bar fbd-bar-bot" aria-hidden="true">
      <span class="fbd-bar-txt">${botLeft}</span>
      <span class="fbd-bar-meter"><i></i></span>
      <span class="fbd-bar-txt">${botRight}</span>
    </div>
  `;
}

function buildEnter(w: number, h: number, angle: number): string {
  const uidBase = `e${Date.now().toString(36)}`;
  const ticks = buildTicks();
  const nodes = buildHexNodes();
  const motes = buildMotes(26);
  const brackets = buildBrackets();
  const floor = buildPerspectiveRing();
  const ofuda = buildOfuda(true);
  const bolts = buildLightningPaths(8, [395, 420, 560, 700, 835, 445, 720, 855]);

  // Compute glint coordinates directly on the left side of the cut line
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
      <div class="fbd-preslash-wrap"><div class="fbd-preslash"></div></div>
      <div class="fbd-glint" style="left:${glintX.toFixed(1)}px;top:${glintY.toFixed(1)}px"></div>
      <div class="fbd-slash-wrap"><div class="fbd-slash"></div></div>
      <div class="fbd-flash fbd-flash-2"></div>
      <div class="fbd-impact fbd-impact-1"></div>
      <div class="fbd-impact fbd-impact-2"></div>
    </div>
    ${buildSparks(w, h, angle, 38)}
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
  const bolts = buildLightningPaths(8, [300, 380, 490, 540, 620, 340, 460, 635]);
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
    ${ofuda}
    ${buildShards(28, w, h)}
    ${buildPetals(12, false)}
    ${buildCinemaBars(false)}
  `;
}

/**
 * Plays the Forbidden Mode anime transition.
 * `onMidpoint` fires while the screen is fully covered so the caller can swap
 * the underlying UI invisibly. Resolves when the overlay has been removed.
 */
export function playForbiddenTransition(entering: boolean, onMidpoint: () => void): Promise<void> {
  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (reduceMotion) {
    onMidpoint();
    return Promise.resolve();
  }

  clearActiveTimers();
  document.getElementById("fbd-transition-root")?.remove();

  const w = window.innerWidth;
  const h = window.innerHeight;
  const boxW = w + OVERSCAN * 2;
  const boxH = h + OVERSCAN * 2;
  // The cut runs corner-to-corner-ish (62% -> 38% of the height) through the screen center.
  const angle = Math.atan2((entering ? -1 : 1) * 0.24 * boxH, boxW);

  const root = document.createElement("div");
  root.id = "fbd-transition-root";
  root.className = `fbd-root ${entering ? "fbd-enter" : "fbd-exit"}`;
  root.setAttribute("aria-hidden", "true");
  root.style.setProperty("--fbd-angle", `${angle}rad`);
  root.style.setProperty("--fbd-diag2", `${Math.hypot(boxW, boxH).toFixed(1)}px`);
  root.innerHTML = entering ? buildEnter(w, h, angle) : buildExit(w, h);
  document.body.appendChild(root);

  const midpointMs = entering ? ENTER_MIDPOINT_MS : EXIT_MIDPOINT_MS;
  const totalMs = entering ? ENTER_TOTAL_MS : EXIT_TOTAL_MS;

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
        clearActiveTimers();
        resolve();
      }, totalMs)
    );
  });
}
