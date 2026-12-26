<img width="1920" height="1080" alt="Banner" src="https://github.com/user-attachments/assets/ff4b5684-18e7-4315-a917-f09cbda30255" />

A lightweight Chromium-based browser for engineers, built with Electron (`BaseWindow` + `WebContentsView`), TypeScript, Tailwind CSS, and a native Rust N-API core (`adblock-rust` shield, indexed history engine, parallel cache scanner, and async Linux `/proc` telemetry).

> **Disclaimer:** YoonSpace is currently in **Nightly (Experimental)** (`vNightly`). Expect bugs, incomplete features, and breaking changes.

License: [GPL-3.0](LICENSE)

---

## Features

- **Chromium Engine (`BaseWindow` + `WebContentsView`)**:
  - Hardware-accelerated Blink + V8 rendering with Wayland/X11 Ozone auto-detection (`--ozone-platform-hint=auto`) and HTML5 / `F11` fullscreen support.
- **Side-by-Side Split View & Pop-Out Windows**:
  - Open two pages in a single tab with independent navigation, zoom, and reload controls.
  - Draggable middle splitter clamped between `30/70` and `70/30` (double-click to reset to `50/50`).
  - Click either pane (or its header) to focus the omnibar and active Chrome extensions (e.g. Dark Reader) on that pane.
  - Save and launch custom Split Presets from the start page, drag tabs to snap left/right, or drag a tab outside the main window to detach it into a standalone pop-out window (with multi-monitor placement).
- **Forbidden Mode (Private Browsing)**:
  - Isolated in-memory session (`forbidden-mode` partition when **Empty Domain** is enabled) with YoonShield attached, ephemeral downloads, temporary site permissions, spellchecker disabled, `X-Client-Data` stripped, cross-origin `Referer` downgraded to origin-only, and zero local history or autocomplete shortcut recording.
  - Automatically closes Forbidden tabs and wipes Forbidden session data when entering or exiting, while preserving normal tabs and browsing state.
  - Lazy-loaded entry/exit transition animations configurable under **Settings -> Forbidden Mode -> Animation Selection** (`Random` with matched enter/exit pairs, `Default`, `Nekopara`, `Blue Archive`, `Arknights`, `Arknights: Endfield`, `Zenless Zone Zero`, `Genshin Impact`, `Honkai: Star Rail`, and `Umamusume: Pretty Derby`), or disable animations completely.
- **YoonShield (Native `adblock-rust` Engine)**:
  - Compiled Rust N-API addon (`native/yoonshield.node`) powered by Brave's `adblock-rust`.
  - Uses filter lists and surrogate redirect resources in `resources/shield/` (`brave-main-list.txt`, `easyprivacy.txt`, `coin-miners.txt`, `brave-unbreak.txt`, `brave-resources.json`).
  - Network blocking, surrogate redirects, cosmetic CSS hiding, and scriptlets at `document_start`, with per-tab block breakdowns, HTTPS upgrade, and optional fingerprinting protection (`aggressive_sandbox`).
- **DeepSeek AI Assistant**:
  - Blue fish button next to YoonShield opens a DeepSeek sidebar with the embedded `chat.deepseek.com` website and a persistent login session, so you sign in with your normal DeepSeek email/password account.
  - Automatically reads the currently active tab and sends its readable content into the DeepSeek website composer for summaries or custom questions. In Split View it automatically includes both panes, and it follows tab switches without needing manual selection.
- **Secure DNS (DNS over HTTPS)**:
  - Backed by Electron's native Chromium host resolver (`app.configureHostResolver`) under **Settings -> Secure DNS**.
  - Supports **OS Default (Automatic)** and **Custom Provider (DoH Only)** modes with built-in RFC 8484 presets (`Cloudflare`, `Google`, `NextDNS`, `OpenDNS`, `CleanBrowsing`, `Wikimedia`, `AdGuard DNS`), custom space-separated `https://` URI templates, and a live **Test DNS** latency probe.
- **Smart Omnibar & Autocomplete**:
  - Inline type-ahead URL completion, bookmarks/open-tabs/history matching, and live search suggestions (`Google`, `DuckDuckGo`, `Brave Search`).
  - Local recursive-descent arithmetic evaluator (`= <answer>` with one-click copy; skips remote suggest calls for math queries), fuzzy subsequence matching, and prefix shortcut learning (disabled in Forbidden Mode).
- **YoonPerformance & Native Rust Telemetry**:
  - Async Rust Linux process RAM telemetry (true `Pss` via `/proc/<pid>/smaps_rollup`), CPU usage (`/proc/stat`), frequency/governor/EPP (`/sys/devices/system/cpu/`), and battery status.
  - System power profile switching via `powerprofilesctl` (`power-saver`, `balanced`, `performance`).
