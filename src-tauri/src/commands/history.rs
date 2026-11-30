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

use crate::core::history::{
    clear_history as core_clear_history,
    delete_history_item as core_delete_history_item,
    delete_history_items as core_delete_history_items,
    get_history_stats as core_get_history_stats,
    list_history as core_list_history,
    record_history as core_record_history,
    update_history_favicon as core_update_history_favicon,
    update_history_title as core_update_history_title,
    HistoryItem, HistoryQueryResult, HistoryStats,
};

#[tauri::command]
pub async fn record_history(
    url: String,
    title: Option<String>,
    candidate_icon: Option<String>,
) -> Result<Option<HistoryItem>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        core_record_history(&url, title.as_deref(), candidate_icon.as_deref())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn update_history_title(url: String, title: String) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        core_update_history_title(&url, &title)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn update_history_favicon(url: String, data_url: String) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        core_update_history_favicon(&url, &data_url)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn list_history(
    search: Option<String>,
    limit: Option<usize>,
    offset: Option<usize>,
) -> Result<HistoryQueryResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        core_list_history(search.as_deref(), limit, offset)
    })
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_history_item(id: String) -> Result<bool, String> {
    core_delete_history_item(&id)
}

#[tauri::command]
pub fn delete_history_items(ids: Vec<String>) -> Result<usize, String> {
    core_delete_history_items(&ids)
}

#[tauri::command]
pub fn clear_history(time_range: Option<String>) -> Result<usize, String> {
    core_clear_history(time_range.as_deref())
}

#[tauri::command]
pub fn get_history_stats() -> HistoryStats {
    core_get_history_stats()
}
