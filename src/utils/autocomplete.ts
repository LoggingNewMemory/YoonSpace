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

export type AutocompleteKind = "history" | "bookmark" | "tab" | "search" | "calculator";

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

export interface LocalSuggestionOptions {
  allowShortcuts?: boolean;
}

interface ShortcutEntry {
  prefix: string;
  target: string;
  hits: number;
  lastUsed: number;
}

const SEARCH_HISTORY_KEY = "yoonspace_search_history_v1";
const MAX_SEARCH_ENTRIES = 40;
const SHORTCUTS_KEY = "yoonspace_ac_shortcuts_v1";
const MAX_SHORTCUT_ENTRIES = 100;

let cachedSearchQueries: string[] | null = null;
let cachedShortcuts: ShortcutEntry[] | null = null;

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

function loadShortcuts(): ShortcutEntry[] {
  if (cachedShortcuts) return cachedShortcuts;
  try {
    const raw = localStorage.getItem(SHORTCUTS_KEY);
    if (!raw) return (cachedShortcuts = []);
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return (cachedShortcuts = []);
    cachedShortcuts = parsed.filter(
      (e): e is ShortcutEntry =>
        Boolean(e) &&
        typeof e.prefix === "string" &&
        typeof e.target === "string" &&
        typeof e.hits === "number" &&
        typeof e.lastUsed === "number"
    );
    return cachedShortcuts;
  } catch {
    return (cachedShortcuts = []);
  }
}

