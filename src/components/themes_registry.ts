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

interface PreviewPalette {
  chrome: string;
  chromeAlt: string;
  base: string;
  card: string;
  border: string;
  accent: string;
  accentSoft: string;
  onAccent: string;
  text: string;
  topLine: string;
  canvasBg: string;
  canvasSize?: string;
}

function buildMiniBrowserPreview(p: PreviewPalette, swatches: [string, string, string]): string {
  const sizeCss = p.canvasSize ? `background-size: ${p.canvasSize};` : "";
  return `
    <div
      data-theme-preview="1"
      class="relative w-full h-32 rounded-xl overflow-hidden flex flex-col select-none"
      style="background-color: ${p.base}; border: 1px solid ${p.border};"
    >
      <!-- Top signature accent hairline -->
      <div style="height: 2.5px; width: 100%; background: ${p.topLine}; flex-shrink: 0;"></div>

      <!-- Mini titlebar strip -->
      <div
        class="flex items-center justify-between px-2.5 shrink-0"
        style="height: 18px; background-color: ${p.chrome}; border-bottom: 1px solid ${p.border};"
      >
        <div class="flex items-center gap-1.5">
          <span style="width: 6px; height: 6px; border-radius: 9999px; background: ${p.accent}; display: inline-block;"></span>
          <span style="font-size: 7px; font-weight: 700; color: ${p.text}; letter-spacing: 0.04em;">YoonSpace</span>
          <span style="font-size: 6px; padding: 1px 4px; border-radius: 3px; background: ${p.card}; color: ${p.accentSoft}; border: 1px solid ${p.border};">RAM</span>
        </div>
        <div class="flex items-center gap-1">
          <span style="width: 5px; height: 5px; border-radius: 9999px; background: ${p.border};"></span>
          <span style="width: 5px; height: 5px; border-radius: 9999px; background: ${p.border};"></span>
          <span style="width: 5px; height: 5px; border-radius: 9999px; background: #7f2d2d;"></span>
        </div>
      </div>

      <!-- Mini omnibar row -->
      <div
        class="flex items-center justify-center px-3 shrink-0"
        style="height: 19px; background-color: ${p.chromeAlt}; border-bottom: 1px solid ${p.border};"
      >
        <div
          class="flex items-center px-2"
          style="width: 62%; height: 11px; border-radius: 4px; background-color: ${p.card}; border: 1px solid ${p.accent}88;"
        >
          <span style="width: 45%; height: 2px; border-radius: 9999px; background: ${p.accentSoft}; opacity: 0.7;"></span>
        </div>
      </div>

      <!-- Mini body: dock + welcome canvas -->
      <div class="flex flex-1 min-h-0">
        <!-- Mini sidebar dock -->
        <div
          class="flex flex-col items-center justify-between py-2 shrink-0"
          style="width: 24px; background-color: ${p.chrome}; border-right: 1px solid ${p.border};"
        >
          <div class="flex flex-col items-center gap-1.5">
            <span style="width: 12px; height: 12px; border-radius: 4px; background: ${p.accent}28; border: 1px solid ${p.accent}; display: block;"></span>
            <span style="width: 12px; height: 12px; border-radius: 4px; background: ${p.card}; border: 1px solid ${p.border}; display: block;"></span>
            <span style="width: 12px; height: 12px; border-radius: 4px; background: ${p.card}; display: block;"></span>
          </div>
          <span style="width: 10px; height: 10px; border-radius: 3px; background: ${p.card}; display: block;"></span>
        </div>

        <!-- Mini welcome area -->
        <div
          class="relative flex-1 flex flex-col items-center justify-center gap-2 px-4"
          style="background-color: ${p.base}; background-image: ${p.canvasBg}; ${sizeCss}"
        >
          <div style="font-size: 10px; font-weight: 800; letter-spacing: 0.02em; color: ${p.text}; line-height: 1;">
            Welcome to <span style="color: ${p.accent};">YoonSpace</span>
          </div>
          <div
            class="flex items-center px-2"
            style="width: 68%; height: 15px; border-radius: 6px; background-color: ${p.card}; border: 1px solid ${p.border}; box-shadow: 0 4px 12px rgba(0,0,0,0.35);"
          >
            <span style="font-size: 7px; font-weight: 800; color: ${p.accentSoft}; margin-right: 4px;">&gt;</span>
            <span style="width: 48%; height: 2px; border-radius: 9999px; background: ${p.text}; opacity: 0.25;"></span>
          </div>
          <div class="flex items-center gap-1">
            <span style="font-size: 5.5px; font-weight: 800; padding: 1.5px 6px; border-radius: 9999px; background: ${p.accent}; color: ${p.onAccent};">Google</span>
            <span style="font-size: 5.5px; padding: 1.5px 5px; border-radius: 9999px; background: ${p.card}; color: ${p.accentSoft}; border: 1px solid ${p.border};">GitHub</span>
            <span style="font-size: 5.5px; padding: 1.5px 5px; border-radius: 9999px; background: ${p.card}; color: ${p.accentSoft}; border: 1px solid ${p.border};">Docs</span>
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
    tag: "Classic",
    description:
      "Signature YoonSpace obsidian carbon surfaces with warm terracotta-orange accents.",
    accentHex: "#f85e2a",
    swatches: ["#131313", "#f85e2a", "#ffb59e"],
    previewHtml: buildMiniBrowserPreview(
      {
        chrome: "#0e0e0e",
        chromeAlt: "#1b1b1c",
        base: "#131313",
        card: "#242426",
        border: "#303034",
        accent: "#f85e2a",
        accentSoft: "#ffb59e",
        onAccent: "#521300",
        text: "#e5e2e1",
        topLine: "transparent",
        canvasBg: "radial-gradient(circle at 50% 40%, rgba(248,94,42,0.08) 0%, transparent 60%)",
      },
      ["#131313", "#f85e2a", "#ffb59e"]
    ),
  },
  {
    id: "nekopara",
    name: "Nekopara",
    tag: "Patisserie",
    description:
      "Midnight plum café surfaces, strawberry-pink highlights, vanilla blush text, and subtle awning stripes.",
    accentHex: "#f472b6",
    swatches: ["#180c24", "#f472b6", "#ffd6e8"],
    previewHtml: buildMiniBrowserPreview(
      {
        chrome: "#13081e",
        chromeAlt: "#1f0f30",
        base: "#180c24",
        card: "#2b1640",
        border: "#462563",
        accent: "#f472b6",
        accentSoft: "#ffd6e8",
        onAccent: "#280718",
        text: "#fdf2f8",
        topLine: "linear-gradient(90deg, #f472b6, #ffd6e8, #c084fc)",
        canvasBg:
          "radial-gradient(circle at 50% 35%, rgba(244,114,182,0.22) 0%, transparent 60%), repeating-linear-gradient(-35deg, transparent 0 10px, rgba(255,214,232,0.06) 10px 20px)",
      },
      ["#180c24", "#f472b6", "#ffd6e8"]
    ),
  },
  {
    id: "blue_archive",
    name: "Blue Archive",
    tag: "SCHALE",
    description:
      "Crisp Kivotos deep navy, Arona sky-blue accents, subtle 3★ pink shimmer, and blueprint grid.",
    accentHex: "#38bdf8",
    swatches: ["#0a172d", "#38bdf8", "#f472b6"],
    previewHtml: buildMiniBrowserPreview(
      {
        chrome: "#071122",
        chromeAlt: "#0c1a32",
        base: "#0a172d",
        card: "#152b4f",
        border: "#254678",
        accent: "#38bdf8",
        accentSoft: "#bae6fd",
        onAccent: "#041524",
        text: "#f0f9ff",
        topLine: "linear-gradient(90deg, #128afa, #38bdf8, #c084fc, #f472b6)",
        canvasBg:
          "radial-gradient(circle at 50% 35%, rgba(56,189,248,0.2) 0%, transparent 58%), linear-gradient(to right, rgba(186,230,253,0.09) 1px, transparent 1px), linear-gradient(to bottom, rgba(186,230,253,0.09) 1px, transparent 1px)",
        canvasSize: "100% 100%, 14px 14px, 14px 14px",
      },
      ["#0a172d", "#38bdf8", "#f472b6"]
    ),
  },
  {
    id: "arknights",
    name: "Arknights",
    tag: "PRTS",
    description:
      "Stark Rhodes Island monochrome obsidian, tactical cyan telemetry accents, and fine crosshatch.",
    accentHex: "#22d3ee",
    swatches: ["#090b0f", "#22d3ee", "#f1f5f9"],
    previewHtml: buildMiniBrowserPreview(
      {
        chrome: "#06070a",
        chromeAlt: "#0d0f14",
        base: "#090b0f",
        card: "#171b24",
        border: "#2a3140",
        accent: "#22d3ee",
        accentSoft: "#a5f3fc",
        onAccent: "#041317",
        text: "#f1f5f9",
        topLine: "linear-gradient(90deg, #22d3ee, #ffffff, #22d3ee)",
        canvasBg:
          "radial-gradient(circle at 50% 35%, rgba(34,211,238,0.18) 0%, transparent 58%), repeating-linear-gradient(-45deg, rgba(255,255,255,0.04) 0 1px, transparent 1px 8px)",
      },
      ["#090b0f", "#22d3ee", "#f1f5f9"]
    ),
  },
  {
    id: "arknights_endfield",
    name: "Arknights: Endfield",
    tag: "Talos-II",
    description:
      "Industrial concrete-black brutalism, acid-yellow hazard trim, off-white type, and sector grid.",
    accentHex: "#eaff00",
    swatches: ["#0d0e10", "#eaff00", "#f1f1eb"],
    previewHtml: buildMiniBrowserPreview(
      {
        chrome: "#090a0b",
        chromeAlt: "#111214",
        base: "#0d0e10",
        card: "#1d1f23",
        border: "#34373d",
        accent: "#eaff00",
        accentSoft: "#f5ff8a",
        onAccent: "#0c0d0e",
        text: "#f1f1eb",
        topLine: "repeating-linear-gradient(-45deg, #eaff00 0 6px, #141518 6px 12px)",
        canvasBg:
          "radial-gradient(circle at 50% 35%, rgba(234,255,0,0.12) 0%, transparent 55%), linear-gradient(to right, rgba(241,241,235,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(241,241,235,0.06) 1px, transparent 1px)",
        canvasSize: "100% 100%, 16px 16px, 16px 16px",
      },
      ["#0d0e10", "#eaff00", "#f1f1eb"]
    ),
  },
  {
    id: "zzz",
    name: "Zenless Zone Zero",
    tag: "Random Play",
    description:
      "Pitch-black CRT chassis, acid-lime highlights, hyper-orange/magenta bar, and scanline texture.",
    accentHex: "#d4ff00",
    swatches: ["#09090d", "#d4ff00", "#ff5a1f"],
    previewHtml: buildMiniBrowserPreview(
      {
        chrome: "#060608",
        chromeAlt: "#0e0e13",
        base: "#09090d",
        card: "#191922",
        border: "#303040",
        accent: "#d4ff00",
        accentSoft: "#e9ff70",
        onAccent: "#09090b",
        text: "#f4f4f5",
        topLine: "linear-gradient(90deg, #d4ff00, #ff5a1f, #ff2bd6)",
        canvasBg:
          "radial-gradient(circle at 26% 35%, rgba(212,255,0,0.15) 0%, transparent 50%), radial-gradient(circle at 76% 68%, rgba(255,43,214,0.15) 0%, transparent 48%), repeating-linear-gradient(to bottom, rgba(0,0,0,0.3) 0 1px, transparent 1px 3px)",
      },
      ["#09090d", "#d4ff00", "#ff5a1f"]
    ),
  },
  {
    id: "genshin_impact",
    name: "Genshin Impact",
    tag: "Teyvat",
    description:
      "Midnight Celestia indigo surfaces, radiant 5★ wish gold accents, champagne text, and starry glow.",
    accentHex: "#fbbf24",
    swatches: ["#0b1026", "#fbbf24", "#fde68a"],
    previewHtml: buildMiniBrowserPreview(
      {
        chrome: "#070b1a",
        chromeAlt: "#0e142c",
        base: "#0b1026",
        card: "#182142",
        border: "#2e3c6e",
        accent: "#fbbf24",
        accentSoft: "#fde68a",
        onAccent: "#1c1303",
        text: "#fffdf5",
        topLine: "linear-gradient(90deg, transparent, #f5d380 25%, #fde68a 50%, #f5d380 75%, transparent)",
        canvasBg:
          "radial-gradient(circle at 50% 35%, rgba(251,191,36,0.22) 0%, transparent 56%), radial-gradient(circle at 78% 72%, rgba(168,85,247,0.16) 0%, transparent 48%)",
      },
      ["#0b1026", "#fbbf24", "#fde68a"]
    ),
  },
  {
    id: "honkai_star_rail",
    name: "Honkai: Star Rail",
    tag: "Astral Express",
    description:
      "Deep cosmic obsidian-blue, Star Rail Pass gold accents, and cyan-violet warp nebula ambiance.",
    accentHex: "#f3d082",
    swatches: ["#070c1e", "#f3d082", "#38bdf8"],
    previewHtml: buildMiniBrowserPreview(
      {
        chrome: "#050814",
        chromeAlt: "#0b1026",
        base: "#070c1e",
        card: "#151e3f",
        border: "#2b3a6e",
        accent: "#f3d082",
        accentSoft: "#fae4b0",
        onAccent: "#14100a",
        text: "#f4f7ff",
        topLine: "linear-gradient(90deg, #38bdf8, #f3d082, #e879f9)",
        canvasBg:
          "radial-gradient(circle at 28% 30%, rgba(56,189,248,0.22) 0%, transparent 52%), radial-gradient(circle at 74% 68%, rgba(232,121,249,0.18) 0%, transparent 52%)",
      },
      ["#070c1e", "#f3d082", "#38bdf8"]
    ),
  },
  {
    id: "umamusume",
    name: "Umamusume: Pretty Derby",
    tag: "Tracen Turf",
    description:
      "Deep emerald night-turf, bright racecourse green accents, rainbow SSR trim, and angled mowing lanes.",
    accentHex: "#4ade80",
    swatches: ["#0a1e15", "#4ade80", "#ec4899"],
    previewHtml: buildMiniBrowserPreview(
      {
        chrome: "#07150f",
        chromeAlt: "#0c2118",
        base: "#0a1e15",
        card: "#153527",
        border: "#265942",
        accent: "#4ade80",
        accentSoft: "#bbf7d0",
        onAccent: "#052010",
        text: "#f0fdf4",
        topLine: "linear-gradient(90deg, #f43f5e, #facc15, #4ade80, #38bdf8, #c084fc)",
        canvasBg:
          "radial-gradient(circle at 50% 35%, rgba(74,222,128,0.2) 0%, transparent 56%), radial-gradient(circle at 80% 72%, rgba(236,72,153,0.14) 0%, transparent 45%), repeating-linear-gradient(-18deg, rgba(74,222,128,0.08) 0 12px, transparent 12px 24px)",
      },
      ["#0a1e15", "#4ade80", "#ec4899"]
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
