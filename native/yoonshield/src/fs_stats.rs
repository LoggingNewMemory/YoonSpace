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
use std::fs;
use std::path::PathBuf;
use std::thread;

#[napi(object)]
#[derive(Clone, Debug)]
pub struct DirStatsResult {
    pub bytes: f64,
    pub count: u32,
}

fn scan_single_dir(root: &str) -> DirStatsResult {
    let root_path = PathBuf::from(root);
    if !root_path.exists() {
        return DirStatsResult {
            bytes: 0.0,
            count: 0,
        };
    }

    let mut total_bytes: u64 = 0;
    let mut total_count: u64 = 0;
    let mut stack: Vec<PathBuf> = vec![root_path];

    while let Some(dir) = stack.pop() {
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let Ok(ft) = entry.file_type() else {
                continue;
            };
            if ft.is_symlink() {
                continue;
            }
            if ft.is_dir() {
                stack.push(entry.path());
            } else if ft.is_file() {
                if let Ok(meta) = entry.metadata() {
                    total_bytes = total_bytes.saturating_add(meta.len());
                    total_count = total_count.saturating_add(1);
                }
            }
        }
    }

    DirStatsResult {
        bytes: total_bytes as f64,
        count: total_count.min(u32::MAX as u64) as u32,
    }
}

pub struct ScanDirsTask {
    paths: Vec<String>,
}

#[napi]
impl Task for ScanDirsTask {
    type Output = Vec<DirStatsResult>;
    type JsValue = Vec<DirStatsResult>;

    fn compute(&mut self) -> Result<Self::Output> {
        if self.paths.len() <= 1 {
            return Ok(self.paths.iter().map(|p| scan_single_dir(p)).collect());
        }

        let results = thread::scope(|scope| {
            let handles: Vec<_> = self
                .paths
                .iter()
                .map(|p| scope.spawn(move || scan_single_dir(p)))
                .collect();
            handles
                .into_iter()
                .map(|h| {
                    h.join().unwrap_or(DirStatsResult {
                        bytes: 0.0,
                        count: 0,
                    })
                })
                .collect()
        });
        Ok(results)
    }

    fn resolve(&mut self, _env: Env, output: Self::Output) -> Result<Self::JsValue> {
        Ok(output)
    }
}

#[napi]
pub fn scan_dirs_stats(paths: Vec<String>) -> AsyncTask<ScanDirsTask> {
    AsyncTask::new(ScanDirsTask { paths })
}
