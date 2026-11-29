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

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;
use std::process::Command;
use std::sync::Mutex;
use sysinfo::{CpuRefreshKind, MemoryRefreshKind, RefreshKind, System};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PerformanceInfo {
    pub current_preset: String, // "battery" | "balanced" | "performance"
    pub system_profile: String, // "power-saver" | "balanced" | "performance" | "unsupported"
    pub available_profiles: Vec<String>,
    pub cpu_governor: String,
    pub cpu_epp: Option<String>,
    pub cpu_model: String,
    pub cpu_cores: usize,
    pub cpu_usage_pct: f32,
    pub cpu_freq_mhz: u64,
    pub ram_used_mb: f64,
    pub ram_total_mb: f64,
    pub yoonspace_ram_mb: f64,
    pub battery_supported: bool,
    pub battery_percent: Option<u8>,
    pub battery_status: Option<String>,
    pub is_ac_connected: bool,
    pub driver_info: Option<String>,
    pub tab_saver_enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MemoryOptimizationResult {
    pub freed_mb: f64,
    pub before_mb: f64,
    pub after_mb: f64,
    pub status: String,
}

static SYSTEM_MONITOR: Mutex<Option<System>> = Mutex::new(None);
static TAB_SAVER_ENABLED: Mutex<bool> = Mutex::new(true);

#[cfg(target_os = "linux")]
unsafe extern "C" {
    fn malloc_trim(pad: usize) -> i32;
}

/// Reads current system power profile using powerprofilesctl or sysfs
pub fn get_system_power_profile() -> (String, Vec<String>, Option<String>) {
    // 1. Try powerprofilesctl get
    let mut current = String::new();
    let available = vec![
        "power-saver".to_string(),
        "balanced".to_string(),
        "performance".to_string(),
    ];
    let mut driver = None;

    if let Ok(output) = Command::new("powerprofilesctl").arg("get").output() {
        if output.status.success() {
            current = String::from_utf8_lossy(&output.stdout).trim().to_string();
        }
    }

    // Try reading powerprofilesctl list to detect driver
    if let Ok(output) = Command::new("powerprofilesctl").arg("list").output() {
        if output.status.success() {
            let text = String::from_utf8_lossy(&output.stdout);
            for line in text.lines() {
                if line.contains("CpuDriver:") {
                    if let Some(d) = line.split("CpuDriver:").nth(1) {
                        driver = Some(d.trim().to_string());
                        break;
                    }
                }
            }
        }
    }

    if current.is_empty() {
        // Fallback: Check D-Bus via dbus-send
        if let Ok(output) = Command::new("dbus-send")
            .args([
                "--system",
                "--print-reply",
                "--dest=net.hadess.PowerProfiles",
                "/net/hadess/PowerProfiles",
                "org.freedesktop.DBus.Properties.Get",
                "string:net.hadess.PowerProfiles",
                "string:ActiveProfile",
            ])
            .output()
        {
            if output.status.success() {
                let text = String::from_utf8_lossy(&output.stdout);
                if let Some(val) = text.split('"').nth(1) {
                    current = val.trim().to_string();
                }
            }
        }
    }

    if current.is_empty() {
        // Fallback: Read sysfs energy_performance_preference or scaling_governor
        if let Ok(epp) = fs::read_to_string("/sys/devices/system/cpu/cpu0/cpufreq/energy_performance_preference") {
            let trimmed = epp.trim();
            if trimmed == "power" {
                current = "power-saver".to_string();
            } else if trimmed == "performance" {
                current = "performance".to_string();
            } else {
                current = "balanced".to_string();
            }
        } else if let Ok(gov) = fs::read_to_string("/sys/devices/system/cpu/cpu0/cpufreq/scaling_governor") {
            let trimmed = gov.trim();
            if trimmed == "powersave" {
                current = "power-saver".to_string();
            } else if trimmed == "performance" {
                current = "performance".to_string();
            } else {
                current = "balanced".to_string();
            }
        } else {
            current = "balanced".to_string();
        }
    }

    (current, available, driver)
}

/// Converts system profile to YoonSpace preset ("battery", "balanced", "performance")
pub fn system_profile_to_preset(profile: &str) -> String {
    match profile {
        "power-saver" => "battery".to_string(),
        "performance" => "performance".to_string(),
        _ => "balanced".to_string(),
    }
}

/// Converts YoonSpace preset to Linux system profile
pub fn preset_to_system_profile(preset: &str) -> &'static str {
    match preset {
        "battery" => "power-saver",
        "performance" => "performance",
        _ => "balanced",
    }
}

