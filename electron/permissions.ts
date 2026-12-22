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

import {
  ipcMain,
  session,
  type MediaAccessPermissionRequest,
  type WebContents,
} from "electron";
import * as path from "path";
import {
  SITE_PERMISSION_LABELS,
  type SitePermissionDecision,
  type SitePermissionsMap,
  type SitePermissionType,
} from "../src/types";
import { hideOmnibarPopup } from "./omnibarOverlay";
import { OverlayView } from "./overlayView";
import { emitToUI, getMainWindow, getUIView } from "./state";
import {
  clearSitePermissions,
  getSitePermissionsForOrigin,
  loadSitePermissions,
  setSitePermission,
} from "./storage";
import { getActiveWebContents, getCurrentWebviewBounds } from "./webviewManager";

interface PermissionMeta {
  key: SitePermissionType;
  label: string;
  requestText: string;
  iconSvg: string;
}

const PERMISSION_META: Record<SitePermissionType, PermissionMeta> = {
  notifications: {
    key: "notifications",
    label: "Notifications",
    requestText: "Show notifications",
    iconSvg: `<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>`,
  },
  camera: {
    key: "camera",
    label: "Camera",
    requestText: "Use your camera",
    iconSvg: `<path d="M23 7l-7 5 7 5V7z"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/>`,
  },
  microphone: {
    key: "microphone",
    label: "Microphone",
    requestText: "Use your microphone",
    iconSvg: `<path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/>`,
  },
  geolocation: {
    key: "geolocation",
    label: "Location",
    requestText: "Know your location",
    iconSvg: `<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>`,
  },
  clipboard: {
    key: "clipboard",
    label: "Clipboard",
    requestText: "See text and images copied to clipboard",
    iconSvg: `<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1" ry="1"/>`,
  },
  display_capture: {
    key: "display_capture",
    label: "Screen Share",
    requestText: "Share your screen",
    iconSvg: `<rect x="2" y="3" width="20" height="14" rx="2" ry="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/>`,
  },
  midi: {
    key: "midi",
    label: "MIDI Devices",
    requestText: "Access MIDI devices",
    iconSvg: `<rect x="2" y="5" width="20" height="14" rx="2"/><line x1="6" y1="5" x2="6" y2="14"/><line x1="10" y1="5" x2="10" y2="14"/><line x1="14" y1="5" x2="14" y2="14"/><line x1="18" y1="5" x2="18" y2="14"/>`,
  },
  pointer_lock: {
    key: "pointer_lock",
    label: "Pointer Lock",
    requestText: "Lock your mouse cursor",
    iconSvg: `<path d="M3 3l7.07 16.97 2.51-7.39 7.39-2.51L3 3z"/>`,
  },
  idle_detection: {
    key: "idle_detection",
    label: "Idle Detection",
    requestText: "Know when you are actively using this device",
    iconSvg: `<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>`,
  },
  local_fonts: {
    key: "local_fonts",
    label: "Fonts",
    requestText: "Access local fonts on your device",
    iconSvg: `<polyline points="4 7 4 4 20 4 20 7"/><line x1="9" y1="20" x2="15" y2="20"/><line x1="12" y1="4" x2="12" y2="20"/>`,
  },
  window_management: {
    key: "window_management",
    label: "Window Management",
    requestText: "Manage windows on your displays",
    iconSvg: `<rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/>`,
  },
  sensors: {
    key: "sensors",
    label: "Motion Sensors",
    requestText: "Access motion and orientation sensors",
    iconSvg: `<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>`,
  },
  speaker_selection: {
    key: "speaker_selection",
    label: "Audio Output",
    requestText: "Select audio output devices",
    iconSvg: `<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>`,
  },
  usb: {
    key: "usb",
    label: "USB Devices",
    requestText: "Connect to USB devices",
    iconSvg: `<path d="M12 2v14"/><path d="M8 6l4-4 4 4"/><circle cx="12" cy="19" r="3"/><path d="M6 12v-2h3"/><path d="M18 12v-2h-3"/>`,
  },
  hid: {
    key: "hid",
    label: "HID Devices",
    requestText: "Connect to HID devices",
    iconSvg: `<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="8" cy="12" r="1.5"/><circle cx="16" cy="12" r="1.5"/>`,
  },
  serial: {
    key: "serial",
    label: "Serial Ports",
    requestText: "Connect to serial ports",
    iconSvg: `<rect x="3" y="7" width="18" height="10" rx="2"/><line x1="7" y1="11" x2="7" y2="13"/><line x1="12" y1="11" x2="12" y2="13"/><line x1="17" y1="11" x2="17" y2="13"/>`,
  },
  file_system: {
    key: "file_system",
    label: "File System",
    requestText: "Read or edit local files",
    iconSvg: `<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>`,
  },
  local_network: {
    key: "local_network",
    label: "Local Network",
    requestText: "Access devices on your local network",
    iconSvg: `<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/>`,
  },
  ar_vr: {
    key: "ar_vr",
    label: "VR / AR",
    requestText: "Use virtual or augmented reality devices",
    iconSvg: `<path d="M2 8a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-4l-2-3h-4l-2 3H4a2 2 0 0 1-2-2V8z"/><circle cx="8" cy="12" r="2"/><circle cx="16" cy="12" r="2"/>`,
  },
  keyboard_lock: {
    key: "keyboard_lock",
    label: "Keyboard Lock",
    requestText: "Lock your keyboard keys",
    iconSvg: `<rect x="2" y="6" width="20" height="12" rx="2"/><line x1="6" y1="10" x2="6" y2="10"/><line x1="10" y1="10" x2="10" y2="10"/><line x1="14" y1="10" x2="14" y2="10"/><line x1="18" y1="10" x2="18" y2="10"/><line x1="7" y1="14" x2="17" y2="14"/>`,
  },
  payment_handler: {
    key: "payment_handler",
    label: "Payment Handlers",
    requestText: "Install payment handlers",
    iconSvg: `<rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/>`,
  },
  persistent_storage: {
    key: "persistent_storage",
    label: "Persistent Storage",
    requestText: "Store data persistently on your device",
    iconSvg: `<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/>`,
  },
  open_external: {
    key: "open_external",
    label: "External Apps",
    requestText: "Open an external application",
    iconSvg: `<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>`,
  },
};

