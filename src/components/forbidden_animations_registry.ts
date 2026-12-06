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
];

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

  const entry =
    FORBIDDEN_ANIMATIONS.find((item) => item.id === style) ?? FORBIDDEN_ANIMATIONS[0];
  const play = await entry.load();
  await play(entering, onMidpoint, options);
}
