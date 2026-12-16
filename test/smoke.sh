#!/usr/bin/env sh
set -eu

ROOT="$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d "${TMPDIR:-/tmp}/tokensight-test.XXXXXX")"
trap 'rm -rf "$TMP"' EXIT

mkdir -p "$TMP/data/opencode/token-ledger"
cp "$ROOT/test/fixtures/ledger.json" "$TMP/data/opencode/token-ledger/ledger-fixture.json"

# The fixture has a fixed date. Move its days and timestamps onto today in this
# temporary copy so the dashboard's relative period panels always include it.
node - "$TMP/data/opencode/token-ledger/ledger-fixture.json" <<'NODE'
const fs = require("node:fs")
const file = process.argv[2]
const ledger = JSON.parse(fs.readFileSync(file, "utf8"))
const dayKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
const shiftDate = (date, days) => {
  const shifted = new Date(date)
  shifted.setDate(shifted.getDate() + days)
  return shifted
}
const today = new Date()
today.setHours(0, 0, 0, 0)
const latestKey = Object.keys(ledger.days).sort().at(-1)
const latest = new Date(`${latestKey}T00:00:00`)
const days = Math.round((today - latest) / 86400000)
if (days !== 0) {
  const shiftedDays = {}
  for (const [key, value] of Object.entries(ledger.days)) {
    shiftedDays[dayKey(shiftDate(new Date(`${key}T00:00:00`), days))] = value
  }
  ledger.days = shiftedDays
  const shiftStamp = (ms) => shiftDate(new Date(ms), days).getTime()
  for (const session of Object.values(ledger.sessions)) {
    for (const field of ["created", "updated", "firstSeen", "lastSeen"]) {
      session[field] = shiftStamp(session[field])
    }
  }
  for (const field of ["createdAt", "updatedAt", "backfilledAt"]) {
    if (ledger[field] != null) ledger[field] = shiftStamp(ledger[field])
  }
  fs.writeFileSync(file, JSON.stringify(ledger))
}
NODE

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

XDG_CACHE_HOME="$TMP/cache" node "$ROOT/bin/tokensight" dashboard >"$TMP/dashboard.log"
DASH="$TMP/cache/tokensight/dashboard.html"
test -f "$DASH"
COLUMNS="$(grep -o 'class="heat-col"' "$DASH" | wc -l | tr -d ' ')"
if [ "$COLUMNS" != "30" ]; then
  echo "dashboard heatmap has $COLUMNS weeks instead of 30" >&2
  exit 1
fi
MODE="$(node -e 'console.log((require("node:fs").statSync(process.argv.at(-1)).mode & 0o777).toString(8))' "$DASH")"
if [ "$MODE" != "600" ]; then
  echo "dashboard file is not private: $MODE" >&2
  exit 1
fi
DIRMODE="$(node -e 'console.log((require("node:fs").statSync(process.argv.at(-1)).mode & 0o777).toString(8))' "$TMP/cache/tokensight")"
if [ "$DIRMODE" != "700" ]; then
  echo "dashboard folder is not private: $DIRMODE" >&2
  exit 1
fi
grep -q 'Overview' "$DASH"
grep -q '10 AM' "$DASH"
grep -q 'deepseek-v4.1-flash-free' "$DASH"
grep -q 'role="tooltip"' "$DASH"
grep -q 'data-model="deepseek-v4.1-flash-free"' "$DASH"
if grep -qE 'https?://' "$DASH"; then
  echo "dashboard references the network" >&2
  exit 1
fi
if grep -q 'Demo session\|/tmp/tokensight-demo\|ses_tokenledgerdemo0001' "$DASH"; then
  echo "dashboard leaked session detail" >&2
  exit 1
fi

node - "$DASH" "$TMP/dashboard.js" <<'NODE'
const fs = require("node:fs")
const html = fs.readFileSync(process.argv[2], "utf8")
const cells = [...html.matchAll(/<span class="heat-cell level-[0-4]" role="gridcell"([^>]*)><\/span>/g)].map((match) => match[1])
if (cells.length < 200) throw new Error(`heatmap has only ${cells.length} interactive days`)
for (const attrs of cells) {
  for (const field of ["tabindex=", "aria-label=", "data-when=", "data-tokens=", "data-messages="]) {
    if (!attrs.includes(field)) throw new Error(`heat cell is missing ${field}`)
  }
  if (attrs.includes(" title=")) throw new Error("heat cell still uses a native title tooltip")
}
if (cells.filter((attrs) => attrs.includes('tabindex="0"')).length !== 1) {
  throw new Error("heatmap must have exactly one tab stop")
}
const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1]
if (!script) throw new Error("dashboard is missing its inline script")
fs.writeFileSync(process.argv[3], script)
NODE
node --check "$TMP/dashboard.js"

node - "$DASH" <<'NODE'
const fs = require("node:fs")
const html = fs.readFileSync(process.argv[2], "utf8")
for (const period of ["all", "30d", "7d"]) {
  const start = html.indexOf(`data-period-panel="${period}"`)
  const next = html.indexOf("data-period-panel=", start + 1)
  const panel = html.slice(start, next < 0 ? undefined : next)
  if (!panel.includes("10 AM")) throw new Error(`${period} is missing the fixture peak hour`)
}
NODE

