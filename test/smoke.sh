#!/usr/bin/env sh
set -eu

ROOT="$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d "${TMPDIR:-/tmp}/tokensight-test.XXXXXX")"
trap 'rm -rf "$TMP"' EXIT

mkdir -p "$TMP/data/opencode/token-ledger"
cp "$ROOT/test/fixtures/ledger.json" "$TMP/data/opencode/token-ledger/ledger-fixture.json"

export XDG_DATA_HOME="$TMP/data"

node "$ROOT/bin/tokensight" --json >"$TMP/report.json"
node - "$TMP/report.json" <<'NODE'
const fs = require("node:fs")
const report = JSON.parse(fs.readFileSync(process.argv[2], "utf8"))
const close = (actual, expected) => Math.abs(actual - expected) < 1e-9
if (report.totals.tokens.input !== 1_000_000) throw new Error("input total")
if (report.totals.tokens.cacheRead !== 2_000_000) throw new Error("cache total")
if (report.sessions.length !== 1) throw new Error("session count")
if (!close(report.totals.value, 0.1968)) throw new Error(`value total: ${report.totals.value}`)
if (!close(report.sessions[0].value, 0.1968)) throw new Error("session value")
if (!close(report.models["opencode/deepseek-v4.1-flash-free#max"].value, 0.1968)) {
  throw new Error("model value")
}
if (report.pricing.source !== "models.dev") throw new Error("pricing source")
NODE

node "$ROOT/bin/tokensight" --csv >"$TMP/report.csv"
grep -q '^id,title,directory' "$TMP/report.csv"
grep -q ',value,steps,deleted$' "$TMP/report.csv"
grep -q 'Demo session' "$TMP/report.csv"

node "$ROOT/bin/tokensight" --no-color >"$TMP/report.txt"
grep -q 'TOKENSIGHT' "$TMP/report.txt"
grep -q 'VALUE' "$TMP/report.txt"
grep -q 'published list prices' "$TMP/report.txt"
grep -q 'Demo session' "$TMP/report.txt"

node "$ROOT/test/sync.test.js"

echo "smoke tests passed"
