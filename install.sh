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

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

APP_DIR="$HOME/.local/share/yoonspace-app"
BIN_DIR="$HOME/.local/bin"
APPS_DIR="$HOME/.local/share/applications"
ICON_DIR="$HOME/.local/share/icons/hicolor/256x256/apps"

APPIMAGE="$(find "$ROOT_DIR" -maxdepth 1 -type f -name '*.AppImage' | head -n 1 || true)"

echo "==> Installing YoonSpace to $APP_DIR..."
rm -rf "$APP_DIR"
mkdir -p "$APP_DIR" "$BIN_DIR" "$APPS_DIR" "$ICON_DIR"

if [[ -n "$APPIMAGE" ]]; then
  cp -a "$APPIMAGE" "$APP_DIR/YoonSpace.AppImage"
  chmod +x "$APP_DIR/YoonSpace.AppImage"

  cat > "$BIN_DIR/yoonspace" <<EOF
#!/usr/bin/env bash
set -euo pipefail
exec "$APP_DIR/YoonSpace.AppImage" "\$@"
EOF
else
  if [[ ! -d "dist" || ! -d "dist-electron" || ! -f "native/yoonshield.node" ]]; then
    echo "==> Build artifacts missing, running ./build.sh..."
    ./build.sh
  fi

  cp -a package.json dist dist-electron resources "$APP_DIR/"
  mkdir -p "$APP_DIR/native"
  cp -a native/yoonshield.node "$APP_DIR/native/"
  cp -a node_modules "$APP_DIR/"

  cat > "$BIN_DIR/yoonspace" <<EOF
#!/usr/bin/env bash
set -euo pipefail
cd "$APP_DIR"
exec "$APP_DIR/node_modules/.bin/electron" "$APP_DIR" "\$@"
EOF
fi

chmod +x "$BIN_DIR/yoonspace"

if [[ -f "resources/icons/icon.png" ]]; then
  cp "resources/icons/icon.png" "$ICON_DIR/yoonspace.png"
elif [[ -f "icon.png" ]]; then
  cp "icon.png" "$ICON_DIR/yoonspace.png"
fi

cat > "$APPS_DIR/yoonspace.desktop" <<EOF
[Desktop Entry]
Name=YoonSpace
Comment=A lightweight Chromium browser for Engineers
Exec=$BIN_DIR/yoonspace %U
Icon=yoonspace
Terminal=false
Type=Application
Categories=Network;WebBrowser;Development;
StartupWMClass=yoonspace
MimeType=text/html;text/xml;application/xhtml+xml;x-scheme-handler/http;x-scheme-handler/https;
EOF

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "$APPS_DIR" >/dev/null 2>&1 || true
fi

echo "==> YoonSpace installed!"
echo "    Launcher: $BIN_DIR/yoonspace"
echo "    Desktop entry: $APPS_DIR/yoonspace.desktop"
