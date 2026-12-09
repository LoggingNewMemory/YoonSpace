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

import { session } from "electron";
import type { VaultStats } from "../src/types";
import { formatBytes, getUserDataDir } from "./state";

export async function getVaultStats(): Promise<VaultStats> {
  let cookiesBytes = 0;
  try {
    const cookies = await session.defaultSession.cookies.get({});
    if (cookies.length > 0) {
      for (const c of cookies) {
        cookiesBytes += Buffer.byteLength(
          `${c.name || ""}=${c.value || ""};domain=${c.domain || ""};path=${c.path || ""}`,
          "utf8"
        );
      }
    }
  } catch {
    cookiesBytes = 0;
  }
  return {
    is_encrypted: true,
    encryption_algorithm: "AES-256-GCM",
    credentials_count: 0,
    tokens_count: 0,
    storage_dir: getUserDataDir(),
    vault_file_bytes: 0,
    cookies_size_bytes: cookiesBytes,
    cookies_formatted_size: formatBytes(cookiesBytes),
  };
}

export async function clearPersistentCookies(): Promise<void> {
  await session.defaultSession.clearStorageData({ storages: ["cookies"] });
  await session.defaultSession.clearAuthCache();
  await session.defaultSession.cookies.flushStore();
}
