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
import * as crypto from "crypto";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import type { EngineerToken, SavedCredential, VaultStats } from "../src/types";
import { formatBytes, getUserDataDir } from "./state";

interface VaultPayload {
  version: number;
  credentials: SavedCredential[];
  tokens: EngineerToken[];
}

function getVaultPath(): string {
  return path.join(getUserDataDir(), "vault.electron.enc");
}

function getKeyPath(): string {
  return path.join(getUserDataDir(), ".vault_electron_key");
}

function getOrCreateMasterKey(): Buffer {
  const kp = getKeyPath();
  if (fs.existsSync(kp)) {
    const raw = fs.readFileSync(kp);
    if (raw.length === 32) return raw;
  }
  const seed = `${os.hostname()}:${os.userInfo().username}:yoonspace-electron-vault`;
  const key = crypto.scryptSync(crypto.randomBytes(32), seed, 32);
  fs.writeFileSync(kp, key, { mode: 0o600 });
  return key;
}

function loadVault(): VaultPayload {
  const vp = getVaultPath();
  if (!fs.existsSync(vp)) {
    return { version: 1, credentials: [], tokens: [] };
  }
  try {
    const raw = fs.readFileSync(vp);
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const enc = raw.subarray(28);
    const decipher = crypto.createDecipheriv("aes-256-gcm", getOrCreateMasterKey(), iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(enc), decipher.final()]).toString("utf-8");
    const parsed = JSON.parse(plain) as VaultPayload;
    return {
      version: parsed.version || 1,
      credentials: Array.isArray(parsed.credentials) ? parsed.credentials : [],
      tokens: Array.isArray(parsed.tokens) ? parsed.tokens : [],
    };
  } catch {
    return { version: 1, credentials: [], tokens: [] };
  }
}

function saveVault(payload: VaultPayload): void {
  const vp = getVaultPath();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getOrCreateMasterKey(), iv);
  const enc = Buffer.concat([
    cipher.update(JSON.stringify(payload), "utf-8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  const out = Buffer.concat([iv, tag, enc]);
  const tmp = `${vp}.tmp`;
  fs.writeFileSync(tmp, out, { mode: 0o600 });
  fs.renameSync(tmp, vp);
}

export function getVaultStats(): VaultStats {
  const vault = loadVault();
  const vp = getVaultPath();
  const vaultBytes = fs.existsSync(vp) ? fs.statSync(vp).size : 0;
  const cookiesPath = path.join(app.getPath("userData"), "Cookies");
  const cookiesBytes = fs.existsSync(cookiesPath) ? fs.statSync(cookiesPath).size : 0;
  return {
    is_encrypted: true,
    encryption_algorithm: "AES-256-GCM",
    credentials_count: vault.credentials.length,
    tokens_count: vault.tokens.length,
    storage_dir: getUserDataDir(),
    vault_file_bytes: vaultBytes,
    cookies_size_bytes: cookiesBytes,
    cookies_formatted_size: formatBytes(cookiesBytes),
  };
}

export function listSavedCredentials(): SavedCredential[] {
  return loadVault().credentials;
}

export function saveCredential(
  origin: string,
  username: string,
  password: string,
  title?: string
): SavedCredential {
  const vault = loadVault();
  const now = Date.now();
  const item: SavedCredential = {
    id: crypto.randomUUID(),
    origin,
    username,
    password,
    title,
    created_at: now,
    updated_at: now,
  };
  vault.credentials.push(item);
  saveVault(vault);
  return item;
}

export function deleteCredential(id: string): void {
  const vault = loadVault();
  vault.credentials = vault.credentials.filter((c) => c.id !== id);
  saveVault(vault);
}

export function listEngineerTokens(): EngineerToken[] {
  return loadVault().tokens;
}

export function saveEngineerToken(
  service: string,
  label: string,
  token: string,
  notes?: string
): EngineerToken {
  const vault = loadVault();
  const now = Date.now();
  const item: EngineerToken = {
    id: crypto.randomUUID(),
    service,
    label,
    token,
    notes,
    created_at: now,
    updated_at: now,
  };
  vault.tokens.push(item);
  saveVault(vault);
  return item;
}

export function deleteEngineerToken(id: string): void {
  const vault = loadVault();
  vault.tokens = vault.tokens.filter((t) => t.id !== id);
  saveVault(vault);
}

export function clearVaultData(): void {
  saveVault({ version: 1, credentials: [], tokens: [] });
}

export async function clearPersistentCookies(): Promise<void> {
  await session.defaultSession.clearStorageData({ storages: ["cookies"] });
}