// Non-sensitive standard web capabilities allowed without prompting
const AUTO_ALLOWED_PERMISSIONS = new Set<string>([
  "fullscreen",
  "automatic-fullscreen",
  "clipboard-sanitized-write",
  "mediaKeySystem",
  "screen-wake-lock",
]);

function mapElectronPermission(
  permission: string,
  details?: unknown
): SitePermissionType[] | "allow" | "deny" {
  if (AUTO_ALLOWED_PERMISSIONS.has(permission)) {
    return "allow";
  }

  switch (permission) {
    case "notifications":
      return ["notifications"];
    case "media": {
      const d = details as (MediaAccessPermissionRequest & { mediaType?: string }) | undefined;
      if (d?.mediaTypes && Array.isArray(d.mediaTypes) && d.mediaTypes.length > 0) {
        const mapped: SitePermissionType[] = [];
        if (d.mediaTypes.includes("video")) mapped.push("camera");
        if (d.mediaTypes.includes("audio")) mapped.push("microphone");
        return mapped.length > 0 ? mapped : ["camera", "microphone"];
      }
      if (d?.mediaType === "video") return ["camera"];
      if (d?.mediaType === "audio") return ["microphone"];
      return ["camera", "microphone"];
    }
    case "geolocation":
    case "geolocation-approximate":
      return ["geolocation"];
    case "clipboard-read":
    case "deprecated-sync-clipboard-read":
      return ["clipboard"];
    case "display-capture":
      return ["display_capture"];
    case "midi":
    case "midiSysex":
      return ["midi"];
    case "pointerLock":
      return ["pointer_lock"];
    case "idle-detection":
      return ["idle_detection"];
    case "local-fonts":
      return ["local_fonts"];
    case "window-management":
      return ["window_management"];
    case "sensors":
      return ["sensors"];
    case "speaker-selection":
      return ["speaker_selection"];
    case "usb":
      return ["usb"];
    case "hid":
      return ["hid"];
    case "serial":
      return ["serial"];
    case "fileSystem":
      return ["file_system"];
    case "local-network":
    case "local-network-access":
    case "loopback-network":
      return ["local_network"];
    case "ar":
    case "vr":
    case "hand-tracking":
      return ["ar_vr"];
    case "keyboardLock":
      return ["keyboard_lock"];
    case "payment-handler":
      return ["payment_handler"];
    case "persistent-storage":
      return ["persistent_storage"];
    case "openExternal":
      return ["open_external"];
    default:
      // Remaining internal/unsupported permissions (storage-access, background-sync, nfc, etc.) are declined by default
      return "deny";
  }
}

function isInternalWebContents(wc: WebContents | null): boolean {
  if (!wc || wc.isDestroyed()) return false;
  const ui = getUIView();
  if (ui && !ui.webContents.isDestroyed() && ui.webContents.id === wc.id) {
    return true;
  }
  const url = wc.getURL() || "";
  if (
    url.startsWith("devtools://") ||
    url.startsWith("chrome-extension://") ||
    url.startsWith("chrome://")
  ) {
    return true;
  }
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl && url.startsWith(devUrl)) {
    return true;
  }
  return false;
}

