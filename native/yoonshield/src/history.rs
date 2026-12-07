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

use napi_derive::napi;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Condvar, Mutex, OnceLock, RwLock};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

#[napi(object)]
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct NativeHistoryItem {
    pub id: String,
    pub url: String,
    pub title: String,
    #[napi(js_name = "visited_at")]
    #[serde(rename = "visited_at")]
    pub visited_at: f64,
    #[napi(js_name = "visit_count")]
    #[serde(rename = "visit_count")]
    pub visit_count: u32,
    #[napi(js_name = "icon_url")]
    #[serde(rename = "icon_url", skip_serializing_if = "Option::is_none", default)]
    pub icon_url: Option<String>,
    #[napi(js_name = "icon_data_url")]
    #[serde(rename = "icon_data_url", skip_serializing_if = "Option::is_none", default)]
    pub icon_data_url: Option<String>,
}

#[napi(object)]
pub struct NativeHistoryQueryResult {
    pub items: Vec<NativeHistoryItem>,
    pub total: u32,
    #[napi(js_name = "has_more")]
    pub has_more: bool,
}

struct IndexedRecord {
    item: NativeHistoryItem,
    url_lower: String,
    title_lower: String,
}

impl IndexedRecord {
    fn new(item: NativeHistoryItem) -> Self {
        let url_lower = item.url.to_lowercase();
        let title_lower = item.title.to_lowercase();
        Self {
            item,
            url_lower,
            title_lower,
        }
    }
}

struct HistoryStore {
    path: PathBuf,
    records: Vec<IndexedRecord>,
    url_index: HashMap<String, usize>,
}

impl HistoryStore {
    fn rebuild_index(&mut self) {
        self.url_index.clear();
        self.url_index.reserve(self.records.len());
        for (idx, rec) in self.records.iter().enumerate() {
            self.url_index.insert(rec.item.url.clone(), idx);
        }
    }
}

struct FlushSignal {
    dirty_gen: u64,
    flushed_gen: u64,
    immediate: bool,
}

static HISTORY_STORE: OnceLock<RwLock<Option<HistoryStore>>> = OnceLock::new();
static FLUSH_SYNC: OnceLock<(Mutex<FlushSignal>, Condvar)> = OnceLock::new();
static FLUSH_THREAD: OnceLock<()> = OnceLock::new();

fn store_lock() -> &'static RwLock<Option<HistoryStore>> {
    HISTORY_STORE.get_or_init(|| RwLock::new(None))
}

fn flush_sync() -> &'static (Mutex<FlushSignal>, Condvar) {
    FLUSH_SYNC.get_or_init(|| {
        (
            Mutex::new(FlushSignal {
                dirty_gen: 0,
                flushed_gen: 0,
                immediate: false,
            }),
            Condvar::new(),
        )
    })
}

fn write_json_atomic(target: &Path, items: &[NativeHistoryItem]) -> Result<(), String> {
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let tmp = target.with_extension(format!("json.tmp.{}", std::process::id()));
    let bytes = serde_json::to_vec(items).map_err(|e| e.to_string())?;
    fs::write(&tmp, bytes).map_err(|e| e.to_string())?;
    fs::rename(&tmp, target).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        e.to_string()
    })
}

fn flush_snapshot_to_disk() -> bool {
    let snapshot: Option<(PathBuf, Vec<NativeHistoryItem>)> = {
        let Ok(guard) = store_lock().read() else {
            return false;
        };
        guard.as_ref().map(|store| {
            (
                store.path.clone(),
                store.records.iter().map(|r| r.item.clone()).collect(),
            )
        })
    };

    if let Some((path, items)) = snapshot {
        write_json_atomic(&path, &items).is_ok()
    } else {
        true
    }
}

