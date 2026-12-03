<img width="1920" height="1080" alt="Banner" src="https://github.com/user-attachments/assets/ff4b5684-18e7-4315-a917-f09cbda30255" />

A lightweight Chromium-based browser for engineers, built with Electron (`BaseWindow` + `WebContentsView`), TypeScript, Tailwind CSS, and a native Rust `adblock-rust` shield engine.

> **Disclaimer:** YoonSpace is currently in **Nightly (Experimental)** (`vNightly`). Expect bugs, incomplete features, and breaking changes.

License: [GPL-3.0](LICENSE)

---

## Features

- **Chromium Engine (`BaseWindow` + `WebContentsView`)**: Hardware-accelerated Blink + V8 rendering with Wayland/X11 Ozone auto-detection (`--ozone-platform-hint=auto`).
- **Side-by-Side Split View**:
  - Open two pages in a single tab with independent navigation, zoom, and reload controls.
  - Draggable middle splitter clamped between `30/70` and `70/30` (double-click to reset to `50/50`).
  - Click either pane header to focus the omnibar for that pane and navigate in-place.
  - Save and launch custom Split Presets from the start page, or drag tabs to snap left/right.
- **YoonShield (Native `adblock-rust` Engine)**:
  - Compiled Rust N-API addon (`native/yoonshield.node`) powered by Brave's `adblock-rust`.
  - Uses filter lists and surrogate redirect resources in `resources/shield/` (`brave-main-list.txt`, `easyprivacy.txt`, `coin-miners.txt`, `brave-unbreak.txt`, `brave-resources.json`).
  - Injects network blocking, surrogate redirects, cosmetic CSS hiding, and scriptlets at `document_start`, with per-tab block breakdowns, HTTPS upgrade, and optional fingerprinting protection (`aggressive_sandbox`).
- **YoonPerformance**:
  - Real-time Linux process RAM telemetry (true `Pss` via `/proc/<pid>/smaps_rollup`), CPU usage (`/proc/stat`), frequency/governor/EPP (`/sys/devices/system/cpu/`), and battery status.
  - System power profile switching via `powerprofilesctl` (`power-saver`, `balanced`, `performance`).
- **Music & Media Control**:
  - Controls HTML5 audio/video across both the active tab and background playing tabs (play/pause, seek, +/-10s, mute, remembered volume, and Picture-in-Picture toggle).
- **Chrome Extensions Support**:
  - Install extensions directly from a Chrome Web Store URL / extension ID (automatic CRX3 unpacking) or load an unpacked folder from **Settings -> Chrome Extensions**.
  - Pin/unpin extension icons to the top-right toolbar with auto-sized popup views.
- **Downloads, Bookmarks, History, Wallpapers & Vault**:
  - Built-in download manager (`will-download`) with progress tracking and folder selection.
  - Bookmarks with cached site logos, searchable browsing history, custom wallpaper folder (`wallpaper://` protocol), and an AES-256-GCM encrypted credentials/tokens vault.

---

## Prerequisites

- **Linux** (X11 or Wayland)
- **Node.js** and **npm**
- **Rust & Cargo** (for building `native/yoonshield.node`)
- **`unzip`** (or `python3` for extracting Chrome Web Store `.crx` archives)
- **`powerprofilesctl`** (optional, for system power profile switching in YoonPerformance)

---

## Build, Install & Uninstall

### Quick Start (From Source)

```bash
./build.sh
npm start
```

- `VERSION` is defined at the top of `build.sh` (`VERSION="Nightly"`, displayed as `vNightly`) and automatically synced to `package.json` and the UI (`__APP_VERSION__`).
- To force rebuilding the native Rust shield addon:

```bash
./build.sh --rebuild-shield
```

### Development Mode

```bash
# Terminal 1: Vite dev server
npm run dev

# Terminal 2: Electron dev client
npm run dev:electron
```

### Package Single-Binary Release (AppImage + Zip)

