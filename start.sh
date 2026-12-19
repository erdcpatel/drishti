#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if command -v python3.13 >/dev/null 2>&1; then
  exec python3.13 start.py
else
  exec python3 start.py
fi