fn ensure_flush_thread() {
    FLUSH_THREAD.get_or_init(|| {
        let _ = thread::Builder::new()
            .name("yoonspace-history-flush".into())
            .spawn(|| {
                let (lock, cvar) = flush_sync();
                loop {
                    let target_gen = {
                        let mut sig = match lock.lock() {
                            Ok(g) => g,
                            Err(_) => return,
                        };
                        while sig.dirty_gen == sig.flushed_gen {
                            sig = match cvar.wait(sig) {
                                Ok(g) => g,
                                Err(_) => return,
                            };
                        }
                        if !sig.immediate {
                            let (next_sig, _) = match cvar
                                .wait_timeout(sig, Duration::from_millis(250))
                            {
                                Ok(res) => res,
                                Err(_) => return,
                            };
                            sig = next_sig;
                        }
                        sig.immediate = false;
                        sig.dirty_gen
                    };

                    let _ = flush_snapshot_to_disk();

                    if let Ok(mut sig) = lock.lock() {
                        if target_gen > sig.flushed_gen {
                            sig.flushed_gen = target_gen;
                        }
                    }
                }
            });
    });
}

fn schedule_flush(immediate: bool) {
    ensure_flush_thread();
    let (lock, cvar) = flush_sync();
    if let Ok(mut sig) = lock.lock() {
        sig.dirty_gen = sig.dirty_gen.wrapping_add(1);
        if immediate {
            sig.immediate = true;
        }
        cvar.notify_one();
    }
}

fn fuzzy_subsequence_score(q_bytes: &[u8], target_bytes: &[u8]) -> i32 {
    if q_bytes.len() < 3 || target_bytes.len() < q_bytes.len() {
        return -1;
    }
    let mut qi = 0usize;
    let mut first_idx: Option<usize> = None;
    let mut last_idx = 0usize;
    let mut consecutive = 0i32;
    let mut boundary_hits = 0i32;

    for (ti, &b) in target_bytes.iter().enumerate() {
        if b == q_bytes[qi] {
            if first_idx.is_none() {
                first_idx = Some(ti);
            } else if last_idx + 1 == ti {
                consecutive += 1;
            }
            if ti == 0
                || matches!(
                    target_bytes[ti - 1],
                    b' ' | b'.' | b'/' | b'_' | b'-'
                )
            {
                boundary_hits += 1;
            }
            last_idx = ti;
            qi += 1;
            if qi == q_bytes.len() {
                break;
            }
        }
    }

    if qi != q_bytes.len() {
        return -1;
    }
    let span = last_idx - first_idx.unwrap_or(0) + 1;
    if span > q_bytes.len() * 4 {
        return -1;
    }
    let compactness = ((q_bytes.len() as f64 / span as f64) * 32.0).round() as i32;
    (10 + compactness + consecutive * 6 + boundary_hits * 5).min(65)
}

fn score_field(q: &str, target_lower: &str) -> i32 {
    if target_lower == q {
        return 500;
    }
    if target_lower.starts_with(q) {
        return 320;
    }
    if let Some(pos) = target_lower.find(q) {
        let word_boundary = pos > 0
            && matches!(
                target_lower.as_bytes()[pos - 1],
                b' ' | b'/' | b'.' | b'-' | b'_'
            );
        if word_boundary {
            return 220;
        }
        return (160 - (pos as i32) * 2).max(40);
    }
    fuzzy_subsequence_score(q.as_bytes(), target_lower.as_bytes())
}

#[napi]
pub fn history_init(
    history_path: String,
    retention_days: u32,
    max_entries: u32,
) -> napi::Result<u32> {
    let path = PathBuf::from(&history_path);
    let mut items: Vec<NativeHistoryItem> = if path.exists() {
        fs::read(&path)
            .ok()
            .and_then(|bytes| serde_json::from_slice::<Vec<NativeHistoryItem>>(&bytes).ok())
            .unwrap_or_default()
    } else {
        Vec::new()
    };

    let mut pruned = false;
    if retention_days > 0 {
        let now_ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis() as f64)
            .unwrap_or(0.0);
        let cutoff = now_ms - (retention_days as f64) * 86_400_000.0;
        let before = items.len();
        items.retain(|h| h.visited_at >= cutoff);
        if items.len() != before {
            pruned = true;
        }
    }

    let cap = max_entries.max(100) as usize;
    if items.len() > cap {
        items.truncate(cap);
        pruned = true;
    }

    let count = items.len() as u32;
    let records: Vec<IndexedRecord> = items.into_iter().map(IndexedRecord::new).collect();
    let mut store = HistoryStore {
        path,
        records,
        url_index: HashMap::new(),
    };
    store.rebuild_index();

    let mut guard = store_lock()
        .write()
        .map_err(|e| napi::Error::from_reason(e.to_string()))?;
    *guard = Some(store);
    drop(guard);

    if pruned {
        schedule_flush(false);
    }

    Ok(count)
}