Build a standalone Linux `AppImage` and package it into `release/YoonSpace-Nightly-linux-x86_64.zip` (containing the `.AppImage`, `install.sh`, `uninstall.sh`, and `icon.png`):

```bash
npm run dist:linux
```

### Local User Installation

Install to `~/.local/share/yoonspace-app`, `~/.local/bin/yoonspace`, and `~/.local/share/applications/yoonspace.desktop` (works both from an extracted release `.zip` and from a source checkout):

```bash
./install.sh
```

### Uninstall

```bash
# Remove app binary, launcher, and desktop entry (preserves user data)
./uninstall.sh

# Remove everything including config, data, and cache
./uninstall.sh --purge
```

---

## Project Structure

```text
YoonSpace/
├── build.sh                  # Build script (syncs VERSION, builds shield, frontend, Electron)
├── install.sh                # Local XDG user installer (.desktop + ~/.local/bin/yoonspace)
├── uninstall.sh              # Uninstaller (--purge optional)
├── electron/                 # Electron main process, preloads, and Chromium managers
│   ├── main.ts               # BaseWindow, IPC handlers, UA/Client-Hints, wallpaper:// protocol
│   ├── preload.ts            # Main UI contextBridge (window.yoonspaceIPC)
│   ├── tabPreload.ts         # Tab preload (cosmetics, scriptlets, Ctrl+Scroll zoom)
│   ├── splitDividerPreload.ts# Split view middle divider preload
│   ├── webviewManager.ts     # Tab & split WebContentsView lifecycle, media, zoom, shortcuts
│   ├── shield.ts             # Native adblock-rust N-API loader & webRequest filtering
│   ├── extensions.ts         # Chrome Web Store CRX3 unpacker, registry, toolbar popup
│   ├── downloads.ts          # Chromium will-download manager
│   ├── storage.ts            # Config, bookmarks, history, favicons, wallpapers, cache
│   ├── system.ts             # PSS telemetry, YoonPerformance, overlay toast notifications
│   ├── vault.ts              # AES-256-GCM credentials & engineer tokens vault
│   └── state.ts              # Shared XDG paths & auth/UI helpers
├── native/yoonshield/        # Rust N-API crate wrapping Brave adblock-rust
├── resources/                # App icons and shield filter lists
└── src/                      # Vite + TypeScript + Tailwind CSS browser UI
```

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl + L` / `Cmd + L` | Focus address bar |
| `Ctrl + T` / `Cmd + T` | New tab / Home |
| `Ctrl + W` / `Cmd + W` | Close active tab |
| `Ctrl + R` / `F5` | Reload (`Shift` to bypass cache) |
| `Alt + Left` / `Alt + Right` | Back / Forward |
| `Ctrl + +` / `Ctrl + -` / `Ctrl + 0` | Zoom in / out / reset |
| `Ctrl + Scroll` | Zoom active tab or split pane |
| `Ctrl + D` / `Ctrl + H` / `Ctrl + ,` | Bookmarks / History / Settings |
| `F12` / `Ctrl + Shift + I` | Toggle DevTools |

---

## User Data Paths

- **Config & Chromium Profile**: `~/.config/yoonspace/`
- **Bookmarks, History, Downloads, Extensions & Vault**: `~/.local/share/yoonspace/`
- **Shield & Favicon Cache**: `~/.cache/yoonspace/`

---

## Developer Notice

This software was built with the help of LLM (Large Language Model). If you want to port it to Windows, MacOS, (Or whatever, as long you still follow GPLv3). PLEASE DO SO! 
I don't forbid you to learn with LLM. And yes, ignore those anti-AI. Don't listen to them.

---

## Thanks To

- **Brave team** for references (`brave-core`) and `adblock-rust`.

---

## Support Me

- [SociaBuzz (Global)](https://sociabuzz.com/kanagawa_yamada/tribe)
- [QRIS (Local/ID)](https://t.me/KLAGen2/1166)