export function normalizePermissionOrigin(rawUrl: string): string | null {
  if (!rawUrl) return null;
  try {
    const u = new URL(rawUrl);
    if (u.protocol === "http:" || u.protocol === "https:") {
      return u.origin;
    }
    if (u.protocol === "file:") {
      return "file://";
    }
    return null;
  } catch {
    return null;
  }
}

function formatOriginDisplay(origin: string): string {
  if (origin === "file://") return "Local File";
  try {
    return new URL(origin).host || origin;
  } catch {
    return origin;
  }
}

// ---------- Prompt Overlay ----------

const PROMPT_HTML = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%;
    background: transparent;
    color: #e5e2e1;
    font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    overflow: hidden;
    user-select: none;
  }
  .card {
    margin: 0;
    border-radius: 12px;
    background: #1b1b1f;
    border: 1px solid #3a3a44;
    padding: 14px 16px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 10px;
  }
  .origin-wrap {
    min-width: 0;
    flex: 1;
  }
  .origin {
    font-size: 13px;
    font-weight: 600;
    color: #ffffff;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .subtitle {
    font-size: 11px;
    color: #9c9a98;
    margin-top: 2px;
  }
  .close-btn {
    width: 22px;
    height: 22px;
    border-radius: 6px;
    border: none;
    background: transparent;
    color: #9c9a98;
    font-size: 16px;
    line-height: 1;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .close-btn:hover {
    background: #2b2b33;
    color: #ffffff;
  }
  .perms {
    display: flex;
    flex-direction: column;
    gap: 7px;
  }
  .perm-row {
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 7px 10px;
    border-radius: 8px;
    background: #202026;
    border: 1px solid #2d2d35;
    font-size: 12px;
    color: #e5e2e1;
  }
  .perm-icon {
    width: 16px;
    height: 16px;
    color: #f85e2a;
    flex-shrink: 0;
  }
  .actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
  }
  .btn {
    height: 30px;
    padding: 0 14px;
    border-radius: 8px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    border: 1px solid transparent;
    transition: background 0.12s ease, border-color 0.12s ease;
  }
  .btn-block {
    background: #27272e;
    border-color: #383842;
    color: #d6d3d1;
  }
  .btn-block:hover {
    background: #3a2323;
    border-color: #5c3333;
    color: #fca5a5;
  }
  .btn-allow {
    background: #f85e2a;
    color: #0b0d12;
  }
  .btn-allow:hover {
    background: #ff7343;
  }
</style>
</head>
<body>
  <div class="card">
    <div class="header">
      <div class="origin-wrap">
        <div id="origin" class="origin"></div>
        <div class="subtitle">wants permission to:</div>
      </div>
      <button id="btn-dismiss" class="close-btn" title="Dismiss (decline this time)">&times;</button>
    </div>
    <div id="perms" class="perms"></div>
    <div class="actions">
      <button id="btn-block" class="btn btn-block">Block</button>
      <button id="btn-allow" class="btn btn-allow">Allow</button>
    </div>
  </div>
<script>
  window.__setPromptData = function(data) {
    document.getElementById("origin").textContent = data.displayOrigin || data.origin || "";
    const permsEl = document.getElementById("perms");
    permsEl.innerHTML = "";
    for (const item of (data.items || [])) {
      const row = document.createElement("div");
      row.className = "perm-row";
      row.innerHTML = '<svg class="perm-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + item.iconSvg + '</svg><span></span>';
      row.querySelector("span").textContent = item.requestText;
      permsEl.appendChild(row);
    }
  };
  document.getElementById("btn-allow").addEventListener("click", () => window.permissionBridge?.respondPrompt("allow"));
  document.getElementById("btn-block").addEventListener("click", () => window.permissionBridge?.respondPrompt("block"));
  document.getElementById("btn-dismiss").addEventListener("click", () => window.permissionBridge?.respondPrompt("dismiss"));