/// Reads Linux battery and AC power status from /sys/class/power_supply
pub fn read_battery_and_ac() -> (bool, Option<u8>, Option<String>, bool) {
    let power_supply_path = Path::new("/sys/class/power_supply");
    if !power_supply_path.exists() {
        return (false, None, None, true);
    }

    let mut battery_supported = false;
    let mut battery_percent = None;
    let mut battery_status = None;
    let mut is_ac_connected = false;

    if let Ok(entries) = fs::read_dir(power_supply_path) {
        for entry in entries.flatten() {
            let path = entry.path();
            let name = entry.file_name().to_string_lossy().to_string();

            // Check AC / Mains
            if name.starts_with("AC") || name.starts_with("ADP") || name.starts_with("Mains") {
                if let Ok(online) = fs::read_to_string(path.join("online")) {
                    if online.trim() == "1" {
                        is_ac_connected = true;
                    }
                }
            }

            // Check Battery (BAT0, BAT1, etc.)
            if name.starts_with("BAT") {
                battery_supported = true;
                if let Ok(cap_str) = fs::read_to_string(path.join("capacity")) {
                    if let Ok(val) = cap_str.trim().parse::<u8>() {
                        battery_percent = Some(val);
                    }
                }
                if let Ok(stat) = fs::read_to_string(path.join("status")) {
                    battery_status = Some(stat.trim().to_string());
                }
            }
        }
    }

    // If battery status says "Charging" or "Full", AC is likely connected
    if let Some(ref st) = battery_status {
        if st.eq_ignore_ascii_case("Charging") || st.eq_ignore_ascii_case("Full") {
            is_ac_connected = true;
        }
    }

    (battery_supported, battery_percent, battery_status, is_ac_connected)
}

