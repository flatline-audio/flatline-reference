#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
lsof -ti:8765 | xargs kill -9 2>/dev/null || true
echo "Starting FlatLine Reference Studio on http://127.0.0.1:8765 ..."
(sleep 1.2 && open "http://127.0.0.1:8765") &
exec ./.venv/bin/python -m uvicorn server:app --host 127.0.0.1 --port 8765
