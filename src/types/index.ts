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

export interface MemoryStats {
  resident_mb: number;   // Private Anonymous Memory (RssAnon)
  total_rss_mb: number;  // Total VmRSS (including shared system libs)
  shared_mb: number;     // Shared library pages
  virtual_mb: number;    // Virtual address space
}

export type PerformancePreset = "battery" | "balanced" | "performance";

export interface PerformanceInfo {
  current_preset: PerformancePreset;
  system_profile: string;
  available_profiles: string[];
  cpu_governor: string;
  cpu_epp?: string;
  cpu_model: string;
  cpu_cores: number;
  cpu_usage_pct: number;
  cpu_freq_mhz: number;
  ram_used_mb: number;
  ram_total_mb: number;
  yoonspace_ram_mb: number;
  battery_supported: boolean;
  battery_percent?: number;
  battery_status?: string;
  is_ac_connected: boolean;
  driver_info?: string;
}

export interface SearchEngine {
  id: string;
  name: string;
  query_url: string;
  icon: string;
}

export interface SplitPreset {
  id: string;
  title: string;
  icon: string;
  left_url: string;
  right_url: string;
}

export type DownloadNotificationTimeout = 0 | 3 | 5;

export interface DownloadSettings {
  download_dir: string;
  ask_where_to_save: boolean;
  open_folder_on_complete: boolean;
  notification_timeout_secs?: DownloadNotificationTimeout;
}

export type WallpaperOrder = "a_z" | "z_a" | "randomized";

export interface WallpaperSettings {
  folder_path: string;
  transparency: number;
  order?: WallpaperOrder;
  change_interval_secs?: number;
}

export interface DownloadItem {
  id: string;
  filename: string;
  url: string;
  destination: string;
  total_bytes: number;
  received_bytes: number;
  progress: number;
  state: "downloading" | "completed" | "failed" | "cancelled";
  created_at: number;
  error?: string;
}

export type ForbiddenAnimationStyle =
  | "random"
  | "default"
  | "nekopara"
  | "blue_archive"
  | "arknights"
  | "arknights_endfield"
  | "zzz"
  | "genshin_impact"
  | "honkai_star_rail"
  | "umamusume";

export type YoonSpaceTheme = Exclude<ForbiddenAnimationStyle, "random">;

export type SecureDnsMode = "automatic" | "secure";

export type SecureDnsProviderId =
  | "cloudflare"
  | "google"
  | "nextdns"
  | "opendns"
  | "cleanbrowsing"
  | "wikimedia"
  | "adguard"
  | "custom";

export interface DnsSettings {
  mode: SecureDnsMode;
  provider: SecureDnsProviderId;
  custom_templates: string;
}

export interface DnsTestResult {
  ok: boolean;
  latency_ms?: number;
  error?: string;
}

export interface AppConfig {
  active_search_engine: string;
  search_engines: SearchEngine[];
  split_presets: SplitPreset[];
  shield_settings?: ShieldSettings;
  download_settings?: DownloadSettings;
  wallpaper_settings?: WallpaperSettings;
  history_settings?: HistorySettings;
  dns_settings?: DnsSettings;
  media_volume?: number;
  default_zoom?: number;
  ui_scale?: number;
  theme?: YoonSpaceTheme;
  disable_forbidden_animation?: boolean;
  forbidden_animation?: ForbiddenAnimationStyle;
  nekopara_forbidden_animation?: boolean;
  empty_domain?: boolean;
}

export interface HistorySettings {
  enabled: boolean;
  retention_days: number;
  max_entries: number;
}

export interface SplitBounds {
  x: number;
  y: number;
  width: number;
  height: number;
  split_ratio?: number;
}

export interface SplitRatioChangedEvent {
  tab_id: string;
  ratio: number;
  left_width: number;
  right_width: number;
}

export interface ShieldSettings {
  enabled: boolean;
  block_trackers: boolean;
  upgrade_https: boolean;
  aggressive_sandbox: boolean;
}

export interface TabBreakdown {
  total: number;
  trackers: number;
  ads: number;
  miners: number;
}

export interface BlockedItem {
  url: string;
  domain: string;
  category: string;
  filter: string;
  timestamp: number;
}

export interface ShieldSourceInfo {
  id: string;
  name: string;
  fileName: string;
  url: string;
  cached: boolean;
  bundled: boolean;
  size_bytes: number;
}

export interface ShieldStats {
  enabled: boolean;
  block_trackers: boolean;
  upgrade_https: boolean;
  aggressive_sandbox: boolean;
  total_blocked: number;
  total_breakdown: TabBreakdown;
  tab_blocked: Record<string, number>;
  tab_breakdown: Record<string, TabBreakdown>;
  recent_blocked: BlockedItem[];
  last_updated: number | null;
  sources: ShieldSourceInfo[];
}

