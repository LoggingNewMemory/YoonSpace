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

use napi::bindgen_prelude::*;
use napi_derive::napi;
use std::collections::{HashSet, VecDeque};
use std::fs::{self, File};
use std::io::Read;

#[napi(object)]
#[derive(Clone, Debug)]
pub struct NativeMemoryStats {
    #[napi(js_name = "resident_mb")]
    pub resident_mb: f64,
    #[napi(js_name = "total_rss_mb")]
    pub total_rss_mb: f64,
    #[napi(js_name = "shared_mb")]
    pub shared_mb: f64,
    #[napi(js_name = "virtual_mb")]
    pub virtual_mb: f64,
    #[napi(js_name = "parsed_smaps")]
    pub parsed_smaps: bool,
}

fn parse_kb_value(line: &str) -> u64 {
    // Format: "Pss:               12345 kB"
    let Some(colon_idx) = line.find(':') else {
        return 0;
    };
    let rest = line[colon_idx + 1..].trim_start();
    let end = rest
        .find(|c: char| !c.is_ascii_digit())
        .unwrap_or(rest.len());
    rest[..end].parse::<u64>().unwrap_or(0)
}

fn collect_proc_memory(seed_pids: &[u32]) -> NativeMemoryStats {
    let mut pids: HashSet<u32> = HashSet::with_capacity(seed_pids.len() * 2 + 8);
    let mut queue: VecDeque<u32> = VecDeque::with_capacity(seed_pids.len() * 2 + 8);

    for &pid in seed_pids {
        if pid > 0 && pids.insert(pid) {
            queue.push_back(pid);
        }
    }

    let mut scratch = String::with_capacity(2048);

    while let Some(cur) = queue.pop_front() {
        let task_dir = format!("/proc/{cur}/task");
        let Ok(entries) = fs::read_dir(&task_dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let children_path = entry.path().join("children");
            let Ok(mut f) = File::open(&children_path) else {
                continue;
            };
            scratch.clear();
            if f.read_to_string(&mut scratch).is_err() {
                continue;
            }
            for token in scratch.split_ascii_whitespace() {
                if let Ok(child_pid) = token.parse::<u32>() {
                    if child_pid > 0 && pids.insert(child_pid) {
                        queue.push_back(child_pid);
                    }
                }
            }
        }
    }

    let mut total_pss_kb: u64 = 0;
    let mut total_private_kb: u64 = 0;
    let mut total_rss_kb: u64 = 0;
    let mut parsed_smaps = false;

    for pid in pids {
        let smaps_path = format!("/proc/{pid}/smaps_rollup");
        let Ok(mut f) = File::open(&smaps_path) else {
            continue;
        };
        scratch.clear();
        if f.read_to_string(&mut scratch).is_err() {
            continue;
        }
        parsed_smaps = true;
        for line in scratch.lines() {
            if line.starts_with("Pss:") {
                total_pss_kb = total_pss_kb.saturating_add(parse_kb_value(line));
            } else if line.starts_with("Rss:") {
                total_rss_kb = total_rss_kb.saturating_add(parse_kb_value(line));
            } else if line.starts_with("Private_Dirty:") || line.starts_with("Private_Clean:") {
                total_private_kb = total_private_kb.saturating_add(parse_kb_value(line));
            }
        }
    }

    let round1 = |kb: u64| ((kb as f64 / 1024.0) * 10.0).round() / 10.0;
    let true_pss_mb = round1(total_pss_kb);
    let private_mb = round1(total_private_kb);
    let shared_mb = ((true_pss_mb - private_mb).max(0.0) * 10.0).round() / 10.0;
    let virtual_mb = round1(total_rss_kb);

    NativeMemoryStats {
        resident_mb: private_mb,
        total_rss_mb: true_pss_mb,
        shared_mb,
        virtual_mb,
        parsed_smaps,
    }
}

pub struct CollectTelemetryTask {
    seed_pids: Vec<u32>,
}

#[napi]
impl Task for CollectTelemetryTask {
    type Output = NativeMemoryStats;
    type JsValue = NativeMemoryStats;

    fn compute(&mut self) -> Result<Self::Output> {
        Ok(collect_proc_memory(&self.seed_pids))
    }

    fn resolve(&mut self, _env: Env, output: Self::Output) -> Result<Self::JsValue> {
        Ok(output)
    }
}

#[napi]
pub fn collect_memory_telemetry(seed_pids: Vec<u32>) -> AsyncTask<CollectTelemetryTask> {
    AsyncTask::new(CollectTelemetryTask { seed_pids })
}
