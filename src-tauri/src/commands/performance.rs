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

use tauri::AppHandle;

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
pub async fn set_performance_preset(app: AppHandle, preset: String) -> Result<PerformanceInfo, String> {
    let clean_preset = preset.trim().to_lowercase();
    let is_battery = clean_preset == "battery";

    // Adjust WebKit cache model safely on the GTK main thread
    #[cfg(target_os = "linux")]
    {
        let _ = app.run_on_main_thread(move || {
            use webkit2gtk::WebContextExt;
            if let Some(context) = webkit2gtk::WebContext::default() {
                if is_battery {
                    context.set_cache_model(webkit2gtk::CacheModel::DocumentViewer);
                } else {
                    context.set_cache_model(webkit2gtk::CacheModel::WebBrowser);
                }
            }
        });
    }

    tauri::async_runtime::spawn_blocking(move || core_set_performance_preset(&clean_preset))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn optimize_system_memory(app: AppHandle) -> Result<MemoryOptimizationResult, String> {
    // Clear WebKit cache safely on the GTK main thread
    #[cfg(target_os = "linux")]
    {
        let _ = app.run_on_main_thread(move || {
            use webkit2gtk::WebContextExt;
            if let Some(context) = webkit2gtk::WebContext::default() {
                context.clear_cache();
            }
        });
    }

    tauri::async_runtime::spawn_blocking(core_optimize_memory)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn set_tab_saver_mode(enabled: bool) -> Result<bool, String> {
    Ok(set_tab_saver_enabled(enabled))
}
