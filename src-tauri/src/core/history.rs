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

use std::collections::HashSet;
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

use super::config::load_config;
use super::favicon_cache::{get_cached_favicon, normalize_site_url};
use super::user_data::get_user_data_dir;
use super::webview::cache::format_bytes;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HistoryItem {
    pub id: String,
    pub url: String,
    pub title: String,
    pub visited_at: u64,
    pub visit_count: u32,
    #[serde(default)]
    pub icon_url: Option<String>,
    #[serde(default)]
    pub icon_data_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HistoryQueryResult {
    pub items: Vec<HistoryItem>,
    pub total: usize,
    pub has_more: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HistoryStats {
    pub total_entries: usize,
    pub unique_domains: usize,
    pub earliest_visited_at: Option<u64>,
    pub latest_visited_at: Option<u64>,
    pub file_size_bytes: u64,
    pub formatted_size: String,
    pub is_enabled: bool,
}

static HISTORY_CACHE: Mutex<Option<Vec<HistoryItem>>> = Mutex::new(None);

fn current_timestamp_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

fn get_history_path() -> PathBuf {
    get_user_data_dir().join("history.json")
}

fn is_valid_web_url(raw: &str) -> bool {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return false;
    }
    if let Ok(parsed) = url::Url::parse(trimmed) {
        let scheme = parsed.scheme();
        if scheme == "http" || scheme == "https" {
            let host = parsed.host_str().unwrap_or("");
            return !host.is_empty();
        }
    }
    false
}

fn load_history_raw() -> Vec<HistoryItem> {
    let mut guard = HISTORY_CACHE.lock().unwrap();
    if let Some(ref list) = *guard {
        return list.clone();
    }

    let path = get_history_path();
    let loaded = if path.exists() {
        fs::read_to_string(&path)
            .ok()
            .and_then(|s| serde_json::from_str::<Vec<HistoryItem>>(&s).ok())
            .unwrap_or_default()
    } else {
        Vec::new()
    };

    *guard = Some(loaded.clone());
    loaded
}

fn save_history_raw(list: &[HistoryItem]) -> Result<(), String> {
    let path = get_history_path();
    let json = serde_json::to_string_pretty(list).map_err(|e| e.to_string())?;
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, json).map_err(|e| format!("Failed to write history temp file: {}", e))?;
    fs::rename(&tmp, &path).map_err(|e| format!("Failed to save history: {}", e))?;

    let mut guard = HISTORY_CACHE.lock().unwrap();
    *guard = Some(list.to_vec());
    Ok(())
}

fn prune_history_entries(list: &mut Vec<HistoryItem>, retention_days: u32, max_entries: usize) {
    if retention_days > 0 {
        let cutoff_ms = current_timestamp_ms()
            .saturating_sub((retention_days as u64) * 24 * 60 * 60 * 1000);
        list.retain(|item| item.visited_at >= cutoff_ms);
    }
    if max_entries > 0 && list.len() > max_entries {
        list.truncate(max_entries);
    }
}

pub fn record_history(
    raw_url: &str,
    title: Option<&str>,
    candidate_icon: Option<&str>,
) -> Result<Option<HistoryItem>, String> {
    let cfg = load_config();
    if !cfg.history_settings.enabled {
        return Ok(None);
    }

    let trimmed_url = raw_url.trim();
    if !is_valid_web_url(trimmed_url) {
        return Ok(None);
    }

    let now = current_timestamp_ms();
    let mut list = load_history_raw();

    // Check if the most recent entry was within 3 seconds for the identical URL (avoid flood on redirect/reload)
    if let Some(first) = list.first_mut() {
        if first.url.eq_ignore_ascii_case(trimmed_url) && now.saturating_sub(first.visited_at) < 3000 {
            if let Some(t) = title {
                let clean_t = t.trim();
                if !clean_t.is_empty() && (first.title.is_empty() || first.title == first.url) {
                    first.title = clean_t.to_string();
                }
            }
            if first.icon_data_url.is_none() {
                if let Some(cached) = get_cached_favicon(trimmed_url) {
                    first.icon_data_url = Some(cached.data_url);
                }
            }
            let updated = first.clone();
            save_history_raw(&list)?;
            return Ok(Some(updated));
        }
    }

    // Determine total visits for this URL so far
    let prev_count = list
        .iter()
        .filter(|item| item.url.eq_ignore_ascii_case(trimmed_url))
        .count() as u32;

    // Resolve initial title
    let initial_title = match title {
        Some(t) if !t.trim().is_empty() => t.trim().to_string(),
        _ => normalize_site_url(trimmed_url)
            .map(|u| u.to_string())
            .unwrap_or_else(|| trimmed_url.to_string()),
    };

    // Check favicon cache
    let (icon_data_url, icon_url) = if let Some(cached) = get_cached_favicon(trimmed_url) {
        (Some(cached.data_url), cached.icon_url.or_else(|| candidate_icon.map(String::from)))
    } else {
        (None, candidate_icon.map(String::from))
    };

    let item = HistoryItem {
        id: format!("hist_{}_{:08x}", now, rand::random::<u32>()),
        url: trimmed_url.to_string(),
        title: initial_title,
        visited_at: now,
        visit_count: prev_count + 1,
        icon_url,
        icon_data_url,
    };

    list.insert(0, item.clone());
    prune_history_entries(&mut list, cfg.history_settings.retention_days, cfg.history_settings.max_entries);
    save_history_raw(&list)?;

    Ok(Some(item))
}