</script>
</body>
</html>`;

interface PendingPermissionRequest {
  id: string;
  webContents: WebContents;
  origin: string;
  displayOrigin: string;
  types: SitePermissionType[];
  typesKey: string;
  callbacks: Array<(granted: boolean) => void>;
  cleanupFns: Array<() => void>;
  ephemeral?: boolean;
}

const ephemeralPermissions = new Map<
  string,
  Partial<Record<SitePermissionType, SitePermissionDecision>>
>();
const attachedPermissionSessions = new WeakMap<Electron.Session, boolean>();

/**
 * Returns each known site permission's effective decision for the given URL in
 * the session used by `webContents`. Used by the preload shim so the web
 * Permissions API can report "prompt" instead of "denied" while a site is still
 * waiting for the user to answer YoonSpace's permission prompt.
 */
export function getPermissionDecisionsForWebContents(
  webContents: WebContents,
  rawUrl: string
): Partial<Record<SitePermissionType, SitePermissionDecision>> {
  const origin = normalizePermissionOrigin(rawUrl);
  if (!origin) return {};
  const ephemeral = attachedPermissionSessions.get(webContents.session) ?? false;
  const stored = ephemeral
    ? getEphemeralPermissionsForOrigin(origin)
    : getSitePermissionsForOrigin(origin);
  const decisions: Partial<Record<SitePermissionType, SitePermissionDecision>> = {};
  for (const key of Object.keys(PERMISSION_META) as SitePermissionType[]) {
    decisions[key] = stored[key] === "allow" || stored[key] === "block" ? stored[key] : "ask";
  }
  return decisions;
}

function syncPermissionDecisionsToWebContents(
  webContents: WebContents | null | undefined,
  rawUrl: string
): void {
  if (!webContents || webContents.isDestroyed()) return;
  const decisions = getPermissionDecisionsForWebContents(webContents, rawUrl);
  const script = `(() => {
    const state = window[Symbol.for("__ys_permissions_compat__")];
    if (state && typeof state === "object" && state.decisions) {
      Object.assign(state.decisions, ${JSON.stringify(decisions)});
    }
  })();`;
  void webContents.executeJavaScript(script).catch(() => {});
}

function getEphemeralPermissionsForOrigin(
  origin: string
): Partial<Record<SitePermissionType, SitePermissionDecision>> {
  return ephemeralPermissions.get(origin) ?? {};
}

function setEphemeralPermission(
  origin: string,
  type: SitePermissionType,
  decision: SitePermissionDecision
): void {
  const prev = ephemeralPermissions.get(origin) ?? {};
  ephemeralPermissions.set(origin, { ...prev, [type]: decision });
}

export function clearEphemeralPermissions(): void {
  ephemeralPermissions.clear();
  for (let i = promptQueue.length - 1; i >= 0; i--) {
    if (promptQueue[i].ephemeral) {
      const removed = promptQueue.splice(i, 1)[0];
      resolvePendingItem(removed, false);
    }
  }
  if (activePrompt?.ephemeral) {
    const req = activePrompt;
    activePrompt = null;
    resolvePendingItem(req, false);
    showNextPrompt();
  }
}

const promptQueue: PendingPermissionRequest[] = [];
let activePrompt: PendingPermissionRequest | null = null;
let promptOverlay: OverlayView | null = null;

function getPromptOverlay(): OverlayView {
  if (!promptOverlay) {
    promptOverlay = new OverlayView({
      html: PROMPT_HTML,
      preload: path.join(__dirname, "permissionPreload.js"),
      backgroundColor: "#00000000",
    });
  }
  return promptOverlay;
}

function resolvePendingItem(item: PendingPermissionRequest, granted: boolean): void {
  for (const fn of item.cleanupFns) {
    try {
      fn();
    } catch {}
  }
  item.cleanupFns = [];
  const cbs = item.callbacks.splice(0, item.callbacks.length);
  for (const cb of cbs) {
    try {
      cb(granted);
    } catch {}
  }
}

function showNextPrompt(): void {
  if (activePrompt) return;
  while (promptQueue.length > 0) {
    const next = promptQueue.shift()!;
    if (next.webContents.isDestroyed()) {
      resolvePendingItem(next, false);
      continue;
    }
    const currentOrigin = normalizePermissionOrigin(next.webContents.getURL());
    if (currentOrigin && currentOrigin !== next.origin) {
      resolvePendingItem(next, false);
      continue;
    }

    // Re-check stored state in case an earlier prompt in the queue already allowed/blocked it
    const stored = getSitePermissionsForOrigin(next.origin);
    if (next.types.some((t) => stored[t] === "block")) {
      resolvePendingItem(next, false);
      continue;
    }
    if (next.types.every((t) => stored[t] === "allow")) {
      resolvePendingItem(next, true);
      continue;
    }

    activePrompt = next;
    const items = next.types.map((t) => ({
      key: t,
      requestText: PERMISSION_META[t].requestText,
      iconSvg: PERMISSION_META[t].iconSvg,
    }));

    const bounds = getCurrentWebviewBounds();
    const width = 340;
    const height = 144 + items.length * 42;
    const x = Math.max(12, Math.round((bounds.x || 0) + 14));
    const y = Math.max(44, Math.round((bounds.y || 92) + 10));

    const payload = JSON.stringify({
      origin: next.origin,
      displayOrigin: next.displayOrigin,
      items,
    });

    getPromptOverlay().show(
      { x, y, width, height },
      `window.__setPromptData && window.__setPromptData(${payload});`
    );
    return;
  }

  promptOverlay?.hide();
}

function cancelRequestById(req: PendingPermissionRequest): void {
  if (activePrompt === req) {
    activePrompt = null;
    resolvePendingItem(req, false);
    showNextPrompt();
    return;
  }
  const idx = promptQueue.indexOf(req);
  if (idx !== -1) {
    promptQueue.splice(idx, 1);
    resolvePendingItem(req, false);
  }
}

function enqueuePermissionPrompt(
  webContents: WebContents,
  origin: string,
  types: SitePermissionType[],
  callback: (granted: boolean) => void,
  ephemeral = false
): void {
  const sorted = [...new Set(types)].sort();
  const typesKey = sorted.join(",");

  if (
    activePrompt &&
    activePrompt.webContents.id === webContents.id &&
    activePrompt.origin === origin &&
    activePrompt.typesKey === typesKey
  ) {
    activePrompt.callbacks.push(callback);
    return;
  }

  const existing = promptQueue.find(
    (q) =>
      q.webContents.id === webContents.id &&
      q.origin === origin &&
      q.typesKey === typesKey
  );
  if (existing) {
    existing.callbacks.push(callback);
    return;
  }

  const item: PendingPermissionRequest = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    webContents,
    origin,
    displayOrigin: formatOriginDisplay(origin),
    types: sorted,
    typesKey,
    callbacks: [callback],
    cleanupFns: [],
    ephemeral,
  };

  const onDestroyed = () => cancelRequestById(item);
  const onNavigate = (_ev: unknown, url: string, _isInPlace: boolean, isMainFrame: boolean) => {
    if (!isMainFrame) return;
    const nextOrigin = normalizePermissionOrigin(url);
    if (nextOrigin !== origin) {
      cancelRequestById(item);
    }
  };

  webContents.once("destroyed", onDestroyed);
  webContents.on("did-start-navigation", onNavigate);
  item.cleanupFns.push(() => {
    if (!webContents.isDestroyed()) {
      webContents.removeListener("destroyed", onDestroyed);
      webContents.removeListener("did-start-navigation", onNavigate);
    }
  });

  promptQueue.push(item);
  if (!activePrompt) {
    showNextPrompt();
  }
}

// ---------- Site Info / Permissions Popover Overlay ----------

const SITE_INFO_HTML = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%;
    height: 100%;
    background: transparent;
    color: #e5e2e1;
    font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    overflow: hidden;
    user-select: none;
  }
  .panel {
    margin: 0;
    width: 100%;
    height: 100%;
    border-radius: 12px;
    background: #1b1b1f;
    border: 1px solid #3a3a44;
    padding: 12px 14px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding-bottom: 8px;
    border-bottom: 1px solid #2b2b33;
  }
  .title-wrap {
    min-width: 0;
    flex: 1;
  }
  .origin {
    font-size: 13px;
    font-weight: 600;
    color: #ffffff;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .sub {
    font-size: 11px;
    color: #8e8a88;
    margin-top: 1px;
  }
  .close-btn {
    width: 22px;
    height: 22px;
    border-radius: 6px;
    border: none;
    background: transparent;
    color: #9c9a98;
    font-size: 16px;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .close-btn:hover {
    background: #2b2b33;
    color: #ffffff;
  }
  .list {
    display: flex;
    flex-direction: column;
    gap: 6px;
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 5px 6px;
    border-radius: 8px;
  }
  .row:hover {
    background: #202026;
  }
  .row-left {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    font-size: 12px;
    color: #e5e2e1;
  }
  .row-icon {
    width: 15px;
    height: 15px;
    color: #9c9a98;
    flex-shrink: 0;
  }
  .seg {
    display: inline-flex;
    background: #141418;
    border: 1px solid #2c2c34;
    border-radius: 7px;
    padding: 2px;
    gap: 2px;
    flex-shrink: 0;
  }
  .seg button {
    border: none;
    background: transparent;
    color: #8e8a88;
    font-size: 11px;
    font-weight: 500;
    padding: 3px 8px;
    border-radius: 5px;
    cursor: pointer;
  }
  .seg button:hover {
    color: #e5e2e1;
  }
  .seg button.active-ask {
    background: #2a2a32;
    color: #e5e2e1;
  }
  .seg button.active-allow {
    background: rgba(248, 94, 42, 0.22);
    color: #ff9a76;
  }
  .seg button.active-block {
    background: rgba(239, 68, 68, 0.22);
    color: #fca5a5;
  }
  .empty {
    font-size: 12px;
    color: #8e8a88;
    padding: 6px 2px;
  }
  .footer {
    padding-top: 6px;
    border-top: 1px solid #2b2b33;
    display: flex;
    justify-content: flex-end;
  }
  .footer.hidden {
    display: none;
  }
  .reload-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 7px 9px;
    border-radius: 8px;
    background: #23232a;
    border: 1px solid #35353e;
    font-size: 11px;
    color: #d6d3d1;
  }
  .reload-bar.hidden {
    display: none;
  }
  .reload-btn {
    border: none;
    background: #f85e2a;
    color: #0b0d12;
    font-size: 11px;
    font-weight: 600;
    padding: 4px 10px;
    border-radius: 6px;
    cursor: pointer;
    flex-shrink: 0;
  }
  .reload-btn:hover {
    background: #ff7343;
  }
  .reset-btn {
    border: 1px solid #35353e;
    background: #23232a;
    color: #c9c6c4;
    font-size: 11px;
    font-weight: 500;
    padding: 5px 10px;
    border-radius: 7px;
    cursor: pointer;
  }
  .reset-btn:hover {
    background: #2d2d36;
    color: #ffffff;
  }
</style>
</head>
<body>
  <div class="panel">
    <div class="header">
      <div class="title-wrap">
        <div id="site-origin" class="origin"></div>
        <div class="sub">Site Permissions</div>
      </div>
      <button id="btn-close" class="close-btn" title="Close">&times;</button>
    </div>
    <div id="perm-list" class="list"></div>
    <div id="reload-bar" class="reload-bar hidden">
      <span>Reload page to apply changes</span>
      <button id="btn-reload" class="reload-btn">Reload</button>
    </div>
    <div class="footer">
      <button id="btn-reset" class="reset-btn">Reset to Default (Ask)</button>
    </div>
  </div>
<script>
  let currentOrigin = "";
  window.__setSiteInfoData = function(data) {
    currentOrigin = data.origin || "";
    document.getElementById("site-origin").textContent = data.displayOrigin || currentOrigin;
    const list = document.getElementById("perm-list");
    const footer = document.querySelector(".footer");
    const reloadBar = document.getElementById("reload-bar");
    if (reloadBar) {
      reloadBar.classList.toggle("hidden", !data.needsReload);
    }
    list.innerHTML = "";
    const items = data.items || [];
    if (items.length === 0) {
      if (footer) footer.classList.add("hidden");
      const empty = document.createElement("div");
      empty.className = "empty";
      empty.textContent = "No permissions allowed or blocked for this site.";
      list.appendChild(empty);
      return;
    }
    if (footer) footer.classList.remove("hidden");
    for (const item of items) {
      const row = document.createElement("div");
      row.className = "row";

      const left = document.createElement("div");
      left.className = "row-left";
      left.innerHTML = '<svg class="row-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + item.iconSvg + '</svg><span></span>';
      left.querySelector("span").textContent = item.label;

      const seg = document.createElement("div");
      seg.className = "seg";
      for (const state of ["ask", "allow", "block"]) {
        const btn = document.createElement("button");
        btn.textContent = state === "ask" ? "Ask" : state === "allow" ? "Allow" : "Block";
        if (item.decision === state) {
          btn.className = "active-" + state;
        }
        btn.addEventListener("click", () => {
          window.permissionBridge?.setSitePermission(currentOrigin, item.key, state);
        });
        seg.appendChild(btn);
      }

      row.appendChild(left);
      row.appendChild(seg);
      list.appendChild(row);
    }
  };
  document.getElementById("btn-close").addEventListener("click", () => window.permissionBridge?.closeSiteInfo());
  document.getElementById("btn-reset").addEventListener("click", () => {
    if (currentOrigin) window.permissionBridge?.resetSitePermissions(currentOrigin);
  });
  document.getElementById("btn-reload").addEventListener("click", () => {
    window.permissionBridge?.reloadActiveTab();
  });
</script>
</body>
</html>`;

