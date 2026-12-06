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

// Forbidden Mode anime-style transitions.
//
// ENTER  "Seal of the Forbidden" (禁):
//   dark veil + manga speed lines -> magic circle draws itself -> giant 禁 stamps
//   in with shockwave + screen shake -> title card -> katana slash -> the whole
//   screen splits along the cut and flies apart, revealing Forbidden Mode.
//
// EXIT   "Seal Release" (解):
//   two panels slam shut along a diagonal -> the seal appears, cracks, 禁 glitches
//   into 解 -> the seal shatters into shards -> iris opens back to YoonSpace.

const ENTER_MIDPOINT_MS = 860;
const ENTER_TOTAL_MS = 1480;
const EXIT_MIDPOINT_MS = 640;
const EXIT_TOTAL_MS = 1320;

// Halves/panels overscan the viewport so screen shake never exposes the edges.
const OVERSCAN = 24;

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
    const rIn = major ? 168 : 180;
    const rOut = 188;
    out += `<line x1="${(200 + Math.cos(a) * rIn).toFixed(1)}" y1="${(200 + Math.sin(a) * rIn).toFixed(1)}" x2="${(200 + Math.cos(a) * rOut).toFixed(1)}" y2="${(200 + Math.sin(a) * rOut).toFixed(1)}" stroke-width="${major ? 2 : 1}" />`;
  }
  return out;
}

function buildCracks(uid: string): string {
  let out = "";
  const count = 8;
  for (let i = 0; i < count; i++) {
    const base = (i / count) * Math.PI * 2 + rand(-0.3, 0.3);
    const pts: string[] = ["200,200"];
    let r = 0;
    let a = base;
    while (r < 196) {
      r += rand(22, 44);
      a += rand(-0.38, 0.38);
      pts.push(`${(200 + Math.cos(a) * r).toFixed(1)},${(200 + Math.sin(a) * r).toFixed(1)}`);
    }
    out += `<polyline class="fbd-crack" style="animation-delay:${300 + i * 24}ms" points="${pts.join(" ")}" pathLength="1" />`;
  }
  return `<g class="fbd-cracks" filter="url(#fbd-glow-${uid})">${out}</g>`;
}

function magicCircle(uid: string, ticks: string, extra = ""): string {
  return `
    <svg viewBox="0 0 400 400" fill="none" aria-hidden="true">
      <defs>
        <path id="fbd-rune-path-${uid}" d="M200,200 m-156,0 a156,156 0 1,1 312,0 a156,156 0 1,1 -312,0" />
        <filter id="fbd-glow-${uid}" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="2.4" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>
      <g filter="url(#fbd-glow-${uid})" stroke="currentColor">
        <g class="fbd-rot-cw">
          <circle class="fbd-draw" cx="200" cy="200" r="192" stroke-width="2.4" pathLength="1" />
          <circle class="fbd-draw fbd-d1" cx="200" cy="200" r="176" stroke-width="1" pathLength="1" />
          <g class="fbd-ticks">${ticks}</g>
        </g>
        <g class="fbd-rot-ccw">
          <text class="fbd-runes" fill="currentColor" stroke="none" font-size="12.5" letter-spacing="3.2">
            <textPath href="#fbd-rune-path-${uid}">禁 ✦ NO TRACE ✦ 断 ✦ NO HISTORY ✦ 禁 ✦ NO COOKIES ✦ 断 ✦ NOTHING REMAINS ✦ 禁 ✦ NO TRACE ✦ 断 ✦ NO HISTORY ✦ 禁 ✦</textPath>
          </text>
        </g>
        <g class="fbd-rot-slow">
          <polygon class="fbd-draw fbd-d2" points="200,62 319.5,269 80.5,269" stroke-width="1.8" pathLength="1" />
          <polygon class="fbd-draw fbd-d2" points="200,338 80.5,131 319.5,131" stroke-width="1.8" pathLength="1" />
          <circle class="fbd-draw fbd-d3" cx="200" cy="200" r="138" stroke-width="1.4" pathLength="1" />
          <circle class="fbd-draw fbd-d3" cx="200" cy="200" r="104" stroke-width="1" pathLength="1" />
        </g>
      </g>
      ${extra}
    </svg>
  `;
}

function buildMotes(count: number): string {
  let out = "";
  for (let i = 0; i < count; i++) {
    const size = r1(2, 5);
    out += `<span class="fbd-mote" style="left:${r1(4, 96)}%;top:${r1(25, 98)}%;width:${size}px;height:${size}px;--drift:${rand(-50, 50).toFixed(0)}px;--rise:${(-rand(90, 260)).toFixed(0)}px;animation-delay:${rand(60, 480).toFixed(0)}ms;animation-duration:${rand(900, 1400).toFixed(0)}ms"></span>`;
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
    out += `<span class="fbd-spark" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;--len:${r1(10, 34)}px;--dist:${r1(70, 280)}px;rotate:${rotDeg.toFixed(1)}deg;animation-delay:${(880 + rand(0, 120)).toFixed(0)}ms"></span>`;
  }
  return out;
}

