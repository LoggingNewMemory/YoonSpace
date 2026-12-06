#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

echo "==> Stopping running YoonSpace instances (if any)..."
pkill -f -i "yoonspace" 2>/dev/null || true
pkill -f "electron \." 2>/dev/null || true

echo "==> Running build.sh..."
./build.sh

echo "==> Running install.sh..."
./install.sh
