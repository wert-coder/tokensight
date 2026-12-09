<div align="center">

# ◆ Tokensight

**Every token, in sight.**

Permanent token, cost, and list-price tracking for OpenCode.

`/tokens` in the TUI · `tokensight` in your shell · zero model calls

[![checks](https://github.com/wert-coder/tokensight/actions/workflows/ci.yml/badge.svg)](https://github.com/wert-coder/tokensight/actions/workflows/ci.yml)
[![release](https://img.shields.io/github/v/release/wert-coder/tokensight?color=56b6c2&label=release)](https://github.com/wert-coder/tokensight/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-56b6c2.svg)](LICENSE)
[![Node.js 22+](https://img.shields.io/badge/node-22%2B-7fd88f.svg)](https://nodejs.org/)
[![OpenCode plugin](https://img.shields.io/badge/opencode-plugin-56b6c2.svg)](https://opencode.ai/)

</div>

---

OpenCode shows usage for the session in front of you. Tokensight keeps the
whole picture: every session, every project, every model, across compaction,
restarts, and new sessions.

It is local-first, has no runtime dependencies, and never calls a model to
build a report.

## Why Tokensight

- **Your history outlives the session.** Compacted context, closed sessions,
  and switched projects are all still part of your real usage.
- **Two numbers, clearly separated.** Actual spend is what OpenCode reports.
  The `≈` value is what the same token mix would cost at published list prices.
  Free models legitimately show `$0.00`; the second number still tells you what
  the work would have cost.
- **One report, every folder.** Per-project ledgers are merged into a single
  view with per-session, per-day, and per-model detail.
- **Zero model calls.** Reports are built from local JSON ledgers, so opening
  `/tokens` never spends the tokens it is measuring.

## Preview

```text
  ◆ TOKENSIGHT  local · no model calls                                        ledger Dec 9, 05:22 PM
  6 sessions · 35.4k assistant steps                                     history survives compaction
  ──────────────────────────────────────────────────────────────────────────────────────────────────
  ╭─ TODAY ─────────────────────╮  ╭─ LAST 7 DAYS ───────────────╮  ╭─ ALL TIME ──────────────────╮
  │ 118M                        │  │ 1.41B                       │  │ 3.9B                        │
  │ ≈ $1.73 · 1.07k steps       │  │ ≈ $20.65 · 7 active days    │  │ ≈ $57.16 · 6 sessions       │
  ╰─────────────────────────────╯  ╰─────────────────────────────╯  ╰─────────────────────────────╯
  TOKENS  input 128M · output 8.7M · reasoning 11M · cache read 3.75B 96% · cache write 0
  VALUE   ≈ $57.16 at published list prices · $0.00 spent · ≈ $14.68/B effective
  ──────────────────────────────────────────────────────────────────────────────────────────────────
  ◆ ACTIVITY  all recorded days
  Today       ██████████░░░░░░░░░░░░░░      118M  7.5%    ≈ $1.73
  Yesterday   █████████████████████░░░      249M   16%    ≈ $3.65
  Dec 7       ███████████████████░░░░░      226M   14%    ≈ $3.32
  Dec 6       ████████████████████████      279M   18%    ≈ $4.09
  Dec 5       ██████████████████░░░░░░      212M   13%    ≈ $3.11
  Dec 4       ███████████████░░░░░░░░░      179M   11%    ≈ $2.63
  Dec 3       ████████████░░░░░░░░░░░░      144M  9.1%    ≈ $2.11
  Dec 1       ██████████░░░░░░░░░░░░░░      111M  7.0%    ≈ $1.63
  Nov 24      █████░░░░░░░░░░░░░░░░░░░     62.3M  3.9%    ≈ $0.91
  ──────────────────────────────────────────────────────────────────────────────────────────────────
  ◆ MODELS  3 models · ≈ list value
  deepseek-v4.1-flash-free#max       ██████████████████      2.5B   64%   ≈ $23.03
  minimax-m3.1-flash-free#max        ████████░░░░░░░░░░     1.08B   28%   ≈ $23.25
  glm-5.3-flash-free#max             ██░░░░░░░░░░░░░░░░      312M  8.0%   ≈ $10.88
  ──────────────────────────────────────────────────────────────────────────────────────────────────
  SESSIONS  6 sessions · sorted by tokens                                                  all shown
  #    SESSION                                            FOLDER          TOKENS  UPDATED     ≈VALUE
     1 Refactor auth middleware                           api              1.12B       5m   ≈ $10.26
     2 Audit cache behavior                               api              1.12B    Dec 1   ≈ $10.26
     3 Ship dashboard charts                              web               678M       1h   ≈ $14.92
     4 Prototype search ranking                           web               407M   Nov 24    ≈ $8.33
     5 Write release notes                                docs              312M       2d   ≈ $10.88
     6 Investigate flaky build                            infra             258M       1d    ≈ $2.51
  ──────────────────────────────────────────────────────────────────────────────────────────────────
  More    tokensight sync  ·  --json  ·  --csv  ·  --limit N  ·  --days N  ·  --location S
```

*Illustrative sample: six sessions across four projects. Actual cost is `$0.00`
because these are free models; the `≈` column is what the same tokens would
cost at published list prices. Most of those tokens are cache reads, so the
blended price per billion is much lower than the uncached input rate.*

The TUI uses the same data and adds:

- summary cards for today, the last 7 days, and all time
- a current-session card with its exact model mix and approximate value
- `ACTIVITY` and `MODELS` breakdowns with proportional bars
- a scrollable table of every session, sorted by tokens
- a live footer total for the session you are in

## Install

### Recommended: clone into the plugin folder

```sh
PLUGIN="${XDG_CONFIG_HOME:-$HOME/.config}/opencode/plugins/tokensight"
BIN="${XDG_BIN_HOME:-$HOME/.local/bin}"

mkdir -p "$(dirname "$PLUGIN")" "$BIN"
git clone https://github.com/wert-coder/tokensight.git "$PLUGIN"
ln -sfn "$PLUGIN/bin/tokensight" "$BIN/tokensight"
ln -sfn "$PLUGIN/bin/opencode-tokens" "$BIN/opencode-tokens"
```

Restart OpenCode once so the server and TUI plugins are loaded. Then:

- run `/tokens` (or `/tokenusage`) in the TUI
- run `tokensight` in any terminal

Upgrade later with:

```sh
git -C "${XDG_CONFIG_HOME:-$HOME/.config}/opencode/plugins/tokensight" pull
```

### From a clone somewhere else

```sh
git clone https://github.com/wert-coder/tokensight.git
cd tokensight
./scripts/install.sh
```

The installer copies the plugin files into your OpenCode config, links the
`tokensight` CLI, keeps `opencode-tokens` as a compatibility alias, and warns
if an older plugin folder is still present.

### Upgrading from `opencode-token-ledger`

Tokensight uses the same ledger data and keeps the old `opencode-tokens`
command working. After installing the new plugin, remove the old folder so
OpenCode does not load both versions:

```sh
rm -rf "${XDG_CONFIG_HOME:-$HOME/.config}/opencode/plugins/opencode-token-ledger"
```

Existing history in `~/.local/share/opencode/token-ledger/` is untouched.

### Requirements

- OpenCode with plugin support
- Node.js 22+ for `tokensight sync` (`node:sqlite`)
- `bun` only if you want to run the development checks

The plugin itself runs inside OpenCode's Bun runtime and uses no external
packages.

## Use

### TUI

| Action | Command |
| --- | --- |
| Open the report | `/tokens` or `/tokenusage` |
| Open from the palette | **Tokensight: Show usage report** |
| Close | `Esc` |
| Scroll sessions | `↑` / `↓` |

The footer shows the current session's token total and, when available, its
approximate list-price value. Opening the report never calls a model.

### CLI

| Command | What it does |
| --- | --- |
| `tokensight` | Full terminal report |
| `tokensight --limit 20` | Top 20 sessions |
| `tokensight --days 30` | 30 days of activity |
| `tokensight --since 2026-12-01` | Filter by date |
| `tokensight --location api` | Only sessions under a matching folder |
| `tokensight --json` | Machine-readable report |
| `tokensight --csv` | One row per session |
| `tokensight --no-color` | Plain text |
| `tokensight sync` | Reconstruct history from `opencode.db` |
| `tokensight prices` | Refresh the approximate list-price catalog |

`--json` includes totals, days, models, sessions, actual cost, and the
approximate list-price `value` for each level. `--csv` adds a `value` column to
the per-session export.

## Value, explained

Actual cost is whatever OpenCode reports. Free models legitimately show
`$0.00`.

The `≈` figures answer a different question: **what would this token mix have
cost at published list prices?**

### Why a billion tokens can cost less than you think

Most tokens in a long agent session are **cache reads**. Providers keep a
processed copy of the conversation prefix and reuse it on later turns, billing
those repeated tokens at a much lower rate than fresh input.

In the sample above, 96% of all tokens are cache reads. That is why 3.9B tokens
show a list value of ≈ $57 rather than thousands of dollars. The report prints
the effective `$/B` next to the total at wide widths, so the blended rate is
never hidden.

### Where the prices come from

- Prices come from [models.dev](https://models.dev), in USD per million tokens,
  with separate cache-read, cache-write, and reasoning rates where published.
- Free models map to their paid sibling by stripping `-free`; when there is no
  direct twin, the closest paid model is used.
- When several providers publish the same model, Tokensight prefers OpenCode,
  then OpenCode Go, then the model vendor and other listed providers.
- Unattributed historical tokens and models without a published price use a
  blended rate from the priced models. The report shows the priced coverage
  percentage.
- The estimate is never added to actual cost and is never used for quota or
  billing decisions.
- Reports work offline using the bundled catalog. `tokensight prices` refreshes
  it; `sync` also refreshes it when the network is available.

## How it works

Tokensight is two cooperating plugins plus a CLI:

| Piece | Job |
| --- | --- |
| `index.ts` | Server plugin: records session usage, models, days, and durable history |
| `tui.tsx` | TUI plugin: `/tokens` dialog, palette command, footer total |
| `bin/tokensight` | Standalone report, JSON/CSV export, database import |

### Recording

- `Session.Info.tokens` and `session.usage.updated` are the authoritative
  cumulative totals. They include compaction, title generation, and other
  auxiliary usage.
- `session.step.ended` supplies per-model attribution; `session.step.started`
  associates each assistant message with its model.
- `session.usage.recorded` adds compaction, title, and generate usage.
- One writer is elected per project folder per process, so multiple loaded
  project instances cannot double-count the same event.
- Totals are persisted in two places: OpenCode plugin storage and readable JSON
  files under `~/.local/share/opencode/token-ledger/`.

### Durability

- Ledgers survive compaction, TUI restarts, and new sessions.
- Deleted sessions are kept as tombstones so their history is not lost.
- Forked sessions keep a baseline, so inherited tokens are not counted twice in
  all-time totals. Historical forks created before the plugin existed count
  their full cumulative total.
- `tokensight sync` is safe to rerun. It reconstructs real daily and per-model
  history from OpenCode's own `session_message` table.

### Backfill

At startup the plugin imports the cumulative totals of existing sessions. Those
historical totals have no trustworthy day, so they are kept in session and
model totals but not invented into daily buckets. Run `tokensight sync` when
you want true historical day detail.

## Data and privacy

Everything stays on your machine:

| Path | Purpose |
| --- | --- |
| `~/.config/opencode/plugins/tokensight/` | Plugin code and bundled list prices |
| `~/.local/share/opencode/token-ledger/ledger-<hash>.json` | Readable ledger per project folder |
| `~/.local/share/opencode/token-ledger/pricing.json` | Optional refreshed price catalog |
| `~/.local/bin/tokensight` | CLI entry point |

`$XDG_DATA_HOME`, `$XDG_CONFIG_HOME`, and `$XDG_BIN_HOME` are respected.

Tokensight does not send your prompts, code, ledger, or session titles
anywhere. The only network request is the optional `prices` refresh, which
downloads the public models.dev catalog.

## FAQ

**Does `/tokens` use model tokens?** No. It reads local JSON files and renders
the report directly in the TUI.

**Why is actual spend `$0.00`?** You are using free models. The `≈` value shows
what the same tokens would cost at list prices.

**Why is the total token count so high?** Cache reads are counted as tokens.
They are real usage, but they are much cheaper than fresh input.

**What happens when I delete a session?** Its totals stay in the ledger as a
tombstone, so all-time history does not shrink.

**Can I move the ledger?** Set `XDG_DATA_HOME` before starting OpenCode and the
CLI. The ledger lives under `<XDG_DATA_HOME>/opencode/token-ledger/`.

## Limitations

- Cost is whatever OpenCode reports. The `≈` value is an estimate from public
  list prices, not an invoice.
- Live recording happens for project locations OpenCode actually opens. A
  folder used only through a raw API call, without a client, is picked up by
  `tokensight sync` instead.
- Per-day values use the session-wide blended rate, since `session_message`
  stores the token mix but the ledger stores only per-day totals. All-time
  values and per-session values use each session's exact model mix.
- `sync` reads OpenCode's internal SQLite schema. If a future OpenCode version
  changes it, live recording still works; only `sync` would need an update.

## Development

```sh
git clone https://github.com/wert-coder/tokensight.git
cd tokensight

./scripts/check.sh   # syntax + TUI bundle check (needs bun)
./test/smoke.sh      # fixture-based CLI value test (needs node)
```

The plugin files are plain TypeScript. OpenCode loads them directly; there is
no build step for normal use.

## License

MIT © [wert-coder](https://github.com/wert-coder)