pub fn update_history_title(raw_url: &str, title: &str) -> Result<bool, String> {
    let clean_url = raw_url.trim();
    let clean_title = title.trim();
    if clean_url.is_empty() || clean_title.is_empty() || clean_title == "about:blank" {
        return Ok(false);
    }

    let mut list = load_history_raw();
    let mut updated = false;

    // Find the most recent matching entry within 30 minutes
    let now = current_timestamp_ms();
    for item in list.iter_mut() {
        if item.url.eq_ignore_ascii_case(clean_url) && now.saturating_sub(item.visited_at) <= 30 * 60 * 1000 {
            if item.title != clean_title {
                item.title = clean_title.to_string();
                updated = true;
            }
            break;
        }
    }

    if updated {
        save_history_raw(&list)?;
    }
    Ok(updated)
}

pub fn update_history_favicon(raw_url: &str, data_url: &str) -> Result<bool, String> {
    let clean_url = raw_url.trim();
    if clean_url.is_empty() || data_url.is_empty() {
        return Ok(false);
    }

    let mut list = load_history_raw();
    let mut changed = false;

    for item in list.iter_mut().take(100) {
        if item.url.eq_ignore_ascii_case(clean_url) {
            item.icon_data_url = Some(data_url.to_string());
            changed = true;
        }
    }

    if changed {
        save_history_raw(&list)?;
    }
    Ok(changed)
}

pub fn list_history(
    search: Option<&str>,
    limit: Option<usize>,
    offset: Option<usize>,
) -> HistoryQueryResult {
    let list = load_history_raw();
    let query_lower = search.map(|s| s.trim().to_lowercase()).unwrap_or_default();

    let filtered: Vec<HistoryItem> = if query_lower.is_empty() {
        list
    } else {
        list.into_iter()
            .filter(|item| {
                item.title.to_lowercase().contains(&query_lower)
                    || item.url.to_lowercase().contains(&query_lower)
            })
            .collect()
    };

    let total = filtered.len();
    let start = offset.unwrap_or(0).min(total);
    let page_size = limit.unwrap_or(100);
    let end = (start + page_size).min(total);

    let items = filtered[start..end].to_vec();
    let has_more = end < total;

    HistoryQueryResult {
        items,
        total,
        has_more,
    }
}

pub fn delete_history_item(id: &str) -> Result<bool, String> {
    let mut list = load_history_raw();
    let initial_len = list.len();
    list.retain(|b| b.id != id);
    if list.len() != initial_len {
        save_history_raw(&list)?;
        Ok(true)
    } else {
        Ok(false)
    }
}

pub fn delete_history_items(ids: &[String]) -> Result<usize, String> {
    let id_set: HashSet<&str> = ids.iter().map(|s| s.as_str()).collect();
    let mut list = load_history_raw();
    let initial_len = list.len();
    list.retain(|b| !id_set.contains(b.id.as_str()));
    let removed = initial_len - list.len();
    if removed > 0 {
        save_history_raw(&list)?;
    }
    Ok(removed)
}

pub fn clear_history(time_range: Option<&str>) -> Result<usize, String> {
    let mut list = load_history_raw();
    let initial_len = list.len();

    match time_range.map(|s| s.trim().to_lowercase()).as_deref() {
        Some("hour") | Some("last_hour") => {
            let cutoff = current_timestamp_ms().saturating_sub(60 * 60 * 1000);
            list.retain(|item| item.visited_at < cutoff);
        }
        Some("day") | Some("last_24_hours") | Some("today") => {
            let cutoff = current_timestamp_ms().saturating_sub(24 * 60 * 60 * 1000);
            list.retain(|item| item.visited_at < cutoff);
        }
        Some("week") | Some("last_7_days") => {
            let cutoff = current_timestamp_ms().saturating_sub(7 * 24 * 60 * 60 * 1000);
            list.retain(|item| item.visited_at < cutoff);
        }
        Some("month") | Some("last_4_weeks") => {
            let cutoff = current_timestamp_ms().saturating_sub(28 * 24 * 60 * 60 * 1000);
            list.retain(|item| item.visited_at < cutoff);
        }
        Some("all") | None => {
            list.clear();
        }
        Some(_) => {
            list.clear();
        }
    }

    let removed = initial_len - list.len();
    save_history_raw(&list)?;
    Ok(removed)
}