function buildShards(count: number, w: number, h: number): string {
  const vmin = Math.min(w, h);
  const vmax = Math.max(w, h);
  let out = "";
  for (let i = 0; i < count; i++) {
    const a = rand(0, Math.PI * 2);
    const r0 = rand(0, vmin * 0.22);
    const size = rand(24, 84);
    const dist = rand(vmax * 0.35, vmax * 0.7);
    const poly =
      Math.random() < 0.5
        ? `polygon(${r1(0, 30)}% ${r1(0, 30)}%, ${r1(70, 100)}% ${r1(10, 50)}%, ${r1(20, 80)}% ${r1(75, 100)}%)`
        : `polygon(${r1(0, 25)}% ${r1(0, 25)}%, ${r1(65, 100)}% ${r1(0, 30)}%, ${r1(75, 100)}% ${r1(70, 100)}%, ${r1(0, 35)}% ${r1(65, 100)}%)`;
    out += `<span class="fbd-shard${i % 3 === 0 ? " fbd-shard-hot" : ""}" style="left:calc(50% + ${(Math.cos(a) * r0).toFixed(1)}px);top:calc(50% + ${(Math.sin(a) * r0).toFixed(1)}px);width:${size.toFixed(1)}px;height:${(size * rand(0.6, 1.2)).toFixed(1)}px;clip-path:${poly};--dx:${(Math.cos(a) * dist).toFixed(1)}px;--dy:${(Math.sin(a) * dist).toFixed(1)}px;--rot:${rand(-720, 720).toFixed(0)}deg;animation-delay:${(630 + rand(0, 60)).toFixed(0)}ms"></span>`;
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

function buildEnter(w: number, h: number, angle: number): string {
  const uidBase = `e${Date.now().toString(36)}`;
  const ticks = buildTicks();
  const motes = buildMotes(22);
  const brackets = buildBrackets();

  // Compute glint coordinates directly on the left side of the cut line
  const glintX = w * 0.12;
  const glintY = h / 2 + Math.tan(angle) * (glintX - w / 2);

  // Both halves render the identical stage so the split looks like one image being cut.
  const stage = (uid: string, edgeClass: string) => `
    <div class="fbd-stage">
      <div class="fbd-bg"></div>
      <div class="fbd-tone"></div>
      <div class="fbd-speed"></div>
      ${motes}
      <div class="fbd-circle">${magicCircle(uid, ticks)}</div>
      ${brackets}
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
      <div class="fbd-flash fbd-flash-1"></div>
      <div class="fbd-glint" style="left:${glintX.toFixed(1)}px;top:${glintY.toFixed(1)}px"></div>
      <div class="fbd-slash-wrap"><div class="fbd-slash"></div></div>
      <div class="fbd-flash fbd-flash-2"></div>
      <div class="fbd-impact fbd-impact-1"></div>
      <div class="fbd-impact fbd-impact-2"></div>
    </div>
    ${buildSparks(w, h, angle, 34)}
    <div class="fbd-bar fbd-bar-top"></div>
    <div class="fbd-bar fbd-bar-bot"></div>
  `;
}

function buildExit(w: number, h: number): string {
  const uid = `x${Date.now().toString(36)}`;
  const ticks = buildTicks();
  const motes = buildMotes(18);
  const brackets = buildBrackets();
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
        <div class="fbd-slash-wrap"><div class="fbd-slash"></div></div>
        <div class="fbd-seal">
          <div class="fbd-circle">${magicCircle(uid, ticks, buildCracks(uid))}</div>
          ${brackets}
          <div class="fbd-kanji-stack">
            <span class="fbd-k fbd-k-old">禁</span>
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
      <div class="fbd-shock"></div>
      <div class="fbd-flash fbd-flash-1"></div>
      <div class="fbd-flash fbd-flash-2"></div>
      <div class="fbd-impact fbd-impact-exit"></div>
    </div>
    ${buildShards(24, w, h)}
    <div class="fbd-bar fbd-bar-top"></div>
    <div class="fbd-bar fbd-bar-bot"></div>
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

    window.setTimeout(fireMidpoint, midpointMs);
    window.setTimeout(() => {
      fireMidpoint();
      root.remove();
      resolve();
    }, totalMs);
  });
}