function saveShortcuts(entries: ShortcutEntry[]): void {
  cachedShortcuts = entries;
  try {
    localStorage.setItem(SHORTCUTS_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage quota errors
  }
}

export function recordAutocompleteShortcut(rawPrefix: string, targetValue: string): void {
  const prefix = rawPrefix.trim().toLowerCase();
  const target = targetValue.trim().toLowerCase();
  if (prefix.length < 2 || prefix.length > 80 || !target) return;

  const entries = [...loadShortcuts()];
  const now = Date.now();
  const existingIdx = entries.findIndex((e) => e.prefix === prefix && e.target === target);

  if (existingIdx >= 0) {
    const cur = entries[existingIdx];
    entries[existingIdx] = {
      ...cur,
      hits: Math.min(999, cur.hits + 1),
      lastUsed: now,
    };
  } else {
    entries.push({ prefix, target, hits: 1, lastUsed: now });
  }

  if (entries.length > MAX_SHORTCUT_ENTRIES) {
    entries.sort((a, b) => b.hits * 100000 + b.lastUsed - (a.hits * 100000 + a.lastUsed));
    entries.length = MAX_SHORTCUT_ENTRIES;
  }
  saveShortcuts(entries);
}

function getShortcutBoostMap(queryLower: string): Map<string, number> {
  const boosts = new Map<string, number>();
  if (queryLower.length < 2) return boosts;
  const now = Date.now();
  for (const s of loadShortcuts()) {
    let mult = 0;
    if (s.prefix === queryLower) {
      mult = 1;
    } else if (s.prefix.startsWith(queryLower) || queryLower.startsWith(s.prefix)) {
      mult = 0.55;
    }
    if (mult === 0) continue;

    const ageDays = Math.max(0, (now - s.lastUsed) / 86_400_000);
    const recencyFactor = 1 / (1 + ageDays * 0.08);
    const boost = Math.round((180 + Math.min(240, s.hits * 48)) * mult * recencyFactor);
    const prev = boosts.get(s.target) ?? 0;
    if (boost > prev) boosts.set(s.target, boost);
  }
  return boosts;
}

// Safe recursive-descent arithmetic evaluator (never uses eval/Function)
export function evaluateArithmeticExpression(
  raw: string
): { expression: string; answer: string } | null {
  const expr = raw.trim();
  if (expr.length < 3 || expr.length > 100) return null;
  if (!/^[0-9+\-*/%^().\s]+$/.test(expr)) return null;
  // Require at least one binary-capable operator and a digit so plain numbers don't trigger
  if (!/[+*/%^]|(?<=\d)\s*-\s*\d/.test(expr)) return null;

  let pos = 0;
  const skipWs = () => {
    while (pos < expr.length && expr[pos] === " ") pos++;
  };

  const parseExpr = (): number => {
    let left = parseTerm();
    while (true) {
      skipWs();
      const ch = expr[pos];
      if (ch === "+" || ch === "-") {
        pos++;
        const right = parseTerm();
        left = ch === "+" ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  };

  const parseTerm = (): number => {
    let left = parsePower();
    while (true) {
      skipWs();
      const ch = expr[pos];
      if (ch === "*" || ch === "/" || ch === "%") {
        pos++;
        const right = parsePower();
        if ((ch === "/" || ch === "%") && right === 0) return NaN;
        left = ch === "*" ? left * right : ch === "/" ? left / right : left % right;
      } else {
        break;
      }
    }
    return left;
  };

  const parsePower = (): number => {
    const base = parseUnary();
    skipWs();
    if (expr[pos] === "^") {
      pos++;
      return Math.pow(base, parsePower());
    }
    return base;
  };

  const parseUnary = (): number => {
    skipWs();
    if (expr[pos] === "+") {
      pos++;
      return parseUnary();
    }
    if (expr[pos] === "-") {
      pos++;
      return -parseUnary();
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    skipWs();
    if (expr[pos] === "(") {
      pos++;
      const val = parseExpr();
      skipWs();
      if (expr[pos] !== ")") return NaN;
      pos++;
      return val;
    }
    const start = pos;
    let dots = 0;
    while (pos < expr.length && ((expr[pos] >= "0" && expr[pos] <= "9") || expr[pos] === ".")) {
      if (expr[pos] === ".") dots++;
      if (dots > 1) return NaN;
      pos++;
    }
    if (pos === start) return NaN;
    const num = Number(expr.slice(start, pos));
    return Number.isFinite(num) ? num : NaN;
  };

  const result = parseExpr();
  skipWs();
  if (pos !== expr.length || !Number.isFinite(result)) return null;

  // Trim floating-point noise (e.g. 0.1 + 0.2 -> 0.3)
  const formatted = Number.isInteger(result)
    ? String(result)
    : Number(result.toPrecision(12)).toString();
  return { expression: expr, answer: formatted };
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

function fuzzySubsequenceScore(queryLower: string, targetLower: string): number {
  if (queryLower.length < 3 || targetLower.length < queryLower.length) return -1;
  let qi = 0;
  let firstIdx = -1;
  let lastIdx = -1;
  let consecutive = 0;
  let boundaryHits = 0;

  for (let ti = 0; ti < targetLower.length && qi < queryLower.length; ti++) {
    if (targetLower[ti] === queryLower[qi]) {
      if (firstIdx < 0) firstIdx = ti;
      if (lastIdx === ti - 1) consecutive++;
      if (ti === 0 || /[\s./_-]/.test(targetLower[ti - 1])) boundaryHits++;
      lastIdx = ti;
      qi++;
    }
  }

  if (qi !== queryLower.length) return -1;
  const span = lastIdx - firstIdx + 1;
  if (span > queryLower.length * 4) return -1;

  const compactness = Math.round((queryLower.length / span) * 32);
  return 10 + compactness + consecutive * 6 + boundaryHits * 5;
}

function matchScore(queryLower: string, target: string, baseBoost: number): number {
  if (!queryLower) return baseBoost;
  const lower = target.toLowerCase();
  if (lower === queryLower) return baseBoost + 500;
  if (lower.startsWith(queryLower)) return baseBoost + 320;
  if (lower.includes(` ${queryLower}`)) return baseBoost + 210;
  const subIdx = lower.indexOf(queryLower);
  if (subIdx >= 0) return baseBoost + Math.max(40, 160 - subIdx * 2);
  const fuzzy = fuzzySubsequenceScore(queryLower, lower);
  return fuzzy >= 0 ? baseBoost + Math.min(65, fuzzy) : -1;
}

export function getLocalSuggestions(
  rawQuery: string,
  bookmarks: BookmarkItem[],
  tabs: MinimizedTab[],
  maxResults = 8,
  historyItems?: HistoryItem[],
  options?: LocalSuggestionOptions
): AutocompleteItem[] {
  const q = rawQuery.trim().toLowerCase();
  const seen = new Set<string>();
  const candidates: AutocompleteItem[] = [];
  const shortcutBoosts =
    options?.allowShortcuts !== false ? getShortcutBoostMap(q) : new Map<string, number>();

  const math = evaluateArithmeticExpression(rawQuery);
  if (math) {
    candidates.push({
      id: `calc:${math.expression}`,
      value: math.answer,
      title: `= ${math.answer}`,
      subtitle: math.expression,
      kind: "calculator",
      score: 980,
    });
  }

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
    const match = Math.max(s1, s2, s3);
    if (match <= 0) return;
    const dedupeKey = item.value.toLowerCase();
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);
    const shortcutBoost = shortcutBoosts.get(dedupeKey) ?? 0;
    candidates.push({ ...item, score: match + shortcutBoost });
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
    if (item.kind === "search" || item.kind === "bookmark" || item.kind === "calculator") continue;
    if (!isLikelyUrlInput(item.value) && !/^https?:\/\//i.test(item.value)) continue;
    const match = tryMatch(item);
    if (match) return match;
  }
  return null;
}
