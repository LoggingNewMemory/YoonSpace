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

import type { BookmarkItem, HistoryItem, MinimizedTab } from "../types";

export type AutocompleteKind = "history" | "bookmark" | "tab" | "search";

export interface AutocompleteItem {
  id: string;
  value: string;
  title: string;
  subtitle?: string;
  kind: AutocompleteKind;
  tabId?: string;
  removable?: boolean;
  score: number;
}

const SEARCH_HISTORY_KEY = "yoonspace_search_history_v1";
const MAX_SEARCH_ENTRIES = 40;

let cachedSearchQueries: string[] | null = null;

function loadSearchQueries(): string[] {
  if (cachedSearchQueries) return cachedSearchQueries;
  try {
    const raw = localStorage.getItem(SEARCH_HISTORY_KEY);
    if (!raw) return (cachedSearchQueries = []);
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return (cachedSearchQueries = []);
    cachedSearchQueries = parsed
      .map((item) => (typeof item === "string" ? item : item?.kind === "search" ? item.value : ""))
      .filter((s): s is string => typeof s === "string" && s.length > 0);
    return cachedSearchQueries;
  } catch {
    return (cachedSearchQueries = []);
  }
}

function saveSearchQueries(queries: string[]): void {
  cachedSearchQueries = queries;
  try {
    localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(queries));
  } catch {
    // Ignore storage quota errors
  }
}

export function isLikelyUrlInput(input: string): boolean {
  const trimmed = input.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//i.test(trimmed)) return true;
  if (/^(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0)(:\d+)?(\/.*)?$/i.test(trimmed)) return true;
  return /^([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}(:\d+)?(\/.*)?$/.test(trimmed);
}

function stripProtocol(url: string): string {
  return url.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/+$/, "");
}

export function recordSearchHistory(rawInput: string, _resolvedUrl?: string, _title?: string): void {
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.length > 500 || isLikelyUrlInput(trimmed)) return;
  const key = trimmed.toLowerCase();
  const next = [trimmed, ...loadSearchQueries().filter((q) => q.toLowerCase() !== key)].slice(0, MAX_SEARCH_ENTRIES);
  saveSearchQueries(next);
}

export function removeSearchHistory(value: string): void {
  const key = value.trim().toLowerCase();
  saveSearchQueries(loadSearchQueries().filter((q) => q.toLowerCase() !== key));
}

function matchScore(queryLower: string, target: string, baseBoost: number): number {
  if (!queryLower) return baseBoost;
  const lower = target.toLowerCase();
  if (lower === queryLower) return baseBoost + 500;
  if (lower.startsWith(queryLower)) return baseBoost + 320;
  if (lower.includes(` ${queryLower}`)) return baseBoost + 210;
  const subIdx = lower.indexOf(queryLower);
  return subIdx >= 0 ? baseBoost + Math.max(40, 160 - subIdx * 2) : -1;
}

export function getLocalSuggestions(
  rawQuery: string,
  bookmarks: BookmarkItem[],
  tabs: MinimizedTab[],
  maxResults = 8,
  historyItems?: HistoryItem[]
): AutocompleteItem[] {
  const q = rawQuery.trim().toLowerCase();
  const seen = new Set<string>();
  const candidates: AutocompleteItem[] = [];

  const pushCandidate = (
    primary: string,
    secondary: string | undefined,
    baseBoost: number,
    item: Omit<AutocompleteItem, "score">,
    fullUrl?: string
  ) => {
    const s1 = matchScore(q, primary, baseBoost);
    const s2 = secondary ? matchScore(q, secondary, baseBoost - 15) : -1;
    const s3 = fullUrl ? matchScore(q, fullUrl, baseBoost) : -1;
    const score = Math.max(s1, s2, s3);
    if (score <= 0) return;
    const dedupeKey = item.value.toLowerCase();
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);
    candidates.push({ ...item, score });
  };

  for (const bm of bookmarks) {
    const displayUrl = stripProtocol(bm.url);
    pushCandidate(
      displayUrl,
      bm.title,
      420,
      {
        id: `bm:${bm.id}`,
        value: bm.url,
        title: bm.title || displayUrl,
        subtitle: displayUrl,
        kind: "bookmark",
      },
      bm.url
    );
  }

  for (const tab of tabs) {
    const url = tab.url || tab.leftUrl || "";
    const title = tab.title || url;
    const displayUrl = url ? stripProtocol(url) : title;
    pushCandidate(
      displayUrl,
      title,
      240,
      {
        id: `tab:${tab.id}`,
        value: url || title,
        title,
        subtitle: url ? displayUrl : "Open tab",
        kind: "tab",
        tabId: tab.id,
      },
      url
    );
  }

  if (historyItems) {
    for (const h of historyItems) {
      const displayUrl = stripProtocol(h.url);
      pushCandidate(
        displayUrl,
        h.title,
        150 + Math.min(40, h.visit_count * 5),
        {
          id: `hist:${h.id}`,
          value: h.url,
          title: h.title || displayUrl,
          subtitle: displayUrl,
          kind: "history",
        },
        h.url
      );
    }
  }

  for (const query of loadSearchQueries()) {
    pushCandidate(query, undefined, 100, {
      id: `search-hist:${query}`,
      value: query,
      title: query,
      kind: "history",
      removable: true,
    });
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, maxResults);
}

export function getInlineCompletion(
  rawQuery: string,
  items: AutocompleteItem[]
): string | null {
  if (!rawQuery || rawQuery.length < 2) return null;
  const qLower = rawQuery.toLowerCase();
  const hasScheme = /^https?:\/\//i.test(qLower);

  const tryMatch = (item: AutocompleteItem): string | null => {
    const candidate = hasScheme
      ? item.value
      : isLikelyUrlInput(item.value) || /^https?:\/\//i.test(item.value)
      ? stripProtocol(item.value)
      : item.value;
    return candidate.toLowerCase().startsWith(qLower) && candidate.length > rawQuery.length
      ? candidate
      : null;
  };

  for (const item of items) {
    if (item.kind === "bookmark") {
      const match = tryMatch(item);
      if (match) return match;
    }
  }
  for (const item of items) {
    if (item.kind === "search" || item.kind === "bookmark") continue;
    if (!isLikelyUrlInput(item.value) && !/^https?:\/\//i.test(item.value)) continue;
    const match = tryMatch(item);
    if (match) return match;
  }
  return null;
}