/// Gathers comprehensive performance info on Linux
pub fn get_performance_info() -> PerformanceInfo {
    let (system_profile, available_profiles, driver_info) = get_system_power_profile();
    let current_preset = system_profile_to_preset(&system_profile);

    let cpu_governor = fs::read_to_string("/sys/devices/system/cpu/cpu0/cpufreq/scaling_governor")
        .unwrap_or_else(|_| "powersave".to_string())
        .trim()
        .to_string();

    let cpu_epp = fs::read_to_string("/sys/devices/system/cpu/cpu0/cpufreq/energy_performance_preference")
        .ok()
        .map(|s| s.trim().to_string());

    // Sysinfo for CPU and RAM
    let mut guard = SYSTEM_MONITOR.lock().unwrap_or_else(|e| e.into_inner());
    let sys = guard.get_or_insert_with(|| {
        System::new_with_specifics(
            RefreshKind::nothing()
                .with_cpu(CpuRefreshKind::everything())
                .with_memory(MemoryRefreshKind::everything()),
        )
    });

    sys.refresh_cpu_all();
    sys.refresh_memory();

    let cpu_usage_pct = sys.global_cpu_usage();
    let cpu_cores = sys.cpus().len();
    let cpu_model = sys
        .cpus()
        .first()
        .map(|c| c.brand().trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Linux Processor".to_string());

    let cpu_freq_mhz = sys
        .cpus()
        .first()
        .map(|c| c.frequency())
        .unwrap_or(0);

    let ram_total_mb = (sys.total_memory() as f64) / (1024.0 * 1024.0);
    let ram_used_mb = (sys.used_memory() as f64) / (1024.0 * 1024.0);

    let yoonspace_telemetry = crate::core::telemetry::get_process_memory();
    let yoonspace_ram_mb = yoonspace_telemetry.total_rss_mb;

    let (battery_supported, battery_percent, battery_status, is_ac_connected) = read_battery_and_ac();
    let tab_saver_enabled = *TAB_SAVER_ENABLED.lock().unwrap_or_else(|e| e.into_inner());

    PerformanceInfo {
        current_preset,
        system_profile,
        available_profiles,
        cpu_governor,
        cpu_epp,
        cpu_model,
        cpu_cores,
        cpu_usage_pct: ((cpu_usage_pct * 10.0).round()) / 10.0,
        cpu_freq_mhz,
        ram_used_mb: ((ram_used_mb * 10.0).round()) / 10.0,
        ram_total_mb: ((ram_total_mb * 10.0).round()) / 10.0,
        yoonspace_ram_mb: ((yoonspace_ram_mb * 10.0).round()) / 10.0,
        battery_supported,
        battery_percent,
        battery_status,
        is_ac_connected,
        driver_info,
        tab_saver_enabled,
    }
}

/// Applies a performance preset ("battery", "balanced", "performance")
pub fn set_performance_preset(preset: &str) -> Result<PerformanceInfo, String> {
    let clean_preset = preset.trim().to_lowercase();
    let target_profile = preset_to_system_profile(&clean_preset);

    // 1. Apply system-wide power profile via powerprofilesctl
    let output = Command::new("powerprofilesctl")
        .args(["set", target_profile])
        .output();

    if let Err(e) = output {
        // Fallback: attempt D-Bus call if powerprofilesctl binary wasn't found directly
        let _ = Command::new("dbus-send")
            .args([
                "--system",
                "--dest=net.hadess.PowerProfiles",
                "/net/hadess/PowerProfiles",
                "org.freedesktop.DBus.Properties.Set",
                "string:net.hadess.PowerProfiles",
                "string:ActiveProfile",
                &format!("variant:string:{}", target_profile),
            ])
            .output();
        log::warn!("powerprofilesctl execution notice: {}", e);
    }

    // 2. Adjust WebKit2GTK cache model for low power consumption when on battery
    #[cfg(target_os = "linux")]
    {
        use webkit2gtk::WebContextExt;
        if let Some(context) = webkit2gtk::WebContext::default() {
            if clean_preset == "battery" {
                context.set_cache_model(webkit2gtk::CacheModel::DocumentViewer);
            } else {
                context.set_cache_model(webkit2gtk::CacheModel::WebBrowser);
            }
        }
    }

    Ok(get_performance_info())
}

/// Optimizes YoonSpace and Linux system memory
pub fn optimize_memory() -> MemoryOptimizationResult {
    let before = crate::core::telemetry::get_process_memory().total_rss_mb;

    // 1. Release WebKit memory caches
    #[cfg(target_os = "linux")]
    {
        use webkit2gtk::WebContextExt;
        if let Some(context) = webkit2gtk::WebContext::default() {
            context.clear_cache();
        }
    }

    // 2. Free unused heap memory pages back to Linux kernel via malloc_trim
    #[cfg(target_os = "linux")]
    unsafe {
        let _ = malloc_trim(0);
        libc::sync();
    }

    let after = crate::core::telemetry::get_process_memory().total_rss_mb;
    let freed = (before - after).max(0.0);

    MemoryOptimizationResult {
        freed_mb: ((freed * 10.0).round()) / 10.0,
        before_mb: ((before * 10.0).round()) / 10.0,
        after_mb: ((after * 10.0).round()) / 10.0,
        status: format!(
            "Memory optimized successfully. YoonSpace RSS reduced to {:.1} MB.",
            after
        ),
    }
}

/// Toggles background tab energy saver
pub fn set_tab_saver_enabled(enabled: bool) -> bool {
    let mut guard = TAB_SAVER_ENABLED.lock().unwrap_or_else(|e| e.into_inner());
    *guard = enabled;
    enabled
}