mkdir -p "$TMP/period/data/opencode/token-ledger"
node - "$TMP/period/data/opencode/token-ledger/ledger-period.json" <<'NODE'
const fs = require("node:fs")
const today = new Date()
today.setHours(12, 0, 0, 0)
const older = new Date(today)
older.setDate(today.getDate() - 60)
const key = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
const zero = () => ({ input: 0, output: 0, reasoning: 0, cacheRead: 0, cacheWrite: 0 })
const make = (input, output, count, hour) => {
  const tokens = { ...zero(), input, output }
  const usage = { tokens, cost: 0, count }
  const hours = Array(24).fill(0)
  hours[hour] = count
  return { tokens, usage, hours }
}
const todayUsage = make(3_000_000, 150_000, 4, 10)
const olderUsage = make(1_000_000, 100_000, 1, 12)
const model = { tokens: todayUsage.tokens, cost: 0, count: 4 }
const oldModel = { tokens: olderUsage.tokens, cost: 0, count: 1 }
const session = (id, at, data, lastSeen = at) => ({
  id, title: "Period test", directory: "/tmp/tokensight-period", created: at, updated: at,
  firstSeen: at, lastSeen, tokens: data.tokens, cost: 0, steps: data.usage.count,
  deleted: false, models: { "opencode/test-period#high": data.usage },
})
const allTokens = { ...zero(), input: 4_000_000, output: 250_000 }
const allModel = { tokens: allTokens, cost: 0, count: 5 }
fs.writeFileSync(process.argv[2], JSON.stringify({
  version: 1, location: { directory: "/tmp/tokensight-period", key: "period" },
  createdAt: older.getTime(), updatedAt: today.getTime(), daysVersion: 4,
  sessions: {
    ses_period_today: session("ses_period_today", today.getTime(), todayUsage),
    // Imported history keeps a recent lastSeen even though its real activity
    // is old, so period counts must follow the OpenCode update time.
    ses_period_older: session("ses_period_older", older.getTime(), olderUsage, Date.now()),
  },
  days: {
    [key(today)]: { tokens: todayUsage.tokens, cost: 0, count: 4, models: { "opencode/test-period#high": model }, hours: todayUsage.hours },
    [key(older)]: { tokens: olderUsage.tokens, cost: 0, count: 1, models: { "opencode/test-period#high": oldModel }, hours: olderUsage.hours },
  },
  models: { "opencode/test-period#high": allModel },
}))
NODE
XDG_DATA_HOME="$TMP/period/data" node "$ROOT/bin/tokensight" dashboard --out "$TMP/period.html" >/dev/null
node - "$TMP/period.html" <<'NODE'
const fs = require("node:fs")
const html = fs.readFileSync(process.argv[2], "utf8")
const expected = {
  all: ["2", "5", "4.25M", "2", "10 AM", "test-period"],
  "30d": ["1", "4", "3.15M", "1", "10 AM", "test-period"],
  "7d": ["1", "4", "3.15M", "1", "10 AM", "test-period"],
}
for (const period of ["all", "30d", "7d"]) {
  const start = html.indexOf(`data-period-panel="${period}"`)
  const next = html.indexOf("data-period-panel=", start + 1)
  const panel = html.slice(start, next < 0 ? undefined : next)
  const values = [...panel.matchAll(/class="card-value">([^<]*)</g)].map((match) => match[1])
  if (values.join("|") !== expected[period].join("|")) {
    throw new Error(`${period} cards: ${values.join("|")}`)
  }
}
NODE

node "$ROOT/bin/tokensight" dashboard --out "$TMP/explicit.html" >/dev/null
test -f "$TMP/explicit.html"
if node "$ROOT/bin/tokensight" dashboard --json >/dev/null 2>&1; then
  echo "dashboard accepted an incompatible flag" >&2
  exit 1
fi

mkdir -p "$TMP/untrusted/data/opencode/token-ledger"
node - "$TMP/untrusted/data/opencode/token-ledger/ledger-escape.json" <<'NODE'
const fs = require("node:fs")
const now = Date.now()
const tokens = { input: 1000, output: 100, reasoning: 0, cacheRead: 0, cacheWrite: 0 }
const usage = { tokens, cost: 0, count: 1 }
fs.writeFileSync(process.argv[2], JSON.stringify({
  version: 1,
  location: { directory: "/tmp/<script>alert(2)</script>", key: "escape" },
  createdAt: now,
  updatedAt: now,
  daysVersion: 4,
  sessions: {
    "ses_escape": {
      id: "ses_escape",
      title: "<script>alert(1)</script>",
      directory: "/tmp/<script>alert(2)</script>",
      created: now,
      updated: now,
      lastSeen: now,
      tokens,
      cost: 0,
      steps: 1,
      deleted: false,
      models: { "opencode/<img src=x onerror=alert(3)>": usage },
    },
  },
  days: {
    "2026-12-09": { tokens, cost: 0, count: 1, models: { "opencode/<img src=x onerror=alert(3)>": usage }, hours: [0,0,0,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0,0,0,0,0,0,0] },
  },
  models: { "opencode/<img src=x onerror=alert(3)>": usage },
}))
NODE
XDG_DATA_HOME="$TMP/untrusted/data" node "$ROOT/bin/tokensight" dashboard --out "$TMP/untrusted.html" >/dev/null
if grep -q '<script>alert(1)\|<img src=x\|<script>alert(2)' "$TMP/untrusted.html"; then
  echo "dashboard did not escape untrusted text" >&2
  exit 1
fi
grep -q '&lt;img src=x' "$TMP/untrusted.html"

node "$ROOT/test/sync.test.js"

echo "smoke tests passed"