#[napi]
#[allow(clippy::too_many_arguments)]
pub fn history_record(
    id: String,
    url: String,
    title: String,
    visited_at: f64,
    icon_url: Option<String>,
    icon_data_url: Option<String>,
    max_entries: u32,
) -> napi::Result<NativeHistoryItem> {
    let mut guard = store_lock()
        .write()
        .map_err(|e| napi::Error::from_reason(e.to_string()))?;
    let Some(store) = guard.as_mut() else {
        return Err(napi::Error::from_reason("History store not initialized"));
    };

    let result_item = if let Some(&existing_idx) = store.url_index.get(&url) {
        if let Some(rec) = store.records.get_mut(existing_idx) {
            rec.item.visited_at = visited_at;
            rec.item.visit_count = rec.item.visit_count.saturating_add(1);
            if !title.trim().is_empty() && title.trim() != url {
                rec.item.title = title.trim().to_string();
                rec.title_lower = rec.item.title.to_lowercase();
            }
            if let Some(data_url) = icon_data_url {
                if !data_url.is_empty() {
                    rec.item.icon_data_url = Some(data_url);
                }
            }
            if let Some(iurl) = icon_url {
                if !iurl.is_empty() {
                    rec.item.icon_url = Some(iurl);
                }
            }
        }

        if existing_idx > 0 && existing_idx < store.records.len() {
            store.records[0..=existing_idx].rotate_right(1);
            for i in 0..=existing_idx {
                let u = store.records[i].item.url.clone();
                store.url_index.insert(u, i);
            }
        }
        store.records[0].item.clone()
    } else {
        let item = NativeHistoryItem {
            id,
            url,
            title,
            visited_at,
            visit_count: 1,
            icon_url: icon_url.filter(|s| !s.is_empty()),
            icon_data_url: icon_data_url.filter(|s| !s.is_empty()),
        };
        let rec = IndexedRecord::new(item.clone());
        store.records.insert(0, rec);
        for v in store.url_index.values_mut() {
            *v += 1;
        }
        store.url_index.insert(item.url.clone(), 0);

        let cap = max_entries.max(100) as usize;
        while store.records.len() > cap {
            if let Some(removed) = store.records.pop() {
                store.url_index.remove(&removed.item.url);
            }
        }
        item
    };

    drop(guard);
    schedule_flush(false);
    Ok(result_item)
}

#[napi]
pub fn history_update_title(url: String, title: String) -> bool {
    let trimmed = title.trim();
    if url.is_empty() || trimmed.is_empty() {
        return false;
    }
    let Ok(mut guard) = store_lock().write() else {
        return false;
    };
    let Some(store) = guard.as_mut() else {
        return false;
    };

    let Some(&idx) = store.url_index.get(&url) else {
        return false;
    };
    let Some(rec) = store.records.get_mut(idx) else {
        return false;
    };
    if rec.item.title == trimmed {
        return true;
    }
    rec.item.title = trimmed.to_string();
    rec.title_lower = trimmed.to_lowercase();
    drop(guard);

    schedule_flush(false);
    true
}