let siteInfoOverlay: OverlayView | null = null;
let siteInfoOpenOrigin: string | null = null;
let siteInfoOpenRect: { x: number; y: number; width: number } | undefined;
let siteInfoNeedsReload = false;
let siteInfoSessionKeys: SitePermissionType[] = [];

function getSiteInfoOverlay(): OverlayView {
  if (!siteInfoOverlay) {
    siteInfoOverlay = new OverlayView({
      html: SITE_INFO_HTML,
      preload: path.join(__dirname, "permissionPreload.js"),
      backgroundColor: "#00000000",
    });
  }
  return siteInfoOverlay;
}

function getPopoverPermissionKeys(origin: string): SitePermissionType[] {
  const perms = getSitePermissionsForOrigin(origin);
  return (Object.keys(PERMISSION_META) as SitePermissionType[]).filter(
    (k) => perms[k] === "allow" || perms[k] === "block"
  );
}

function computeSiteInfoBounds(
  itemCount: number,
  needsReload: boolean,
  rect?: { x: number; y: number; width: number }
): { x: number; y: number; width: number; height: number } {
  const win = getMainWindow();
  const winBounds =
    win && !win.isDestroyed() ? win.getContentBounds() : { width: 1280, height: 840 };
  const width = 340;
  const rawX = rect ? rect.x : 260;
  const x = Math.max(12, Math.min(Math.round(rawX), Math.max(12, winBounds.width - width - 12)));
  const y = rect ? Math.round(rect.y) : 44;
  const reloadExtra = needsReload ? 46 : 0;
  const targetHeight = (itemCount === 0 ? 104 : 132 + itemCount * 40) + reloadExtra;
  const height = Math.min(targetHeight, Math.max(120, winBounds.height - y - 12));
  return { x, y, width, height };
}

