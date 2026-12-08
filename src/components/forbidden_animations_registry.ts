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

import type { ForbiddenAnimationStyle } from "../types";

export interface ForbiddenAnimationOption {
  id: ForbiddenAnimationStyle;
  name: string;
  tag: string;
  description: string;
  accentHex: string;
  previewHtml: string;
  load: () => Promise<
    (
      entering: boolean,
      onMidpoint: () => void,
      options?: { skipAnimation?: boolean }
    ) => Promise<void>
  >;
}

export const FORBIDDEN_ANIMATIONS: ForbiddenAnimationOption[] = [
  {
    id: "random",
    name: "Random",
    tag: "Shuffle",
    description:
      "Picks a random animation when entering Forbidden Mode and plays the matching exit animation when leaving.",
    accentHex: "#e879f9",
    previewHtml: `
      <div class="relative w-full h-32 rounded-xl overflow-hidden bg-[#100b1a] border border-[#e879f9]/40 flex items-center justify-center">
        <div class="absolute inset-0 opacity-45" style="background: conic-gradient(from 210deg at 50% 50%, #a855f7, #38bdf8, #4ade80, #facc15, #f472b6, #a855f7); filter: blur(26px);"></div>
        <div class="relative flex items-center gap-2.5 px-4 py-2 rounded-xl bg-[#0d0a14]/88 border border-white/20 shadow-[0_0_24px_rgba(232,121,249,0.4)]">
          <span class="material-symbols-outlined text-[22px] text-[#f0abfc]">shuffle</span>
          <div class="text-left">
            <div class="text-xs font-black tracking-[0.14em] text-white leading-none">SHUFFLE</div>
            <div class="mt-1 text-[9px] font-mono text-[#e879f9] tracking-widest leading-none">ALL STYLES</div>
          </div>
        </div>
      </div>
    `,
    load: async () => pickRandomAnimationOption().load(),
  },
  {
    id: "default",
    name: "Default",
    tag: "Judgement Cut",
    description:
      "Sakuga katana slash barrage, tapered Black Flash lightning, and reality cleave.",
    accentHex: "#a855f7",
    previewHtml: `
      <div class="relative w-full h-32 rounded-xl overflow-hidden bg-[#0a0414] border border-[#a855f7]/30 flex items-center justify-center">
        <div class="absolute inset-0" style="background: radial-gradient(circle at 50% 50%, rgba(168,85,247,0.34) 0%, rgba(59,7,100,0.18) 52%, rgba(8,3,15,0.95) 100%);"></div>
        <div class="w-20 h-20 rounded-full border border-[#c084fc]/60 flex items-center justify-center shadow-[0_0_24px_rgba(168,85,247,0.5)]">
          <span class="text-3xl font-black text-[#faf5ff] select-none" style="text-shadow: 0 0 14px rgba(192,132,252,0.9);">禁</span>
        </div>
        <div class="absolute w-[140%] h-[2px] bg-gradient-to-r from-transparent via-[#ffffff] to-transparent shadow-[0_0_12px_#c084fc] -rotate-12"></div>
      </div>
    `,
    load: async () => (await import("./forbidden_transition")).playForbiddenTransition,
  },
  {
    id: "nekopara",
    name: "Nekopara",
    tag: "Patisserie",
    description:
      "Cats are cute, the developer love cats very much. So maybe you do",
    accentHex: "#f472b6",
    previewHtml: `
      <div class="relative w-full h-32 rounded-xl overflow-hidden bg-[#241136] border border-[#f472b6]/35 flex items-center justify-center">
        <div class="absolute inset-0 opacity-20" style="background: repeating-linear-gradient(-35deg, transparent 0 14px, rgba(255,214,232,0.25) 14px 28px);"></div>
        <div class="relative w-20 h-20 rounded-full bg-[#26123a] border-2 border-[#ffd6e8] flex flex-col items-center justify-center shadow-[0_0_24px_rgba(244,114,182,0.45)]">
          <span class="text-sm font-bold text-[#ffd6e8] tracking-widest leading-none">^ ω ^</span>
          <span class="mt-1 text-[10px] font-mono text-[#f472b6]">♡ NYA~</span>
        </div>
      </div>
    `,
    load: async () => (await import("./nekopara_transition")).playNekoparaTransition,
  },
  {
    id: "blue_archive",
    name: "Blue Archive",
    tag: "SCHALE",
    description:
      "Skewed Kivotos wipe ribbons, rotating Arona halo, and a sky-blue to 3★ SSR pink-purple shift.",
    accentHex: "#38bdf8",
    previewHtml: `
      <div class="relative w-full h-32 rounded-xl overflow-hidden bg-[#0e2040] border border-[#38bdf8]/35 flex items-center justify-center">
        <div class="absolute inset-0" style="background: linear-gradient(125deg, rgba(18,138,250,0.42) 0%, rgba(168,85,247,0.34) 58%, rgba(244,114,182,0.45) 100%);"></div>
        <div class="absolute inset-0 opacity-25" style="background-image: linear-gradient(to right, rgba(255,255,255,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.22) 1px, transparent 1px); background-size: 20px 20px;"></div>
        <div class="absolute w-24 h-24 rounded-full border-2 border-[#f472b6]/75 shadow-[0_0_20px_rgba(244,114,182,0.5)]"></div>
        <div class="relative px-4 py-1.5 bg-white/95 rounded-md shadow-lg border-l-4 border-[#ec4899]" style="transform: skewX(-12deg);">
          <div style="transform: skewX(12deg);" class="text-center">
            <div class="text-[8px] font-mono font-extrabold tracking-widest text-[#9333ea]">SHITTIM CHEST ★ ★ ★</div>
            <div class="text-xs font-black italic tracking-wide text-[#0e1d36]">FORBIDDEN <span class="text-[#ec4899]">MODE</span></div>
          </div>
        </div>
      </div>
    `,
    load: async () => (await import("./blue_archive_transition")).playBlueArchiveTransition,
  },
  {
    id: "arknights",
    name: "Arknights",
    tag: "PRTS",
    description:
      "Staggered obsidian tactical blinds, Originium rhombus lattice, EKG wave, and Rhodes Island telemetry.",
    accentHex: "#22d3ee",
    previewHtml: `
      <div class="relative w-full h-32 rounded-xl overflow-hidden bg-[#090a0d] border border-[#22d3ee]/35 flex items-center justify-center">
        <div class="absolute inset-0" style="background: radial-gradient(circle at 50% 50%, rgba(34,211,238,0.22) 0%, transparent 65%);"></div>
        <div class="absolute w-16 h-16 border border-[#22d3ee]/70" style="transform: rotate(45deg);"></div>
        <div class="absolute inset-x-0 h-[1px] bg-gradient-to-r from-transparent via-[#22d3ee]/70 to-transparent"></div>
        <div class="relative flex items-center gap-2.5 px-3 py-1.5 bg-[#090a0d]/90 border border-white/25 border-l-2 border-l-[#22d3ee]">
          <span class="px-1.5 py-0.5 bg-white text-[#090a0d] text-[10px] font-mono font-black tracking-wider">PRTS</span>
          <span class="text-[11px] font-black tracking-[0.14em] text-white">OP <span class="text-[#22d3ee]">//</span> FORBIDDEN</span>
        </div>
      </div>
    `,
    load: async () => (await import("./arknights_transition")).playArknightsTransition,
  },
  {
    id: "arknights_endfield",
    name: "Arknights: Endfield",
    tag: "Talos-II",
    description:
      "Industrial blast doors with acid-yellow hazard chevrons, topographic wireframe, and Endfield monolith.",
    accentHex: "#eaff00",
    previewHtml: `
      <div class="relative w-full h-32 rounded-xl overflow-hidden bg-[#0c0d0e] border border-[#eaff00]/40 flex items-center justify-center">
        <div class="absolute inset-x-0 top-0 h-2.5" style="background: repeating-linear-gradient(-45deg, #eaff00 0 7px, #111214 7px 14px);"></div>
        <div class="absolute inset-x-0 bottom-0 h-2.5" style="background: repeating-linear-gradient(-45deg, #eaff00 0 7px, #111214 7px 14px);"></div>
        <div class="absolute inset-0 opacity-20" style="background-image: linear-gradient(to right, rgba(255,255,255,0.2) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.2) 1px, transparent 1px); background-size: 22px 22px;"></div>
        <div class="relative px-3.5 py-2 bg-[#f1f1eb] text-[#0c0d0e] border-l-4 border-[#eaff00] shadow-lg">
          <div class="text-[8px] font-mono font-black tracking-widest bg-[#141518] text-[#eaff00] inline-block px-1.5 py-0.5 mb-0.5">EF // 00</div>
          <div class="text-[11px] font-mono font-black tracking-wider">[ PROTOCOL: FORBIDDEN ]</div>
        </div>
      </div>
    `,
    load: async () => (await import("./endfield_transition")).playEndfieldTransition,
  },
  {
    id: "zzz",
    name: "Zenless Zone Zero",
    tag: "Random Play",
    description:
      "Staggered 4×3 retro CRT TV-monitor array, Bangboo screens, VHS RGB jitter, and caution tape.",
    accentHex: "#d4ff00",
    previewHtml: `
      <div class="relative w-full h-32 rounded-xl overflow-hidden bg-[#08080b] border border-[#d4ff00]/40 flex items-center justify-center">
        <div class="absolute inset-1 grid grid-cols-4 grid-rows-3 gap-1 opacity-75">
          <div class="rounded bg-[#18181f] border border-[#2a2a35]"></div>
          <div class="rounded bg-[#1a1f0c] border border-[#d4ff00]/45 flex items-center justify-center text-[7px] font-mono font-black text-[#d4ff00]">&gt; &lt;</div>
          <div class="rounded bg-[#18181f] border border-white/20"></div>
          <div class="rounded bg-[#22110c] border border-[#ff5a1f]/50"></div>
          <div class="rounded bg-[#220d22] border border-[#ff2bd6]/50"></div>
          <div class="rounded bg-[#0d1d22] border border-[#22d3ee]/45"></div>
          <div class="rounded bg-[#18181f] border border-[#2a2a35]"></div>
          <div class="rounded bg-[#1a1f0c] border border-[#d4ff00]/45"></div>
          <div class="rounded bg-[#22110c] border border-[#ff5a1f]/50"></div>
          <div class="rounded bg-[#18181f] border border-white/20"></div>
          <div class="rounded bg-[#220d22] border border-[#ff2bd6]/50 flex items-center justify-center text-[7px] font-mono font-black text-[#ff2bd6]">•ω•</div>
          <div class="rounded bg-[#18181f] border border-[#2a2a35]"></div>
        </div>
        <div class="relative px-3.5 py-1.5 bg-[#09090b] border-2 border-[#d4ff00]" style="transform: rotate(-4deg) skewX(-8deg); box-shadow: 4px 4px 0 #ff2bd6, -2px -2px 0 #ff5a1f;">
          <div class="text-[7px] font-mono font-black bg-[#d4ff00] text-[#09090b] inline-block px-1">HDD v2.0</div>
          <div class="text-xs font-black italic tracking-wider text-white">FORBIDDEN</div>
        </div>
      </div>
    `,
    load: async () => (await import("./zzz_transition")).playZzzTransition,
  },
  {
    id: "genshin_impact",
    name: "Genshin Impact",
    tag: "Teyvat",
    description:
      "Ornate Celestia gates, rotating golden astrolabe, 7 elemental gems, and a 5★ golden wish meteor.",
    accentHex: "#fbbf24",
    previewHtml: `
      <div class="relative w-full h-32 rounded-xl overflow-hidden bg-[#080d22] border border-[#fbbf24]/40 flex items-center justify-center">
        <div class="absolute inset-0" style="background: radial-gradient(circle at 50% 50%, rgba(251,191,36,0.34) 0%, rgba(124,58,237,0.18) 46%, transparent 78%);"></div>
        <div class="absolute w-24 h-24 rounded-full border border-[#fde68a]/55"></div>
        <div class="absolute top-3 right-6 w-20 h-[2px] bg-gradient-to-l from-white via-[#fde68a] to-transparent shadow-[0_0_12px_#fbbf24]" style="transform: rotate(-32deg);"></div>
        <div class="relative text-center" style="font-family: 'Gelasio', Georgia, serif;">
          <div class="text-[11px] text-[#fde047] tracking-[0.22em] leading-none mb-1">✦ ✦ ✦ ✦ ✦</div>
          <div class="text-xs font-bold tracking-[0.18em] text-[#fffdf5]" style="text-shadow: 0 0 12px rgba(251,191,36,0.75);">FORBIDDEN MODE</div>
          <div class="mt-1.5 flex items-center justify-center gap-1.5">
            <span class="w-1.5 h-1.5 bg-[#34d399]" style="transform: rotate(45deg);"></span>
            <span class="w-1.5 h-1.5 bg-[#f59e0b]" style="transform: rotate(45deg);"></span>
            <span class="w-1.5 h-1.5 bg-[#c084fc]" style="transform: rotate(45deg);"></span>
            <span class="w-1.5 h-1.5 bg-[#38bdf8]" style="transform: rotate(45deg);"></span>
            <span class="w-1.5 h-1.5 bg-[#f97316]" style="transform: rotate(45deg);"></span>
          </div>
        </div>
      </div>
    `,
    load: async () => (await import("./genshin_transition")).playGenshinTransition,
  },
  {
    id: "honkai_star_rail",
    name: "Honkai: Star Rail",
    tag: "Astral Express",
    description:
      "3D radial hyperspace warp tunnel, slanted orbital rings, and a holographic Star Rail Pass ticket.",
    accentHex: "#f3d082",
    previewHtml: `
      <div class="relative w-full h-32 rounded-xl overflow-hidden bg-[#060918] border border-[#f3d082]/40 flex items-center justify-center">
        <div class="absolute inset-0" style="background: radial-gradient(circle at 35% 40%, rgba(56,189,248,0.28) 0%, transparent 55%), radial-gradient(circle at 68% 60%, rgba(232,121,249,0.24) 0%, transparent 55%);"></div>
        <div class="relative flex items-stretch border border-[#f3d082] bg-[#0a0e24]/95 shadow-[0_0_20px_rgba(243,208,130,0.3)]" style="clip-path: polygon(8px 0, calc(100% - 8px) 0, 100% 8px, 100% calc(100% - 8px), calc(100% - 8px) 100%, 8px 100%, 0 calc(100% - 8px), 0 8px);">
          <div class="px-2.5 py-2 flex flex-col items-center justify-center bg-gradient-to-b from-[#fce39d] to-[#d49e38] text-[#14100a]">
            <span class="text-xs leading-none">✦</span>
            <span class="text-[7px] font-mono font-black tracking-wider mt-0.5">5★ PASS</span>
          </div>
          <div class="px-3.5 py-2 border-l border-dashed border-[#f3d082]/60 text-left">
            <div class="text-[7px] font-mono font-bold tracking-[0.18em] text-[#f3d082]">ASTRAL EXPRESS</div>
            <div class="text-[11px] font-black tracking-[0.12em] text-white mt-0.5">WARP JUMP</div>
          </div>
        </div>
      </div>
    `,
    load: async () => (await import("./hsr_transition")).playHsrTransition,
  },
  {
    id: "umamusume",
    name: "Umamusume: Pretty Derby",
    tag: "Tracen Turf",
    description:
      "Checkered starting gates, spinning 3★ rainbow sunburst, winged golden horseshoe, and confetti burst.",
    accentHex: "#4ade80",
    previewHtml: `
      <div class="relative w-full h-32 rounded-xl overflow-hidden bg-[#0e291c] border border-[#4ade80]/40 flex items-center justify-center">
        <div class="absolute inset-0 opacity-30" style="background: repeating-linear-gradient(-18deg, rgba(74,222,128,0.35) 0 14px, transparent 14px 28px);"></div>
        <div class="absolute inset-x-0 top-0 h-2" style="background-color: #fff; background-image: conic-gradient(#111827 90deg, #fff 90deg 180deg, #111827 180deg 270deg, #fff 270deg); background-size: 8px 8px;"></div>
        <div class="absolute inset-x-0 bottom-0 h-2" style="background-color: #fff; background-image: conic-gradient(#111827 90deg, #fff 90deg 180deg, #111827 180deg 270deg, #fff 270deg); background-size: 8px 8px;"></div>
        <div class="relative p-[2.5px] rounded-lg shadow-lg" style="background: linear-gradient(90deg, #f43f5e, #facc15, #4ade80, #38bdf8, #c084fc); transform: skewX(-10deg);">
          <div class="px-3.5 py-1.5 rounded-[6px] bg-white text-center">
            <div style="transform: skewX(10deg);">
              <div class="text-[8px] font-mono font-black tracking-wider text-[#15803d]">G1 // ★★★ GATE OPEN</div>
              <div class="text-xs font-black italic text-[#13222b]">FORBIDDEN <span class="text-[#ec4899]">MODE</span></div>
            </div>
          </div>
        </div>
      </div>
    `,
    load: async () => (await import("./umamusume_transition")).playUmamusumeTransition,
  },
];

