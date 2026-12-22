#!/usr/bin/env bash
set -euo pipefail
VERSION="${1:-1.0.0}"
REPO_NAME="${2:-flatline-reference}"
ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
PKG_PATH="$ROOT_DIR/releases/FlatLine-Reference-v${VERSION}.pkg"
ZIP_PATH="$ROOT_DIR/releases/FlatLine-Reference-v${VERSION}.zip"

command -v gh >/dev/null 2>&1 || brew install gh
gh auth status >/dev/null 2>&1 || gh auth login --web
cd "$ROOT_DIR"
if ! git remote get-url origin >/dev/null 2>&1; then
  gh repo create "$REPO_NAME" --public --source=. --remote=origin --push
else
  git push -u origin main --tags
fi
gh release create "v${VERSION}" "$PKG_PATH" "$ZIP_PATH" \
  --title "FlatLine Reference v${VERSION}" --notes-file "$ROOT_DIR/CHANGELOG.md"
REPO_URL="$(gh repo view --json url -q .url)"
echo "LIVE ON GITHUB: ${REPO_URL}/releases/download/v${VERSION}/FlatLine-Reference-v${VERSION}.pkg"
