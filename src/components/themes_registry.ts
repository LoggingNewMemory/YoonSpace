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

import type { YoonSpaceTheme } from "../types";

export interface YoonSpaceThemeOption {
  id: YoonSpaceTheme;
  name: string;
  tag: string;
  description: string;
  accentHex: string;
  swatches: [string, string, string];
  previewHtml: string;
}

interface AccentPreview {
  accent: string;
  accentSoft: string;
  onAccent: string;
}

function buildMiniBrowserPreview(p: AccentPreview, swatches: [string, string, string]): string {
  return `
    <div
      data-theme-preview="1"
      class="relative w-full h-32 rounded-xl overflow-hidden flex flex-col select-none"
      style="background-color: #131313; border: 1px solid #303034;"
    >
      <!-- Mini titlebar strip -->
      <div
        class="flex items-center justify-between px-2.5 shrink-0"
        style="height: 18px; background-color: #0e0e0e; border-bottom: 1px solid #26262a;"
      >
        <div class="flex items-center gap-1.5">
          <span style="width: 6px; height: 6px; border-radius: 9999px; background: ${p.accent}; display: inline-block;"></span>
          <span style="font-size: 7px; font-weight: 700; color: #e5e2e1; letter-spacing: 0.04em;">YoonSpace</span>
          <span style="font-size: 6px; padding: 1px 4px; border-radius: 3px; background: #202020; color: ${p.accentSoft}; border: 1px solid #303034;">RAM</span>
        </div>
        <div class="flex items-center gap-1">
          <span style="width: 5px; height: 5px; border-radius: 9999px; background: #303034;"></span>
          <span style="width: 5px; height: 5px; border-radius: 9999px; background: #303034;"></span>
          <span style="width: 5px; height: 5px; border-radius: 9999px; background: #7f2d2d;"></span>
        </div>
      </div>

      <!-- Mini omnibar row -->
      <div
        class="flex items-center justify-center px-3 shrink-0"
        style="height: 19px; background-color: #1b1b1c; border-bottom: 1px solid #26262a;"
      >
        <div
          class="flex items-center px-2"
          style="width: 62%; height: 11px; border-radius: 4px; background-color: #202020; border: 1px solid ${p.accent}99;"
        >
          <span style="width: 45%; height: 2px; border-radius: 9999px; background: ${p.accentSoft}; opacity: 0.75;"></span>
        </div>
      </div>

      <!-- Mini body: dock + welcome canvas -->
      <div class="flex flex-1 min-h-0">
        <!-- Mini sidebar dock -->
        <div
          class="flex flex-col items-center justify-between py-2 shrink-0"
          style="width: 24px; background-color: #0e0e0e; border-right: 1px solid #26262a;"
        >
          <div class="flex flex-col items-center gap-1.5">
            <span style="width: 12px; height: 12px; border-radius: 4px; background: ${p.accent}28; border: 1px solid ${p.accent}; display: block;"></span>
            <span style="width: 12px; height: 12px; border-radius: 4px; background: #202020; border: 1px solid #303034; display: block;"></span>
            <span style="width: 12px; height: 12px; border-radius: 4px; background: #202020; display: block;"></span>
          </div>
          <span style="width: 10px; height: 10px; border-radius: 3px; background: #202020; display: block;"></span>
        </div>

        <!-- Mini welcome area (flat Default dark) -->
        <div
          class="relative flex-1 flex flex-col items-center justify-center gap-2 px-4"
          style="background-color: #131313;"
        >
          <div style="font-size: 10px; font-weight: 800; letter-spacing: 0.02em; color: #e5e2e1; line-height: 1;">
            Welcome to <span style="color: ${p.accent};">YoonSpace</span>
          </div>
          <div
            class="flex items-center px-2"
            style="width: 68%; height: 15px; border-radius: 6px; background-color: #2a2a2a; border: 1px solid ${p.accent}aa;"
          >
            <span style="font-size: 7px; font-weight: 800; color: ${p.accentSoft}; margin-right: 4px;">&gt;</span>
            <span style="width: 48%; height: 2px; border-radius: 9999px; background: #e5e2e1; opacity: 0.25;"></span>
          </div>
          <div class="flex items-center gap-1">
            <span style="font-size: 5.5px; font-weight: 800; padding: 1.5px 6px; border-radius: 9999px; background: ${p.accent}; color: ${p.onAccent};">Google</span>
            <span style="font-size: 5.5px; padding: 1.5px 5px; border-radius: 9999px; background: #202020; color: ${p.accentSoft}; border: 1px solid #303034;">GitHub</span>
            <span style="font-size: 5.5px; padding: 1.5px 5px; border-radius: 9999px; background: #202020; color: ${p.accentSoft}; border: 1px solid #303034;">Docs</span>
          </div>

          <!-- Palette swatch dots -->
          <div
            class="absolute bottom-1.5 right-2 flex items-center gap-1 px-1.5 py-0.5 rounded-full"
            style="background: rgba(0,0,0,0.45); border: 1px solid rgba(255,255,255,0.1);"
          >
            ${swatches
              .map(
                (hex) =>
                  `<span style="width: 6px; height: 6px; border-radius: 9999px; background: ${hex}; display: block;"></span>`
              )
              .join("")}
          </div>
        </div>
      </div>
    </div>
  `;
}

