#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

cd "$ROOT_DIR"

if ! command -v pnpm >/dev/null 2>&1; then
  echo "pnpm is required. Install pnpm and try again." >&2
  exit 1
fi

echo "Installing dependencies..."
pnpm install

echo "Starting all services in dev mode..."
pnpm dev
