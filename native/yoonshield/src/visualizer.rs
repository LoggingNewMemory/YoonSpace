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
use std::f32::consts::PI;
use std::io::Read;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock, RwLock};
use std::thread::{self, JoinHandle};

const SAMPLE_RATE: f32 = 44100.0;
const FFT_SIZE: usize = 1024;
const HOP_SIZE: usize = 512;
const LOW_CUT_HZ: f32 = 50.0;
const HIGH_CUT_HZ: f32 = 12000.0;
const DEFAULT_BARS: usize = 28;

#[napi(object)]
pub struct VisualizerFrame {
    pub bars: Vec<f64>,
    pub active: bool,
    pub peak: f64,
}

struct SharedSpectrum {
    bars: Vec<f64>,
    active: bool,
    peak: f64,
}

struct VisualizerRuntime {
    stop_flag: Arc<AtomicBool>,
    child: Arc<Mutex<Option<Child>>>,
    thread: Option<JoinHandle<()>>,
    bar_count: usize,
}

static SPECTRUM: OnceLock<RwLock<SharedSpectrum>> = OnceLock::new();
static RUNTIME: OnceLock<Mutex<Option<VisualizerRuntime>>> = OnceLock::new();

fn spectrum_lock() -> &'static RwLock<SharedSpectrum> {
    SPECTRUM.get_or_init(|| {
        RwLock::new(SharedSpectrum {
            bars: vec![0.0; DEFAULT_BARS],
            active: false,
            peak: 0.0,
        })
    })
}

fn runtime_lock() -> &'static Mutex<Option<VisualizerRuntime>> {
    RUNTIME.get_or_init(|| Mutex::new(None))
}

/// In-place iterative Radix-2 Cooley-Tukey FFT.
fn fft_in_place(re: &mut [f32], im: &mut [f32]) {
    let n = re.len();
    debug_assert!(n.is_power_of_two() && im.len() == n);

    // Bit-reversal permutation
    let mut j = 0usize;
    for i in 1..n {
        let mut bit = n >> 1;
        while (j & bit) != 0 {
            j ^= bit;
            bit >>= 1;
        }
        j ^= bit;
        if i < j {
            re.swap(i, j);
            im.swap(i, j);
        }
    }

    // Butterfly stages
    let mut len = 2usize;
    while len <= n {
        let half = len >> 1;
        let angle = -2.0 * PI / (len as f32);
        let w_len_re = angle.cos();
        let w_len_im = angle.sin();

        let mut start = 0usize;
        while start < n {
            let mut w_re = 1.0f32;
            let mut w_im = 0.0f32;
            for k in 0..half {
                let u_idx = start + k;
                let v_idx = u_idx + half;
                let t_re = re[v_idx] * w_re - im[v_idx] * w_im;
                let t_im = re[v_idx] * w_im + im[v_idx] * w_re;

                re[v_idx] = re[u_idx] - t_re;
                im[v_idx] = im[u_idx] - t_im;
                re[u_idx] += t_re;
                im[u_idx] += t_im;

                let next_re = w_re * w_len_re - w_im * w_len_im;
                w_im = w_re * w_len_im + w_im * w_len_re;
                w_re = next_re;
            }
            start += len;
        }
        len <<= 1;
    }
}

fn build_band_ranges(bar_count: usize) -> Vec<(usize, usize)> {
    let max_bin = (FFT_SIZE / 2) - 1;
    let ratio = HIGH_CUT_HZ / LOW_CUT_HZ;
    let mut edges = Vec::with_capacity(bar_count + 1);
    for i in 0..=bar_count {
        let frac = (i as f32) / (bar_count as f32);
        let freq = LOW_CUT_HZ * ratio.powf(frac);
        let bin = ((freq * (FFT_SIZE as f32)) / SAMPLE_RATE).round() as usize;
        edges.push(bin.clamp(1, max_bin));
    }

    let mut ranges = Vec::with_capacity(bar_count);
    let mut prev_start = 1usize;
    for i in 0..bar_count {
        let start = edges[i].max(prev_start).min(max_bin);
        let end = edges[i + 1].max(start + 1).min(max_bin + 1);
        ranges.push((start, end));
        prev_start = start.max(1);
    }
    ranges
}

fn build_hann_window() -> Vec<f32> {
    let denom = (FFT_SIZE - 1) as f32;
    (0..FFT_SIZE)
        .map(|i| 0.5 * (1.0 - (2.0 * PI * (i as f32) / denom).cos()))
        .collect()
}

