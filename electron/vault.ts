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

import { app, session } from "electron";
import * as fs from "fs";
import * as path from "path";
import type { VaultStats } from "../src/types";
import { formatBytes, getUserDataDir } from "./state";

export function getVaultStats(): VaultStats {
  const cookiesPath = path.join(app.getPath("userData"), "Cookies");
  const cookiesBytes = fs.existsSync(cookiesPath) ? fs.statSync(cookiesPath).size : 0;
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
}