- **YoonSpace Themes & Interface**:
  - Collapsible Arc-style vertical dock (`64px` compact icon rail ↔ `220px` expanded sidebar) with drag-to-reorder tabs and Reload/Stop (`×`) navigation control.
  - Full-screen theme picker under **Settings -> Interface -> YoonSpace Theme** with 9 accent themes (`Default (YoonSpace)` / *Nam Ha-Yoon*, `Nekopara`, `Blue Archive`, `Arknights`, `Arknights: Endfield`, `Zenless Zone Zero`, `Genshin Impact`, `Honkai: Star Rail`, and `Umamusume: Pretty Derby`) preserving YoonSpace's flat dark surfaces.
  - Configurable UI Scale (`75%`–`150%`, default `100%`), custom homepage wallpaper folder (`wallpaper://` protocol) with ordering, auto-cycle timer, and transparency controls, and 100% offline bundled local fonts (`Google Sans`, `Inter`, `JetBrains Mono`, `Gelasio`, `Noto Serif JP`, `Material Symbols Outlined`).
- **Music & Media Control**:
  - Controls HTML5 audio/video across both the active tab and background playing tabs (play/pause, seek, +/-10s, mute, remembered volume, Picture-in-Picture toggle, and cropped 1:1 cover artwork when available).
- **Chrome Extensions & Site Permissions**:
  - Install extensions directly from a Chrome Web Store URL / extension ID (automatic CRX3 unpacking) or load an unpacked folder from **Settings -> Chrome Extensions**, and pin/unpin icons with auto-sized popups.
  - Per-origin site permission prompts, omnibar popover, and centralized management under **Settings -> Site Permissions**.
- **Downloads, Bookmarks, Rust-Indexed History & Storage**:
  - Built-in download manager (`will-download`) with KDE Plasma-style stacked, theme-colored notification overlays for live progress & completion (Hide/Cancel/Open/Show in Folder), configurable auto-dismiss (`3s` / `5s` / `Never` under **Settings -> Downloads**), pulsing titlebar indicator, folder selection, and automatic cleanup of deleted files.
  - Bookmarks with cached site logos, folders with animated FLIP grid expansion, drag-in/drag-out folder management, and sidebar drag-to-reorder; fast Rust-indexed browsing history with fuzzy search and debounced atomic persistence; parallel async cache directory inspection/clearing and persistent cookie clearing under **Settings -> User Data**.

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
- To force rebuilding the native Rust addon (`native/yoonshield.node`):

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

## Keyboard Shortcuts

YoonSpace keeps only essential browser shortcuts so web apps like Canva, Google Docs, Figma, YouTube, and browser games can use their own native shortcuts—such as `F` for fullscreen and `Escape` to exit fullscreen, or `Ctrl + B`, `Ctrl + D`, `Ctrl + H`, `Ctrl + F`, and `Ctrl + Scroll`—without conflicts. Website-initiated fullscreen is handled natively by Chromium.

| Shortcut | Action |
| :--- | :--- |
| `Ctrl + L` | Focus address bar |
| `Ctrl + T` | New tab / Home |
| `Ctrl + W` | Close active tab |
| `Ctrl + F` | Find in page |
| `Ctrl + R` / `F5` | Reload (`Shift` to bypass cache) |
| `Alt + Left` / `Alt + Right` | Back / Forward |
| `Ctrl + +` / `Ctrl + -` / `Ctrl + 0` | Zoom in / out / reset |
| `Ctrl + Scroll` | Zoom active tab or split pane |
| `Ctrl + D` / `Ctrl + H` / `Ctrl + ,` | Bookmarks / History / Settings |
| `Ctrl + B` | Expand / collapse sidebar dock |
| `F11` | Toggle fullscreen |
| `F12` / `Ctrl + Shift + I` | Toggle DevTools |
| `Escape` | Close open drawer / overlay / Settings / History |

When a website defines its own shortcut for the same key combination, the website wins: YoonSpace only handles its browser shortcut if the page does not consume the key first.

---

## User Data Paths

- **Config & Chromium Profile** (`$XDG_CONFIG_HOME/yoonspace`): `~/.config/yoonspace/` (`config.json`, `permissions.json`, and Chromium session data)
- **App Data** (`$XDG_DATA_HOME/yoonspace`): `~/.local/share/yoonspace/` (`bookmarks.json`, `history.json`, `downloads.json`, `extensions/`)
- **Cache** (`$XDG_CACHE_HOME/yoonspace`): `~/.cache/yoonspace/` (`shield/` compiled `adblock-rust` `.dat` engines and `favicons/`)
- **Installed App** (via `./install.sh`): `~/.local/share/yoonspace-app/`, `~/.local/bin/yoonspace`, `~/.local/share/applications/yoonspace.desktop`

---

## Rules for Adding a Forbidden Mode Animation

When contributing or adding a new Forbidden Mode transition animation:

1. **Bundle all fonts locally as `.woff2`**: Every font family referenced by the animation **must** be bundled locally as `.woff2` inside `src/assets/fonts/` and declared via `@font-face` in `src/styles/fonts.css` (use open-source/redistributable fonts such as SIL OFL, and subset CJK/special-glyph fonts to keep bundle size small). **Never** load fonts from external APIs/CDNs (e.g. Google Fonts) or rely on unbundled OS fonts.
2. **Keep animations lazy-loaded**: Place the implementation in `src/components/<name>_transition.ts` and `src/styles/<name>.css`, and register it via dynamic `import()` in `src/components/forbidden_animations_registry.ts`.
3. **Support both enter and exit cleanly**: Implement matched enter/exit transitions and remove all temporary DOM elements, timers, and listeners once the animation completes.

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
