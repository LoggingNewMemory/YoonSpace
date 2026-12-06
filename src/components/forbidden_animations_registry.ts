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
];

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
    onMidpoint();
    return;
  }

  document
    .querySelectorAll("[data-forbidden-transition], #fbd-transition-root, #nkp-transition-root")
    .forEach((el) => el.remove());

  const entry =
    FORBIDDEN_ANIMATIONS.find((item) => item.id === style) ?? FORBIDDEN_ANIMATIONS[0];
  const play = await entry.load();
  await play(entering, onMidpoint, options);
}