export const YOONSPACE_THEMES: YoonSpaceThemeOption[] = [
  {
    id: "default",
    name: "Default (YoonSpace)",
    tag: "Nam Ha-Yoon",
    description: "They thought it's Claude theme, but no. It's Nam Ha-Yoon",
    accentHex: "#f85e2a",
    swatches: ["#131313", "#f85e2a", "#ffb59e"],
    previewHtml: buildMiniBrowserPreview(
      { accent: "#f85e2a", accentSoft: "#ffb59e", onAccent: "#521300" },
      ["#131313", "#f85e2a", "#ffb59e"]
    ),
  },
  {
    id: "nekopara",
    name: "Nekopara",
    tag: "Patisserie",
    description: "Strawberry-pink and vanilla-blush accent highlights.",
    accentHex: "#f472b6",
    swatches: ["#131313", "#f472b6", "#ffd6e8"],
    previewHtml: buildMiniBrowserPreview(
      { accent: "#f472b6", accentSoft: "#ffd6e8", onAccent: "#280718" },
      ["#131313", "#f472b6", "#ffd6e8"]
    ),
  },
  {
    id: "blue_archive",
    name: "Blue Archive",
    tag: "SCHALE",
    description: "Arona sky-blue accents with a soft 3★ pink progress gleam.",
    accentHex: "#38bdf8",
    swatches: ["#131313", "#38bdf8", "#f472b6"],
    previewHtml: buildMiniBrowserPreview(
      { accent: "#38bdf8", accentSoft: "#bae6fd", onAccent: "#041524" },
      ["#131313", "#38bdf8", "#f472b6"]
    ),
  },
  {
    id: "arknights",
    name: "Arknights",
    tag: "PRTS",
    description: "Rhodes Island tactical cyan accents and cool steel labels.",
    accentHex: "#22d3ee",
    swatches: ["#131313", "#22d3ee", "#a5f3fc"],
    previewHtml: buildMiniBrowserPreview(
      { accent: "#22d3ee", accentSoft: "#a5f3fc", onAccent: "#041317" },
      ["#131313", "#22d3ee", "#a5f3fc"]
    ),
  },
  {
    id: "arknights_endfield",
    name: "Arknights: Endfield",
    tag: "Talos-II",
    description: "Endfield industrial acid-yellow accents with crisp muted-stone tints.",
    accentHex: "#eaff00",
    swatches: ["#131313", "#eaff00", "#f5ff8a"],
    previewHtml: buildMiniBrowserPreview(
      { accent: "#eaff00", accentSoft: "#f5ff8a", onAccent: "#0c0d0e" },
      ["#131313", "#eaff00", "#f5ff8a"]
    ),
  },
  {
    id: "zzz",
    name: "Zenless Zone Zero",
    tag: "Random Play",
    description: "Streetpunk acid-lime accents with hyper-orange and magenta progress sheen.",
    accentHex: "#d4ff00",
    swatches: ["#131313", "#d4ff00", "#ff5a1f"],
    previewHtml: buildMiniBrowserPreview(
      { accent: "#d4ff00", accentSoft: "#e9ff70", onAccent: "#09090b" },
      ["#131313", "#d4ff00", "#ff5a1f"]
    ),
  },
  {
    id: "genshin_impact",
    name: "Genshin Impact",
    tag: "Teyvat",
    description: "Radiant 5★ wish gold and warm champagne accent highlights.",
    accentHex: "#fbbf24",
    swatches: ["#131313", "#fbbf24", "#fde68a"],
    previewHtml: buildMiniBrowserPreview(
      { accent: "#fbbf24", accentSoft: "#fde68a", onAccent: "#1c1303" },
      ["#131313", "#fbbf24", "#fde68a"]
    ),
  },
  {
    id: "honkai_star_rail",
    name: "Honkai: Star Rail",
    tag: "Astral Express",
    description: "Star Rail Pass champagne-gold accents with cyan-violet progress glow.",
    accentHex: "#f3d082",
    swatches: ["#131313", "#f3d082", "#38bdf8"],
    previewHtml: buildMiniBrowserPreview(
      { accent: "#f3d082", accentSoft: "#fae4b0", onAccent: "#14100a" },
      ["#131313", "#f3d082", "#38bdf8"]
    ),
  },
  {
    id: "umamusume",
    name: "Umamusume: Pretty Derby",
    tag: "Tracen Turf",
    description: "Vibrant turf emerald accents with gold-to-pink progress shimmer.",
    accentHex: "#4ade80",
    swatches: ["#131313", "#4ade80", "#ec4899"],
    previewHtml: buildMiniBrowserPreview(
      { accent: "#4ade80", accentSoft: "#bbf7d0", onAccent: "#052010" },
      ["#131313", "#4ade80", "#ec4899"]
    ),
  },
];

export function resolveYoonSpaceTheme(theme?: YoonSpaceTheme): YoonSpaceTheme {
  if (theme && YOONSPACE_THEMES.some((item) => item.id === theme)) {
    return theme;
  }
  return "default";
}

export function getYoonSpaceThemeOption(theme?: YoonSpaceTheme): YoonSpaceThemeOption {
  const id = resolveYoonSpaceTheme(theme);
  return YOONSPACE_THEMES.find((item) => item.id === id) ?? YOONSPACE_THEMES[0];
}

export function applyYoonSpaceTheme(theme?: YoonSpaceTheme): YoonSpaceTheme {
  const id = resolveYoonSpaceTheme(theme);
  if (id === "default") {
    delete document.documentElement.dataset.theme;
  } else {
    document.documentElement.dataset.theme = id;
  }
  return id;
}
