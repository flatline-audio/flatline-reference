#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

# Stop any existing FlatLine server on port 8765
lsof -ti:8765 | xargs kill -9 2>/dev/null || true

echo "Starting FlatLine Reference Studio on http://127.0.0.1:8765 ..."
echo "Note: If macOS asks for Microphone access, click Allow so BlackHole 2ch can receive system audio."
(sleep 1.2 && open "http://127.0.0.1:8765") &
exec ./.venv/bin/python -m uvicorn server:app --host 127.0.0.1 --port 8765
