#!/usr/bin/env sh
set -eu

CONFIG="${XDG_CONFIG_HOME:-$HOME/.config}/opencode"
PLUGIN="$CONFIG/plugins/tokensight"
LEGACY="$CONFIG/plugins/opencode-token-ledger"
BIN="${XDG_BIN_HOME:-$HOME/.local/bin}"

rm -f "$BIN/tokensight" "$BIN/opencode-tokens"
if [ -d "$PLUGIN/.git" ]; then
  echo "Plugin folder is a git clone; remove it manually if desired: $PLUGIN"
else
  rm -rf "$PLUGIN"
fi

echo "Removed the CLI (and copied plugin files, when present)."
if [ -d "$LEGACY" ]; then
  echo "Old plugin folder still present: $LEGACY"
  echo "Remove it manually if you no longer need it."
fi
echo "Ledger history was left untouched in ${XDG_DATA_HOME:-$HOME/.local/share}/opencode/token-ledger."
