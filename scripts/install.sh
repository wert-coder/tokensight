#!/usr/bin/env sh
set -eu

ROOT="$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)"
CONFIG="${XDG_CONFIG_HOME:-$HOME/.config}/opencode"
PLUGIN="$CONFIG/plugins/opencode-token-ledger"
BIN="${XDG_BIN_HOME:-$HOME/.local/bin}"

mkdir -p "$CONFIG/plugins" "$BIN"

if [ "$ROOT" != "$PLUGIN" ]; then
  mkdir -p "$PLUGIN"
  cp "$ROOT/index.ts" "$ROOT/tui.tsx" "$ROOT/pricing.json" "$PLUGIN/"
fi

chmod +x "$ROOT/bin/opencode-tokens"
ln -sfn "$ROOT/bin/opencode-tokens" "$BIN/opencode-tokens"

echo "Installed the OpenCode token ledger."
echo "  plugin: $PLUGIN"
echo "  CLI:    $BIN/opencode-tokens"
echo
echo "Restart OpenCode, then run /tokens in the TUI or opencode-tokens in a terminal."
