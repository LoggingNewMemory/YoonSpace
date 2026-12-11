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

mod fs_stats;
mod history;
mod telemetry;
mod visualizer;

pub use fs_stats::*;
pub use history::*;
pub use telemetry::*;
pub use visualizer::*;

use adblock::lists::{FilterSet, ParseOptions};
use adblock::request::Request;
use adblock::resources::Resource;
use adblock::Engine;
use napi_derive::napi;
use std::fs;
use std::path::PathBuf;
use std::sync::{OnceLock, RwLock};

struct ShieldEngines {
    main_engine: Engine,
    tracker_engine: Engine,
}

static ENGINES: OnceLock<RwLock<Option<ShieldEngines>>> = OnceLock::new();

fn engines_lock() -> &'static RwLock<Option<ShieldEngines>> {
    ENGINES.get_or_init(|| RwLock::new(None))
}

fn build_or_load_engine(
    list_paths: &[String],
    resources: &[Resource],
    cache_file: &PathBuf,
) -> Result<Engine, String> {
    if cache_file.exists() {
        if let Ok(bytes) = fs::read(cache_file) {
            let mut engine = Engine::default();
            if engine.deserialize(&bytes).is_ok() {
                engine.use_resources(resources.to_vec());
                return Ok(engine);
            }
        }
    }

    let mut filter_set = FilterSet::new(false);
    for p in list_paths {
        if let Ok(content) = fs::read_to_string(p) {
            filter_set.add_filter_list(content, ParseOptions::default());
        }
    }
    let mut engine = Engine::new_with_filter_set(filter_set);
    engine.use_resources(resources.to_vec());

    let serialized = engine.serialize();
    if let Some(parent) = cache_file.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let _ = fs::write(cache_file, serialized);
    Ok(engine)
}

#[napi(object)]
pub struct CheckUrlResult {
    pub matched: bool,
    pub redirect: Option<String>,
    pub exception: Option<String>,
    pub is_tracker: bool,
}

#[napi(object)]
pub struct CosmeticResult {
    pub hide_selectors: Vec<String>,
    pub force_hide_selectors: Vec<String>,
    pub procedural_actions: Vec<String>,
    pub exceptions: Vec<String>,
    pub injected_script: String,
    pub generichide: bool,
}

#[napi(object)]
pub struct HiddenClassIdResult {
    pub hide_selectors: Vec<String>,
    pub force_hide_selectors: Vec<String>,
}

#[napi]
pub fn init_engines(
    main_lists: Vec<String>,
    tracker_lists: Vec<String>,
    resources_json_path: String,
    cache_dir: String,
) -> napi::Result<bool> {
    let resources: Vec<Resource> = if !resources_json_path.is_empty() {
        fs::read_to_string(&resources_json_path)
            .ok()
            .and_then(|s| serde_json::from_str::<Vec<Resource>>(&s).ok())
            .unwrap_or_default()
    } else {
        Vec::new()
    };

    let cache_root = PathBuf::from(cache_dir);
    let main_cache = cache_root.join("adblock_rust_main_v1.dat");
    let tracker_cache = cache_root.join("adblock_rust_tracker_v1.dat");

    let main_engine = build_or_load_engine(&main_lists, &resources, &main_cache)
        .map_err(|e| napi::Error::from_reason(e))?;
    let tracker_engine = build_or_load_engine(&tracker_lists, &resources, &tracker_cache)
        .map_err(|e| napi::Error::from_reason(e))?;

    let mut guard = engines_lock()
        .write()
        .map_err(|e| napi::Error::from_reason(e.to_string()))?;
    *guard = Some(ShieldEngines {
        main_engine,
        tracker_engine,
    });
    Ok(true)
}