function buildSiteInfoPayload(origin: string): { payload: string; count: number } {
  const perms = getSitePermissionsForOrigin(origin);
  const currentKeys = getPopoverPermissionKeys(origin);
  for (const k of currentKeys) {
    if (!siteInfoSessionKeys.includes(k)) {
      siteInfoSessionKeys.push(k);
    }
  }
  const items = siteInfoSessionKeys.map((key) => ({
    key,
    label: SITE_PERMISSION_LABELS[key] || PERMISSION_META[key].label,
    iconSvg: PERMISSION_META[key].iconSvg,
    decision: perms[key] ?? "ask",
  }));
  return {
    count: items.length,
    payload: JSON.stringify({
      origin,
      displayOrigin: formatOriginDisplay(origin),
      items,
      needsReload: siteInfoNeedsReload,
    }),
  };
}

export function openSitePermissionsPopover(
  origin: string,
  rect?: { x: number; y: number; width: number }
): boolean {
  const normalized = normalizePermissionOrigin(origin) || origin;
  if (!normalized) return false;

  if (siteInfoOpenOrigin === normalized) {
    closeSitePermissionsPopover();
    return false;
  }

  siteInfoOpenOrigin = normalized;
  siteInfoOpenRect = rect;
  siteInfoNeedsReload = false;
  siteInfoSessionKeys = getPopoverPermissionKeys(normalized);
  hideOmnibarPopup();
  const { payload, count } = buildSiteInfoPayload(normalized);
  const bounds = computeSiteInfoBounds(count, siteInfoNeedsReload, rect);

  getSiteInfoOverlay().show(
    bounds,
    `window.__setSiteInfoData && window.__setSiteInfoData(${payload});`
  );
  return true;
}