#[napi]
pub fn history_list(
    search: Option<String>,
    limit: u32,
    offset: u32,
) -> NativeHistoryQueryResult {
    let Ok(guard) = store_lock().read() else {
        return NativeHistoryQueryResult {
            items: Vec::new(),
            total: 0,
            has_more: false,
        };
    };
    let Some(store) = guard.as_ref() else {
        return NativeHistoryQueryResult {
            items: Vec::new(),
            total: 0,
            has_more: false,
        };
    };

    let offset_usize = offset as usize;
    let limit_usize = limit.max(1) as usize;
    let q_owned = search
        .as_deref()
        .map(|s| s.trim().to_lowercase())
        .filter(|s| !s.is_empty());

    let Some(q) = q_owned else {
        let total = store.records.len();
        let end = (offset_usize + limit_usize).min(total);
        let items = if offset_usize < total {
            store.records[offset_usize..end]
                .iter()
                .map(|r| r.item.clone())
                .collect()
        } else {
            Vec::new()
        };
        return NativeHistoryQueryResult {
            has_more: offset_usize + items.len() < total,
            total: total as u32,
            items,
        };
    };

    let mut scored: Vec<(i32, usize)> = Vec::new();
    for (idx, rec) in store.records.iter().enumerate() {
        let s_url = score_field(&q, &rec.url_lower);
        let s_title = score_field(&q, &rec.title_lower);
        let best = s_url.max(s_title);
        if best > 0 {
            let visit_boost = (rec.item.visit_count.min(10) * 4) as i32;
            scored.push((best + visit_boost, idx));
        }
    }

    // Higher score first; recency (smaller index) breaks ties.
    scored.sort_unstable_by(|a, b| b.0.cmp(&a.0).then_with(|| a.1.cmp(&b.1)));

    let total = scored.len();
    let end = (offset_usize + limit_usize).min(total);
    let items = if offset_usize < total {
        scored[offset_usize..end]
            .iter()
            .map(|&(_, idx)| store.records[idx].item.clone())
            .collect()
    } else {
        Vec::new()
    };

    NativeHistoryQueryResult {
        has_more: offset_usize + items.len() < total,
        total: total as u32,
        items,
    }
}

#[napi]
pub fn history_delete_item(id: String) -> bool {
    let Ok(mut guard) = store_lock().write() else {
        return false;
    };
    let Some(store) = guard.as_mut() else {
        return false;
    };

    let before = store.records.len();
    store.records.retain(|r| r.item.id != id);
    if store.records.len() == before {
        return false;
    }
    store.rebuild_index();
    drop(guard);

    schedule_flush(true);
    true
}

#[napi]
pub fn history_delete_items(ids: Vec<String>) -> u32 {
    if ids.is_empty() {
        return 0;
    }
    let Ok(mut guard) = store_lock().write() else {
        return 0;
    };
    let Some(store) = guard.as_mut() else {
        return 0;
    };

    let id_set: HashSet<String> = ids.into_iter().collect();
    let before = store.records.len();
    store.records.retain(|r| !id_set.contains(&r.item.id));
    let removed = (before - store.records.len()) as u32;
    if removed > 0 {
        store.rebuild_index();
        drop(guard);
        schedule_flush(true);
    }
    removed
}

#[napi]
pub fn history_clear(cutoff_ms: Option<f64>) -> u32 {
    let Ok(mut guard) = store_lock().write() else {
        return 0;
    };
    let Some(store) = guard.as_mut() else {
        return 0;
    };

    let before = store.records.len();
    if let Some(cutoff) = cutoff_ms {
        store.records.retain(|r| r.item.visited_at < cutoff);
    } else {
        store.records.clear();
    }
    let removed = (before - store.records.len()) as u32;
    if removed > 0 {
        store.rebuild_index();
        drop(guard);
        schedule_flush(true);
    }
    removed
}

#[napi]
pub fn history_flush() -> bool {
    let (lock, _) = flush_sync();
    let needs_flush = lock
        .lock()
        .map(|s| s.dirty_gen != s.flushed_gen)
        .unwrap_or(false);
    if !needs_flush {
        return true;
    }
    let ok = flush_snapshot_to_disk();
    if ok {
        if let Ok(mut sig) = lock.lock() {
            sig.flushed_gen = sig.dirty_gen;
        }
    }
    ok
}
