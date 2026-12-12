#!/usr/bin/env sh
set -eu

ROOT="$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if ! command -v bun >/dev/null 2>&1; then
  echo "check: bun is required to validate the TUI plugin" >&2
  exit 1
fi

node --check bin/tokensight
sh -n bin/opencode-tokens
bun build index.ts \
  --target=node \
  --external '@opencode/plugin' \
  --outfile="${TMPDIR:-/tmp}/tokensight-index-check.js"
bun build tui.tsx \
  --target=node \
  --jsx-runtime=classic \
  --jsx-factory=h \
  --jsx-fragment=Fragment \
  --external '@opencode/plugin/tui' \
  --external '@opentui/solid' \
  --external 'solid-js' \
  --outfile="${TMPDIR:-/tmp}/tokensight-tui-check.js"

echo "checks passed"