export function closeSitePermissionsPopover(): void {
  siteInfoOpenOrigin = null;
  siteInfoOpenRect = undefined;
  siteInfoNeedsReload = false;
  siteInfoSessionKeys = [];
  siteInfoOverlay?.hide();
}

function refreshOpenSiteInfoPopover(): void {
  if (!siteInfoOpenOrigin || !siteInfoOverlay) return;
  const { payload, count } = buildSiteInfoPayload(siteInfoOpenOrigin);
  const bounds = computeSiteInfoBounds(count, siteInfoNeedsReload, siteInfoOpenRect);
  siteInfoOverlay.show(
    bounds,
    `window.__setSiteInfoData && window.__setSiteInfoData(${payload});`
  );
}

function notifyPermissionsChanged(map: SitePermissionsMap): void {
  emitToUI("site-permissions-changed", map);
  refreshOpenSiteInfoPopover();
  const active = getActiveWebContents();
  if (active && !active.isDestroyed()) {
    syncPermissionDecisionsToWebContents(active, active.getURL());
  }
}

// ---------- Public API & Session Initialization ----------

let initialized = false;

export function attachPermissionHandlersToSession(
  ses: Electron.Session,
  ephemeral = false
): void {
  if (attachedPermissionSessions.has(ses)) return;
  attachedPermissionSessions.set(ses, ephemeral);

  ses.setPermissionCheckHandler((webContents, permission, requestingOrigin, details) => {
    if (isInternalWebContents(webContents)) {
      return true;
    }

    const mapped = mapElectronPermission(permission, details);
    if (mapped === "allow") return true;
    if (mapped === "deny") return false;

    const origin =
      normalizePermissionOrigin(details?.securityOrigin || "") ||
      normalizePermissionOrigin(requestingOrigin) ||
      normalizePermissionOrigin(details?.requestingUrl || "") ||
      (webContents && !webContents.isDestroyed()
        ? normalizePermissionOrigin(webContents.getURL())
        : null);
    if (!origin) return false;

    const stored = ephemeral
      ? getEphemeralPermissionsForOrigin(origin)
      : getSitePermissionsForOrigin(origin);
    // Default is "ask" -> check handler returns false unless explicitly "allow"
    return mapped.every((t) => stored[t] === "allow");
  });

  ses.setPermissionRequestHandler((webContents, permission, callback, details) => {
    if (isInternalWebContents(webContents)) {
      callback(true);
      return;
    }

    const mapped = mapElectronPermission(permission, details);
    if (mapped === "allow") {
      callback(true);
      return;
    }
    if (mapped === "deny") {
      callback(false);
      return;
    }

    const rawUrl =
      (details as { requestingUrl?: string } | undefined)?.requestingUrl ||
      webContents.getURL();
    const origin = normalizePermissionOrigin(rawUrl);
    if (!origin) {
      callback(false);
      return;
    }

    const stored = ephemeral
      ? getEphemeralPermissionsForOrigin(origin)
      : getSitePermissionsForOrigin(origin);
    if (mapped.some((t) => stored[t] === "block")) {
      callback(false);
      return;
    }
    if (mapped.every((t) => stored[t] === "allow")) {
      callback(true);
      return;
    }

    enqueuePermissionPrompt(webContents, origin, mapped, callback, ephemeral);
  });

  ses.setDevicePermissionHandler(() => false);
}