fn spawn_audio_capture() -> Option<Child> {
    // Primary: PulseAudio / PipeWire-Pulse monitor stream (16ms low-latency raw s16le mono)
    if let Ok(child) = Command::new("parec")
        .args([
            "--device=@DEFAULT_MONITOR@",
            "--format=s16le",
            "--rate=44100",
            "--channels=1",
            "--latency-msec=16",
            "--raw",
        ])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
    {
        return Some(child);
    }

    // Fallback: native PipeWire monitor capture
    if let Ok(child) = Command::new("pw-record")
        .args([
            "--target=@DEFAULT_AUDIO_SINK@",
            "--format=s16",
            "--rate=44100",
            "--channels=1",
            "-",
        ])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
    {
        return Some(child);
    }

    None
}

fn run_capture_loop(
    bar_count: usize,
    stop_flag: Arc<AtomicBool>,
    child_slot: Arc<Mutex<Option<Child>>>,
) {
    let Some(mut child) = spawn_audio_capture() else {
        if let Ok(mut spec) = spectrum_lock().write() {
            spec.active = false;
            spec.peak = 0.0;
            spec.bars.fill(0.0);
        }
        return;
    };

    let Some(mut stdout) = child.stdout.take() else {
        let _ = child.kill();
        let _ = child.wait();
        return;
    };

    if let Ok(mut slot) = child_slot.lock() {
        *slot = Some(child);
    }

    if let Ok(mut spec) = spectrum_lock().write() {
        spec.bars = vec![0.0; bar_count];
        spec.active = true;
        spec.peak = 0.0;
    }

    let window = build_hann_window();
    let bands = build_band_ranges(bar_count);

    let mut ring = vec![0.0f32; FFT_SIZE];
    let mut re = vec![0.0f32; FFT_SIZE];
    let mut im = vec![0.0f32; FFT_SIZE];
    let mut raw_bars = vec![0.0f32; bar_count];
    let mut blended_bars = vec![0.0f32; bar_count];
    let mut smoothed = vec![0.0f32; bar_count];
    let mut fall_vel = vec![0.0f32; bar_count];
    let mut sensitivity = 2.2f32;

    let hop_bytes = HOP_SIZE * 2;
    let mut pcm_buf = vec![0u8; hop_bytes];

    while !stop_flag.load(Ordering::Relaxed) {
        let mut filled = 0usize;
        let mut read_ok = true;
        while filled < hop_bytes {
            if stop_flag.load(Ordering::Relaxed) {
                read_ok = false;
                break;
            }
            match stdout.read(&mut pcm_buf[filled..]) {
                Ok(0) => {
                    read_ok = false;
                    break;
                }
                Ok(n) => filled += n,
                Err(e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
                Err(_) => {
                    read_ok = false;
                    break;
                }
            }
        }
        if !read_ok {
            break;
        }

        // Shift ring buffer left by HOP_SIZE and append new normalized samples
        ring.copy_within(HOP_SIZE..FFT_SIZE, 0);
        for i in 0..HOP_SIZE {
            let lo = pcm_buf[i * 2];
            let hi = pcm_buf[i * 2 + 1];
            let sample = i16::from_le_bytes([lo, hi]) as f32 / 32768.0;
            ring[FFT_SIZE - HOP_SIZE + i] = sample;
        }

        // Apply Hann window and run FFT
        for i in 0..FFT_SIZE {
            re[i] = ring[i] * window[i];
            im[i] = 0.0;
        }
        fft_in_place(&mut re, &mut im);

        // Compute frequency band energies with gentle cava-style high-freq EQ
        let mut frame_max = 0.0f32;
        for (idx, &(start, end)) in bands.iter().enumerate() {
            let mut sum_sq = 0.0f32;
            let count = (end - start).max(1) as f32;
            for b in start..end {
                let mag = (re[b] * re[b] + im[b] * im[b]).sqrt() / (FFT_SIZE as f32 * 0.25);
                sum_sq += mag * mag;
            }
            let rms = (sum_sq / count).sqrt();
            let pos = (idx as f32) / (bar_count.max(1) as f32);
            let eq = 0.72 + 2.15 * pos.powf(1.25);
            let val = rms * eq;
            raw_bars[idx] = val;
            if val > frame_max {
                frame_max = val;
            }
        }

        // Cava-style automatic sensitivity (autosens)
        if frame_max > 0.0008 {
            let scaled_peak = frame_max * sensitivity;
            if scaled_peak > 1.04 {
                sensitivity = (sensitivity * 0.94).max(0.35);
            } else if scaled_peak < 0.70 {
                sensitivity = (sensitivity * 1.018).min(14.0);
            }
        }

        for i in 0..bar_count {
            let normalized = (raw_bars[i] * sensitivity).clamp(0.0, 1.35);
            // Soft perceptual compression
            raw_bars[i] = if normalized < 0.012 {
                0.0
            } else {
                normalized.powf(0.82).min(1.0)
            };
        }

        // Monstercat-style neighbor cohesion
        for i in 0..bar_count {
            let left = if i > 0 { raw_bars[i - 1] } else { raw_bars[i] };
            let right = if i + 1 < bar_count {
                raw_bars[i + 1]
            } else {
                raw_bars[i]
            };
            blended_bars[i] = (0.14 * left + 0.72 * raw_bars[i] + 0.14 * right).clamp(0.0, 1.0);
        }

        // Fast attack + smooth quadratic gravity falloff
        let mut peak = 0.0f32;
        for i in 0..bar_count {
            let target = blended_bars[i];
            let prev = smoothed[i];
            let next = if target >= prev {
                fall_vel[i] = 0.0;
                prev * 0.25 + target * 0.75
            } else {
                fall_vel[i] = (fall_vel[i] + 0.0042).min(0.12);
                (prev - fall_vel[i]).max(target).max(0.0)
            };
            smoothed[i] = next;
            if next > peak {
                peak = next;
            }
        }

        if let Ok(mut spec) = spectrum_lock().write() {
            if spec.bars.len() != bar_count {
                spec.bars.resize(bar_count, 0.0);
            }
            for i in 0..bar_count {
                spec.bars[i] = smoothed[i] as f64;
            }
            spec.peak = peak as f64;
            spec.active = true;
        }
    }

    // Ensure child process is cleanly terminated
    if let Ok(mut slot) = child_slot.lock() {
        if let Some(mut c) = slot.take() {
            let _ = c.kill();
            let _ = c.wait();
        }
    }

    if let Ok(mut spec) = spectrum_lock().write() {
        spec.active = false;
        spec.peak = 0.0;
        spec.bars.fill(0.0);
    }
}

fn stop_runtime_locked(guard: &mut Option<VisualizerRuntime>) {
    if let Some(mut rt) = guard.take() {
        rt.stop_flag.store(true, Ordering::SeqCst);
        if let Ok(mut slot) = rt.child.lock() {
            if let Some(mut c) = slot.take() {
                let _ = c.kill();
                let _ = c.wait();
            }
        }
        if let Some(handle) = rt.thread.take() {
            let _ = handle.join();
        }
    }
}

#[napi]
pub fn visualizer_start(bar_count: Option<u32>) -> bool {
    let bars = bar_count
        .map(|n| (n as usize).clamp(8, 64))
        .unwrap_or(DEFAULT_BARS);

    let Ok(mut guard) = runtime_lock().lock() else {
        return false;
    };

    if let Some(ref existing) = *guard {
        if existing.bar_count == bars && !existing.stop_flag.load(Ordering::Relaxed) {
            return true;
        }
        stop_runtime_locked(&mut guard);
    }

    let stop_flag = Arc::new(AtomicBool::new(false));
    let child_slot: Arc<Mutex<Option<Child>>> = Arc::new(Mutex::new(None));

    let thread_stop = Arc::clone(&stop_flag);
    let thread_child = Arc::clone(&child_slot);

    let handle = thread::Builder::new()
        .name("yoonspace-audio-viz".into())
        .spawn(move || {
            run_capture_loop(bars, thread_stop, thread_child);
        })
        .ok();

    if handle.is_none() {
        return false;
    }

    *guard = Some(VisualizerRuntime {
        stop_flag,
        child: child_slot,
        thread: handle,
        bar_count: bars,
    });
    true
}

#[napi]
pub fn visualizer_stop() -> bool {
    let Ok(mut guard) = runtime_lock().lock() else {
        return false;
    };
    stop_runtime_locked(&mut guard);
    true
}

#[napi]
pub fn visualizer_get_frame() -> VisualizerFrame {
    let Ok(spec) = spectrum_lock().read() else {
        return VisualizerFrame {
            bars: vec![0.0; DEFAULT_BARS],
            active: false,
            peak: 0.0,
        };
    };
    VisualizerFrame {
        bars: spec.bars.clone(),
        active: spec.active,
        peak: spec.peak,
    }
}