let lastRandomStyle: ForbiddenAnimationStyle | null = null;
let activeRandomSessionStyle: ForbiddenAnimationStyle | null = null;

function pickRandomAnimationOption(): ForbiddenAnimationOption {
  const pool = FORBIDDEN_ANIMATIONS.filter((item) => item.id !== "random");
  const candidates =
    pool.length > 1 && lastRandomStyle
      ? pool.filter((item) => item.id !== lastRandomStyle)
      : pool;
  const picked = candidates[Math.floor(Math.random() * candidates.length)] ?? pool[0];
  lastRandomStyle = picked.id;
  return picked;
}

function resolveRandomForTransition(entering: boolean): ForbiddenAnimationOption {
  if (entering) {
    const picked = pickRandomAnimationOption();
    activeRandomSessionStyle = picked.id;
    return picked;
  }

  const sessionId = activeRandomSessionStyle;
  activeRandomSessionStyle = null;
  if (sessionId) {
    const matched = FORBIDDEN_ANIMATIONS.find(
      (item) => item.id === sessionId && item.id !== "random"
    );
    if (matched) return matched;
  }
  return pickRandomAnimationOption();
}

export function resolveForbiddenAnimationStyle(config: {
  forbidden_animation?: ForbiddenAnimationStyle;
  nekopara_forbidden_animation?: boolean;
}): ForbiddenAnimationStyle {
  if (
    (!config.forbidden_animation || config.forbidden_animation === "default") &&
    config.nekopara_forbidden_animation
  ) {
    return "nekopara";
  }
  if (
    config.forbidden_animation &&
    FORBIDDEN_ANIMATIONS.some((item) => item.id === config.forbidden_animation)
  ) {
    return config.forbidden_animation;
  }
  return "default";
}

export async function playForbiddenAnimationById(
  style: ForbiddenAnimationStyle,
  entering: boolean,
  onMidpoint: () => void,
  options?: { skipAnimation?: boolean }
): Promise<void> {
  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (reduceMotion || options?.skipAnimation) {
    if (!entering) activeRandomSessionStyle = null;
    onMidpoint();
    return;
  }

  document
    .querySelectorAll("[data-forbidden-transition], #fbd-transition-root, #nkp-transition-root")
    .forEach((el) => el.remove());

  const entry =
    style === "random"
      ? resolveRandomForTransition(entering)
      : FORBIDDEN_ANIMATIONS.find((item) => item.id === style) ??
        FORBIDDEN_ANIMATIONS.find((item) => item.id === "default") ??
        FORBIDDEN_ANIMATIONS[0];
  if (style !== "random" && !entering) {
    activeRandomSessionStyle = null;
  }
  const play = await entry.load();
  await play(entering, onMidpoint, options);
}
