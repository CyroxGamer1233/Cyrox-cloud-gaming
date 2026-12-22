#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"
mkdir -p .runtime

if curl --silent --fail http://127.0.0.1:3000/api/health >/dev/null 2>&1; then
  exit 0
fi

if [[ -f .runtime/dev-server.pid ]] && kill -0 "$(cat .runtime/dev-server.pid)" 2>/dev/null; then
  exit 0
fi

nohup npm run dev > .runtime/dev-server.log 2>&1 < /dev/null &
echo $! > .runtime/dev-server.pid