export interface ShieldSyncResult {
  ok: boolean;
  updated: boolean;
  last_updated: number | null;
  fetched_count: number;
  total_count: number;
  sources?: ShieldSourceInfo[];
  error?: string;
}

export interface ShieldBlockEvent {
  tab_id: string;
  url: string;
  category: string;
  tab_count: number;
  total_count: number;
  tab_breakdown: TabBreakdown;
}

// ---------- DeepSeek integration ----------

export interface DeepSeekTabInfo {
  id: string;
  title: string;
  url: string;
  is_split: boolean;
  active: boolean;
}

export interface DeepSeekViewRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DeepSeekAskRequest {
  prompt: string;
  tabIds: string[];
}

export interface DeepSeekAskResult {
  ok: boolean;
  error?: string;
  attached_tabs?: number;
}

export interface MinimizedTab {
  id: string;
  title: string;
  url: string;
  query?: string;
  isSplit?: boolean;
  leftUrl?: string;
  rightUrl?: string;
  leftTitle?: string;
  rightTitle?: string;
  icon?: string;
  leftIcon?: string;
  rightIcon?: string;
  splitRatio?: number;
  zoomLevel?: number;
  leftZoomLevel?: number;
  rightZoomLevel?: number;
}

export interface StorageCategoryInfo {
  id: string;
  label: string;
  description: string;
  size_bytes: number;
  formatted_size: string;
  file_count: number;
  path: string;
  clearable: boolean;
}

export interface CacheInfo {
  size_bytes: number;
  formatted_size: string;
  http_cache_bytes: number;
  http_cache_formatted: string;
  site_data_bytes: number;
  site_data_formatted: string;
  favicon_cache_bytes: number;
  favicon_cache_formatted: string;
  shield_cache_bytes: number;
  shield_cache_formatted: string;
  cache_dir: string;
  cache_limit_mb: number;
  categories: StorageCategoryInfo[];
}

export type CacheClearScope =
  | "http_cache"
  | "site_data"
  | "cookies"
  | "favicons"
  | "yoonspace_data"
  | "all";

export interface VaultStats {
  is_encrypted: boolean;
  encryption_algorithm: string;
  credentials_count: number;
  tokens_count: number;
  storage_dir: string;
  vault_file_bytes: number;
  cookies_size_bytes: number;
  cookies_formatted_size: string;
}

export interface BookmarkItem {
  id: string;
  type?: "bookmark" | "folder";
  parent_id?: string | null;
  title: string;
  url: string;
  icon_url?: string;
  icon_data_url?: string;
  created_at: number;
  updated_at: number;
}

export interface ResolvedSiteLogo {
  origin: string;
  data_url: string;
  icon_url?: string;
  title?: string;
  from_cache: boolean;
}

export interface HistoryItem {
  id: string;
  url: string;
  title: string;
  visited_at: number;
  visit_count: number;
  icon_url?: string;
  icon_data_url?: string;
}

export interface HistoryQueryResult {
  items: HistoryItem[];
  total: number;
  has_more: boolean;
}

export type HistoryTimeRange = "hour" | "day" | "week" | "month" | "all";

export interface ExtensionItem {
  id: string;
  name: string;
  version: string;
  description?: string;
  path: string;
  enabled: boolean;
  pinned: boolean;
  has_popup: boolean;
  has_options: boolean;
  icon_data_url?: string;
  source: "webstore" | "unpacked";
}

export type SitePermissionType =
  | "notifications"
  | "camera"
  | "microphone"
  | "geolocation"
  | "clipboard"
  | "display_capture"
  | "midi"
  | "pointer_lock"
  | "idle_detection"
  | "local_fonts"
  | "window_management"
  | "sensors"
  | "speaker_selection"
  | "usb"
  | "hid"
  | "serial"
  | "file_system"
  | "local_network"
  | "ar_vr"
  | "keyboard_lock"
  | "payment_handler"
  | "persistent_storage"
  | "open_external";

export type SitePermissionDecision = "allow" | "block" | "ask";

export type SitePermissionsMap = Record<
  string,
  Partial<Record<SitePermissionType, "allow" | "block">>
>;

export const SITE_PERMISSION_LABELS: Record<SitePermissionType, string> = {
  notifications: "Notifications",
  camera: "Camera",
  microphone: "Microphone",
  geolocation: "Location",
  clipboard: "Clipboard",
  display_capture: "Screen Share",
  midi: "MIDI Devices",
  pointer_lock: "Pointer Lock",
  idle_detection: "Idle Detection",
  local_fonts: "Local Fonts",
  window_management: "Window Management",
  sensors: "Motion Sensors",
  speaker_selection: "Audio Output",
  usb: "USB Devices",
  hid: "HID Devices",
  serial: "Serial Ports",
  file_system: "File System",
  local_network: "Local Network",
  ar_vr: "VR / AR",
  keyboard_lock: "Keyboard Lock",
  payment_handler: "Payment Handlers",
  persistent_storage: "Persistent Storage",
  open_external: "External Apps",
};
