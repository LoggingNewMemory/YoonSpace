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

use crate::core::performance::{
    get_performance_info as core_get_performance_info,
    optimize_memory as core_optimize_memory,
    set_performance_preset as core_set_performance_preset,
    set_tab_saver_enabled,
    MemoryOptimizationResult,
    PerformanceInfo,
};

#[tauri::command]
pub async fn get_performance_info() -> Result<PerformanceInfo, String> {
    tauri::async_runtime::spawn_blocking(core_get_performance_info)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn set_performance_preset(preset: String) -> Result<PerformanceInfo, String> {
    tauri::async_runtime::spawn_blocking(move || core_set_performance_preset(&preset))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn optimize_system_memory() -> Result<MemoryOptimizationResult, String> {
    tauri::async_runtime::spawn_blocking(core_optimize_memory)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn set_tab_saver_mode(enabled: bool) -> Result<bool, String> {
    Ok(set_tab_saver_enabled(enabled))
}
