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

VERSION="1.0-Alpha"

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

echo "==> Syncing version ($VERSION) to package.json..."
node -e '
  const fs = require("fs");
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
  if (pkg.version !== process.argv[1]) {
    pkg.version = process.argv[1];
    fs.writeFileSync("package.json", JSON.stringify(pkg, null, 2) + "\n");
  }
' "$VERSION"

REBUILD_SHIELD=0
if [[ "${1:-}" == "--rebuild-shield" ]]; then
  REBUILD_SHIELD=1
fi

echo "==> Checking Node dependencies..."
if [[ ! -d "node_modules" ]]; then
  npm install
fi

if [[ "$REBUILD_SHIELD" -eq 1 || ! -f "native/yoonshield.node" ]]; then
  echo "==> Building native YoonShield (adblock-rust) addon..."
  npm run build:shield
else
  echo "==> Native YoonShield addon already present (pass --rebuild-shield to force rebuild)."
fi

echo "==> Building frontend (Vite + TypeScript)..."
npm run build

echo "==> Building Electron main & preload..."
npm run build:electron

echo "==> Build complete! Run 'npm start' or './install.sh' to install."
