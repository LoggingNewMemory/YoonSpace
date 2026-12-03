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

import { getCachedFaviconSync, getFallbackIcon } from "./favicon";

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export function renderSiteLogoHtml(
  url: string,
  dataUrl?: string,
  sizeClass = "w-8 h-8",
  iconSize = "18px",
  boxClass = "rounded-lg bg-[#242428] border-[#323238]"
): string {
  const src = dataUrl || getCachedFaviconSync(url);
  const fallback = getFallbackIcon(url);
  return `
    <div class="${sizeClass} ${boxClass} border flex items-center justify-center overflow-hidden shrink-0 select-none">
      ${
        src
          ? `<img src="${escapeHtml(src)}" alt="" draggable="false" class="w-4/5 h-4/5 object-contain rounded-sm pointer-events-none" onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='flex';" />`
          : ""
      }
      <span class="material-symbols-outlined text-[#ffb59e] items-center justify-center pointer-events-none" style="font-size: ${iconSize}; ${src ? "display: none;" : "display: flex;"}">
        ${fallback}
      </span>
    </div>
  `;
}
