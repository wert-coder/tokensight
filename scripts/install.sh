#!/usr/bin/env sh
set -eu

ROOT="$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)"
CONFIG="${XDG_CONFIG_HOME:-$HOME/.config}/opencode"
PLUGIN="$CONFIG/plugins/tokensight"
LEGACY="$CONFIG/plugins/opencode-token-ledger"
BIN="${XDG_BIN_HOME:-$HOME/.local/bin}"

mkdir -p "$CONFIG/plugins" "$BIN"

if [ "$ROOT" != "$PLUGIN" ]; then
  mkdir -p "$PLUGIN"
  cp "$ROOT/index.ts" "$ROOT/tui.tsx" "$ROOT/pricing.json" "$PLUGIN/"
fi

chmod +x "$ROOT/bin/tokensight" "$ROOT/bin/opencode-tokens"
ln -sfn "$ROOT/bin/tokensight" "$BIN/tokensight"
ln -sfn "$ROOT/bin/opencode-tokens" "$BIN/opencode-tokens"

echo "Installed Tokensight."
echo "  plugin: $PLUGIN"
echo "  CLI:    $BIN/tokensight"
echo "  alias:  $BIN/opencode-tokens"
echo
if [ -d "$LEGACY" ] && [ "$LEGACY" != "$PLUGIN" ]; then
  echo
  echo "Note: the old plugin folder still exists at:"
  echo "  $LEGACY"
  echo "Remove it after restarting to avoid loading both versions."
fi
echo
echo "Restart OpenCode, then run /tokens in the TUI or tokensight in a terminal."
