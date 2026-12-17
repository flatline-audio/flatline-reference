#!/usr/bin/env bash
set -euo pipefail

VERSION="${1:-1.0.0}"
REPO_NAME="${2:-flatline-reference}"
ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
PKG_PATH="$ROOT_DIR/releases/FlatLine-Reference-v${VERSION}.pkg"
ZIP_PATH="$ROOT_DIR/releases/FlatLine-Reference-v${VERSION}.zip"

if ! command -v gh >/dev/null 2>&1; then
  echo "Installing GitHub CLI (gh) via Homebrew..."
  brew install gh
fi

if ! gh auth status >/dev/null 2>&1; then
  echo "Please sign in to GitHub (one-time browser login)..."
  gh auth login --web
fi

cd "$ROOT_DIR"

if ! git remote get-url origin >/dev/null 2>&1; then
  echo "Creating public GitHub repository: $REPO_NAME..."
  gh repo create "$REPO_NAME" --public --source=. --remote=origin --push
else
  git push -u origin main --tags
fi

echo "Publishing GitHub Release v${VERSION} with .pkg installer & .zip archive..."
gh release create "v${VERSION}" \
  "$PKG_PATH" \
  "$ZIP_PATH" \
  --title "FlatLine Reference v${VERSION}" \
  --notes-file "$ROOT_DIR/CHANGELOG.md"

REPO_URL="$(gh repo view --json url -q .url)"
echo ""
echo "============================================"
echo "LIVE ON GITHUB!"
echo "  Repository : ${REPO_URL}"
echo "  Download   : ${REPO_URL}/releases/download/v${VERSION}/FlatLine-Reference-v${VERSION}.pkg"
echo "============================================"