export function initPermissionHandlers(): void {
  if (initialized) return;
  initialized = true;

  attachPermissionHandlersToSession(session.defaultSession, false);

  ipcMain.on(
    "yoonspace:permission-prompt-action",
    (_event, payload: { action?: "allow" | "block" | "dismiss" }) => {
      const req = activePrompt;
      if (!req) return;
      activePrompt = null;

      const action = payload?.action || "dismiss";
      if (action === "allow" || action === "block") {
        if (req.ephemeral) {
          for (const t of req.types) {
            setEphemeralPermission(req.origin, t, action);
          }
          resolvePendingItem(req, action === "allow");
        } else {
          let updated = loadSitePermissions();
          for (const t of req.types) {
            updated = setSitePermission(req.origin, t, action);
          }
          notifyPermissionsChanged(updated);
          resolvePendingItem(req, action === "allow");
        }
      } else {
        // Dismiss without saving "block" so it can ask again next time
        resolvePendingItem(req, false);
      }

      if (action === "allow" || action === "block") {
        syncPermissionDecisionsToWebContents(req.webContents, req.origin);
      }
      showNextPrompt();
    }
  );

  ipcMain.on(
    "yoonspace:site-info-action",
    (
      _event,
      payload: {
        type: "set" | "reset" | "close" | "reload";
        origin?: string;
        permission?: SitePermissionType;
        decision?: SitePermissionDecision;
      }
    ) => {
      if (!payload) return;
      if (payload.type === "close") {
        closeSitePermissionsPopover();
        return;
      }
      if (payload.type === "reload") {
        closeSitePermissionsPopover();
        const wc = getActiveWebContents();
        if (wc && !wc.isDestroyed()) {
          wc.reload();
        }
        return;
      }
      if (payload.type === "reset" && payload.origin) {
        siteInfoNeedsReload = true;
        const updated = clearSitePermissions(payload.origin);
        notifyPermissionsChanged(updated);
        return;
      }
      if (
        payload.type === "set" &&
        payload.origin &&
        payload.permission &&
        payload.decision
      ) {
        siteInfoNeedsReload = true;
        const updated = setSitePermission(
          payload.origin,
          payload.permission,
          payload.decision
        );
        notifyPermissionsChanged(updated);
      }
    }
  );
}

export function getAllSitePermissions(): SitePermissionsMap {
  return loadSitePermissions();
}

export function updateSitePermission(
  origin: string,
  permission: SitePermissionType,
  decision: SitePermissionDecision
): SitePermissionsMap {
  const normalized = normalizePermissionOrigin(origin) || origin;
  const updated = setSitePermission(normalized, permission, decision);
  notifyPermissionsChanged(updated);
  return updated;
}

export function resetSitePermissions(origin?: string): SitePermissionsMap {
  const normalized = origin ? normalizePermissionOrigin(origin) || origin : undefined;
  const updated = clearSitePermissions(normalized);
  notifyPermissionsChanged(updated);
  return updated;
}
