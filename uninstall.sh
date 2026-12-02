#!/usr/bin/env bash
# YoonSpace - A lightweight browser for Engineers
# Copyright (C) 2026 Kana Wesley Yamada
#
# This program is free software: you can redistribute it and/or modify
# it under the terms of the GNU General Public License as published by
# the Free Software Foundation, either version 3 of the License, or
# (at your option) any later version.
#
# This program is distributed in the hope that it will be useful,
# but WITHOUT ANY WARRANTY; without even the implied warranty of
# MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
# GNU General Public License for more details.
#
# You should have received a copy of the GNU General Public License
# along with this program.  If not, see <https://www.gnu.org/licenses/>.

set -euo pipefail

APP_DIR="$HOME/.local/share/yoonspace-app"
BIN_PATH="$HOME/.local/bin/yoonspace"
DESKTOP_FILE="$HOME/.local/share/applications/yoonspace.desktop"
ICON_PATH="$HOME/.local/share/icons/hicolor/256x256/apps/yoonspace.png"

echo "==> Uninstalling YoonSpace..."
rm -rf "$APP_DIR"
rm -f "$BIN_PATH" "$DESKTOP_FILE" "$ICON_PATH"

if [[ "${1:-}" == "--purge" ]]; then
  echo "==> Purging user config, data, and cache..."
  rm -rf "$HOME/.config/yoonspace" "$HOME/.local/share/yoonspace" "$HOME/.cache/yoonspace"
else
  echo "==> User data preserved (~/.config/yoonspace, ~/.local/share/yoonspace). Pass --purge to remove."
fi

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "$HOME/.local/share/applications" >/dev/null 2>&1 || true
fi

echo "==> YoonSpace uninstalled."
