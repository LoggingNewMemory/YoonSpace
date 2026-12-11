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

import * as fs from "fs";
import * as path from "path";
import type { HistoryItem, HistoryQueryResult } from "../src/types";

export interface NativeCheckResult {
  matched: boolean;
  redirect?: string;
  exception?: string;
  isTracker: boolean;
}

export interface NativeCosmeticResult {
  hideSelectors: string[];
  forceHideSelectors: string[];
  proceduralActions: string[];
  exceptions: string[];
  injectedScript: string;
  generichide: boolean;
}

export interface NativeHiddenClassIdResult {
  hideSelectors: string[];
  forceHideSelectors: string[];
}

export interface NativeDirStats {
  bytes: number;
  count: number;
}

export interface NativeMemoryStats {
  resident_mb: number;
  total_rss_mb: number;
  shared_mb: number;
  virtual_mb: number;
  parsed_smaps: boolean;
}

export interface NativeVisualizerFrame {
  bars: number[];
  active: boolean;
  peak: number;
}

export interface YoonSpaceNativeAddon {
  // Shield (adblock-rust)
  initEngines(
    mainLists: string[],
    trackerLists: string[],
    resourcesJsonPath: string,
    cacheDir: string
  ): boolean;
  checkUrl(
    url: string,
    sourceUrl: string,
    reqType: string,
    method: string,
    checkTrackers: boolean
  ): NativeCheckResult;
  getCosmeticResources(url: string): NativeCosmeticResult;
  hiddenClassIdSelectors(
    classes: string[],
    ids: string[],
    exceptions: string[]
  ): NativeHiddenClassIdResult;

  // Indexed History Engine
  historyInit(historyPath: string, retentionDays: number, maxEntries: number): number;
  historyRecord(
    id: string,
    url: string,
    title: string,
    visitedAt: number,
    iconUrl: string | null | undefined,
    iconDataUrl: string | null | undefined,
    maxEntries: number
  ): HistoryItem;
  historyUpdateTitle(url: string, title: string): boolean;
  historyList(search: string | null | undefined, limit: number, offset: number): HistoryQueryResult;
  historyDeleteItem(id: string): boolean;
  historyDeleteItems(ids: string[]): number;
  historyClear(cutoffMs: number | null | undefined): number;
  historyFlush(): boolean;

  // Parallel Async Cache Directory Scanner
  scanDirsStats(paths: string[]): Promise<NativeDirStats[]>;

  // Async Linux /proc Telemetry
  collectMemoryTelemetry(seedPids: number[]): Promise<NativeMemoryStats>;

  // Rust Audio Spectrum Visualizer (cava-style)
  visualizerStart(barCount?: number | null): boolean;
  visualizerStop(): boolean;
  visualizerGetFrame(): NativeVisualizerFrame;
}

let cachedAddon: YoonSpaceNativeAddon | null = null;
let loadAttempted = false;

export function getNativeAddon(): YoonSpaceNativeAddon | null {
  if (cachedAddon) return cachedAddon;
  if (loadAttempted) return null;
  loadAttempted = true;

  const candidates = [
    path.join(process.cwd(), "native", "yoonshield.node"),
    path.join(__dirname, "..", "..", "native", "yoonshield.node"),
    path.join(process.resourcesPath || process.cwd(), "native", "yoonshield.node"),
  ];

  for (const p of candidates) {
    if (fs.existsSync(p)) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        cachedAddon = require(p) as YoonSpaceNativeAddon;
        return cachedAddon;
      } catch (err) {
        console.warn(`Failed to load native addon at ${p}:`, err);
      }
    }
  }
  return null;
}