#[napi]
pub fn check_url(
    url: String,
    source_url: String,
    req_type: String,
    method: String,
    check_trackers: bool,
) -> CheckUrlResult {
    let Ok(guard) = engines_lock().read() else {
        return CheckUrlResult {
            matched: false,
            redirect: None,
            exception: None,
            is_tracker: false,
        };
    };
    let Some(ref engines) = *guard else {
        return CheckUrlResult {
            matched: false,
            redirect: None,
            exception: None,
            is_tracker: false,
        };
    };

    let Ok(req) = Request::new(&url, &source_url, &req_type, &method) else {
        return CheckUrlResult {
            matched: false,
            redirect: None,
            exception: None,
            is_tracker: false,
        };
    };

    let main_res = engines.main_engine.check_network_request(&req);
    if main_res.should_block() {
        return CheckUrlResult {
            matched: true,
            redirect: main_res.redirect,
            exception: main_res.exception.as_ref().map(|e| format!("{e:?}")),
            is_tracker: false,
        };
    }

    if check_trackers {
        let trk_res = engines.tracker_engine.check_network_request_subset(
            &req,
            main_res.should_block(),
            main_res.exception.is_some(),
        );
        // Respect main_engine @@ exception unless tracker_engine has an $important rule
        if trk_res.should_block() && (main_res.exception.is_none() || trk_res.important) {
            return CheckUrlResult {
                matched: true,
                redirect: trk_res.redirect,
                exception: trk_res.exception.as_ref().map(|e| format!("{e:?}")),
                is_tracker: true,
            };
        }
    }

    CheckUrlResult {
        matched: false,
        redirect: None,
        exception: None,
        is_tracker: false,
    }
}

#[napi]
pub fn get_cosmetic_resources(url: String) -> CosmeticResult {
    let Ok(guard) = engines_lock().read() else {
        return CosmeticResult {
            hide_selectors: Vec::new(),
            force_hide_selectors: Vec::new(),
            procedural_actions: Vec::new(),
            exceptions: Vec::new(),
            injected_script: String::new(),
            generichide: false,
        };
    };
    let Some(ref engines) = *guard else {
        return CosmeticResult {
            hide_selectors: Vec::new(),
            force_hide_selectors: Vec::new(),
            procedural_actions: Vec::new(),
            exceptions: Vec::new(),
            injected_script: String::new(),
            generichide: false,
        };
    };

    let main_res = engines.main_engine.url_cosmetic_resources(&url);
    let trk_res = engines.tracker_engine.url_cosmetic_resources(&url);

    let mut procedural_actions: Vec<String> = main_res.procedural_actions.into_iter().collect();
    procedural_actions.extend(trk_res.procedural_actions);

    let mut exceptions: Vec<String> = main_res.exceptions.into_iter().collect();
    exceptions.extend(trk_res.exceptions);

    let injected_script = match (
        main_res.injected_script.is_empty(),
        trk_res.injected_script.is_empty(),
    ) {
        (true, true) => String::new(),
        (false, true) => main_res.injected_script,
        (true, false) => trk_res.injected_script,
        (false, false) => format!(
            "{{\n{}\n}}\n{{\n{}\n}}",
            main_res.injected_script, trk_res.injected_script
        ),
    };

    CosmeticResult {
        hide_selectors: main_res.hide_selectors.into_iter().collect(),
        force_hide_selectors: trk_res.hide_selectors.into_iter().collect(),
        procedural_actions,
        exceptions,
        injected_script,
        generichide: main_res.generichide || trk_res.generichide,
    }
}

#[napi]
pub fn hidden_class_id_selectors(
    classes: Vec<String>,
    ids: Vec<String>,
    exceptions: Vec<String>,
) -> HiddenClassIdResult {
    let Ok(guard) = engines_lock().read() else {
        return HiddenClassIdResult {
            hide_selectors: Vec::new(),
            force_hide_selectors: Vec::new(),
        };
    };
    let Some(ref engines) = *guard else {
        return HiddenClassIdResult {
            hide_selectors: Vec::new(),
            force_hide_selectors: Vec::new(),
        };
    };

    let exc_set: std::collections::HashSet<String> = exceptions.into_iter().collect();
    let hide_selectors = engines
        .main_engine
        .hidden_class_id_selectors(&classes, &ids, &exc_set);
    let force_hide_selectors = engines
        .tracker_engine
        .hidden_class_id_selectors(&classes, &ids, &exc_set);

    HiddenClassIdResult {
        hide_selectors,
        force_hide_selectors,
    }
}