pub fn get_history_stats() -> HistoryStats {
    let list = load_history_raw();
    let total_entries = list.len();

    let mut domains = HashSet::new();
    let mut earliest: Option<u64> = None;
    let mut latest: Option<u64> = None;

    for item in &list {
        if let Ok(parsed) = url::Url::parse(&item.url) {
            if let Some(host) = parsed.host_str() {
                domains.insert(host.to_string());
            }
        }
        earliest = match earliest {
            Some(curr) => Some(curr.min(item.visited_at)),
            None => Some(item.visited_at),
        };
        latest = match latest {
            Some(curr) => Some(curr.max(item.visited_at)),
            None => Some(item.visited_at),
        };
    }

    let path = get_history_path();
    let file_size_bytes = fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
    let cfg = load_config();

    HistoryStats {
        total_entries,
        unique_domains: domains.len(),
        earliest_visited_at: earliest,
        latest_visited_at: latest,
        file_size_bytes,
        formatted_size: format_bytes(file_size_bytes),
        is_enabled: cfg.history_settings.enabled,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_is_valid_web_url() {
        assert!(is_valid_web_url("https://github.com/rust-lang/rust"));
        assert!(is_valid_web_url("http://localhost:3000"));
        assert!(is_valid_web_url("http://127.0.0.1:8080"));
        assert!(!is_valid_web_url("about:blank"));
        assert!(!is_valid_web_url("javascript:void(0)"));
        assert!(!is_valid_web_url(""));
        assert!(!is_valid_web_url("file:///etc/passwd"));
        assert!(!is_valid_web_url("data:text/html,test"));
    }

    #[test]
    fn test_prune_history_entries() {
        let now = current_timestamp_ms();
        let mut list = vec![
            HistoryItem {
                id: "1".into(),
                url: "https://a.com".into(),
                title: "A".into(),
                visited_at: now,
                visit_count: 1,
                icon_url: None,
                icon_data_url: None,
            },
            HistoryItem {
                id: "2".into(),
                url: "https://b.com".into(),
                title: "B".into(),
                visited_at: now - 10 * 24 * 60 * 60 * 1000, // 10 days ago
                visit_count: 1,
                icon_url: None,
                icon_data_url: None,
            },
            HistoryItem {
                id: "3".into(),
                url: "https://c.com".into(),
                title: "C".into(),
                visited_at: now - 40 * 24 * 60 * 60 * 1000, // 40 days ago
                visit_count: 1,
                icon_url: None,
                icon_data_url: None,
            },
        ];

        // Prune older than 30 days
        prune_history_entries(&mut list, 30, 100);
        assert_eq!(list.len(), 2);
        assert_eq!(list[0].id, "1");
        assert_eq!(list[1].id, "2");

        // Prune max entries to 1
        prune_history_entries(&mut list, 30, 1);
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].id, "1");
    }

    #[test]
    fn test_history_crud_and_query() {
        // Clear history first
        let _ = clear_history(None);

        let item1 = record_history("https://yoonspace.dev/docs", Some("YoonSpace Docs"), None)
            .expect("record item 1")
            .expect("should be Some");
        assert_eq!(item1.url, "https://yoonspace.dev/docs");
        assert_eq!(item1.title, "YoonSpace Docs");
        assert_eq!(item1.visit_count, 1);

        let item2 = record_history("https://github.com/rust-lang/rust", Some("Rust GitHub"), None)
            .expect("record item 2")
            .expect("should be Some");
        assert_eq!(item2.url, "https://github.com/rust-lang/rust");

        // Query all
        let res_all = list_history(None, Some(10), Some(0));
        assert!(res_all.total >= 2);

        // Search by keyword "rust"
        let res_search = list_history(Some("rust"), Some(10), Some(0));
        assert_eq!(res_search.total, 1);
        assert_eq!(res_search.items[0].id, item2.id);

        // Update title
        let updated = update_history_title("https://yoonspace.dev/docs", "YoonSpace Documentation V2")
            .expect("update title");
        assert!(updated);
        let res_updated = list_history(Some("Documentation"), Some(10), Some(0));
        assert_eq!(res_updated.total, 1);

        // Delete item 2
        let deleted = delete_history_item(&item2.id).expect("delete item 2");
        assert!(deleted);
        let res_after_del = list_history(Some("rust"), Some(10), Some(0));
        assert_eq!(res_after_del.total, 0);

        // Clear all
        let count = clear_history(Some("all")).expect("clear all");
        assert!(count >= 1);
        let res_empty = list_history(None, Some(10), Some(0));
        assert_eq!(res_empty.total, 0);
    }
}

