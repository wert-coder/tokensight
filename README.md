<div align="center">

# ◆ Token Ledger

**A permanent token, cost, and list-price value tracker for OpenCode.**

`/tokens` in the TUI · `opencode-tokens` in your shell · zero model calls

[![checks](https://github.com/wert-coder/opencode-token-ledger/actions/workflows/ci.yml/badge.svg)](https://github.com/wert-coder/opencode-token-ledger/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-56b6c2.svg)](LICENSE)
[![Node.js 22+](https://img.shields.io/badge/node-22%2B-7fd88f.svg)](https://nodejs.org/)
[![OpenCode plugin](https://img.shields.io/badge/opencode-plugin-56b6c2.svg)](https://opencode.ai/)

</div>

---

OpenCode shows usage for the session in front of you. Token Ledger keeps the
whole picture: every session, every project, every model, across compaction,
restarts, and new sessions.

It is local-first, has no runtime dependencies, and never calls a model to
produce a report.

## Why

- **Your history should outlive the session.** Compacted context, closed
  sessions, and switched projects are all still part of your real usage.
- **Free models still have a price.** Actual spend can be `$0.00` while the same
  token mix would cost real money at published list prices. Token Ledger shows
  both numbers, clearly separated.
- **One report, every folder.** Per-project ledgers are merged into a single
  global view, with per-session, per-day, and per-model detail.

## Preview

```text
  ◆ TOKEN LEDGER  local · no model calls                                      ledger Dec 9, 04:33 PM
  6 sessions · 35.4k assistant steps                                     history survives compaction
  ──────────────────────────────────────────────────────────────────────────────────────────────────
  ╭─ TODAY ─────────────────────╮  ╭─ LAST 7 DAYS ───────────────╮  ╭─ ALL TIME ──────────────────╮
  │ 118M                        │  │ 1.41B                       │  │ 3.89B                       │
  │ ≈ $1.56 · 1.07k steps       │  │ ≈ $18.64 · 7 active days    │  │ ≈ $51.62 · 6 sessions       │
  ╰─────────────────────────────╯  ╰─────────────────────────────╯  ╰─────────────────────────────╯
  TOKENS  input 129M · output 4.67M · reasoning 5.7M · cache read 3.76B 96% · cache write 0
  VALUE   ≈ $51.62 at published list prices · $0.00 spent · ≈ $13.3/B effective
  ──────────────────────────────────────────────────────────────────────────────────────────────────
  ◆ ACTIVITY  all recorded days
  Today       ██████████░░░░░░░░░░░░░░      118M  7.5%    ≈ $1.56
  Yesterday   █████████████████████░░░      249M   16%    ≈ $3.30
  Dec 7       ███████████████████░░░░░      226M   14%    ≈ $2.99
  Dec 6       ████████████████████████      279M   18%    ≈ $3.69
  Dec 5       ██████████████████░░░░░░      212M   13%    ≈ $2.81
  Dec 4       ███████████████░░░░░░░░░      179M   11%    ≈ $2.38
  Dec 3       ████████████░░░░░░░░░░░░      144M  9.1%    ≈ $1.91
  Dec 1       ██████████░░░░░░░░░░░░░░      111M  7.0%    ≈ $1.47
  Nov 24      █████░░░░░░░░░░░░░░░░░░░     62.3M  3.9%    ≈ $0.83
  ──────────────────────────────────────────────────────────────────────────────────────────────────
  ◆ MODELS  3 models · ≈ list value
  deepseek-v4.1-flash-free#max       ██████████████████     2.66B   68%   ≈ $23.36
  minimax-m3.1-flash-free#max        █████░░░░░░░░░░░░░      806M   21%   ≈ $14.49
  glm-5.3-flash-free#max             ███░░░░░░░░░░░░░░░      424M   11%   ≈ $13.76
  ──────────────────────────────────────────────────────────────────────────────────────────────────
  SESSIONS  6 sessions · sorted by tokens                                                  all shown
  #    SESSION                                            FOLDER          TOKENS  UPDATED     ≈VALUE
     1 Refactor auth middleware                           api              1.12B      now    ≈ $9.82
     2 Audit cache behavior                               api              1.12B    Dec 1    ≈ $9.82
     3 Ship dashboard charts                              web               678M      now    ≈ $8.27
     4 Prototype search ranking                           web               407M   Nov 24    ≈ $7.32
     5 Write release notes                                docs              312M       2d    ≈ $8.00
     6 Investigate flaky build                            infra             258M       1d    ≈ $8.39
  ──────────────────────────────────────────────────────────────────────────────────────────────────
  More    opencode-tokens sync  ·  --json  ·  --csv  ·  --limit N  ·  --days N  ·  --location S
```

*Illustrative sample: six sessions across four projects. Actual cost is `$0.00`
because these are free models; the `≈` column is what the same tokens would
cost at published list prices. Most of those tokens are cache reads, so the
blended price per billion is much lower than the uncached input rate.*

The TUI version adds a current-session card, a scrollable all-session table, and
a live footer total.

## Install

### Recommended: clone into the plugin folder

```sh
PLUGIN="${XDG_CONFIG_HOME:-$HOME/.config}/opencode/plugins/opencode-token-ledger"
BIN="${XDG_BIN_HOME:-$HOME/.local/bin}"

mkdir -p "$(dirname "$PLUGIN")" "$BIN"
git clone https://github.com/wert-coder/opencode-token-ledger.git "$PLUGIN"
ln -sf "$PLUGIN/bin/opencode-tokens" "$BIN/opencode-tokens"
```

Restart OpenCode once so the server and TUI plugins are loaded. Then:

- run `/tokens` (or `/tokenusage`) in the TUI
- run `opencode-tokens` in any terminal

To upgrade later:

```sh
git -C "${XDG_CONFIG_HOME:-$HOME/.config}/opencode/plugins/opencode-token-ledger" pull
```

Then restart OpenCode. To remove the plugin and CLI (history is preserved):

```sh
PLUGIN="${XDG_CONFIG_HOME:-$HOME/.config}/opencode/plugins/opencode-token-ledger"
"$PLUGIN/scripts/uninstall.sh"
rm -rf "$PLUGIN"   # skip this line if the folder is a git clone you want to keep
```

Ledger history in `~/.local/share/opencode/token-ledger/` is never deleted
automatically.

### From a clone somewhere else

```sh
git clone https://github.com/wert-coder/opencode-token-ledger.git
cd opencode-token-ledger
./scripts/install.sh
```

The installer copies the plugin files into your OpenCode config and links the
CLI into `~/.local/bin` (or `$XDG_BIN_HOME`). Re-run it after pulling updates.

### Requirements

- OpenCode with plugin support
- Node.js 22+ for `opencode-tokens sync` (`node:sqlite`)
- `bun` only if you want to run the development checks

The plugin itself runs inside OpenCode's Bun runtime and uses no external
packages.

## Usage

### TUI

| Action | Command |
| --- | --- |
| Open the report | `/tokens` or `/tokenusage` |
| Open from the palette | **Token Ledger: Show usage report** |
| Close | `Esc` |
| Scroll sessions | `↑` / `↓` |

The footer shows the current session's token total and, when available, its
approximate list-price value.

### CLI

```sh
opencode-tokens                  # full terminal report
opencode-tokens --limit 20       # top 20 sessions
opencode-tokens --days 30        # 30 days of activity
opencode-tokens --since 2026-12-01
opencode-tokens --location api   # only sessions under a matching folder
opencode-tokens --json           # machine-readable report
opencode-tokens --csv            # one row per session
opencode-tokens --no-color       # plain text
opencode-tokens sync             # reconstruct history from opencode.db
opencode-tokens prices           # refresh the approximate list-price catalog
```

`--json` includes totals, days, models, sessions, actual cost, and the
approximate list-price `value` for each level. `--csv` adds a `value` column to
the per-session export.

## Approximate value

Actual cost is whatever OpenCode reports. Free models legitimately show
`$0.00`.

The `≈` figures answer a different question: **what would this token mix have
cost at published list prices?**

- Each model is matched to its paid sibling (`*-free` is stripped) or to the
  closest paid model when there is no direct paid twin.
- Prices come from [models.dev](https://models.dev), in USD per million tokens,
  with separate cache-read, cache-write, and reasoning rates where published.
  When several providers publish a model, the catalog prefers OpenCode, then
  OpenCode Go, then the model vendor and other listed providers.
- Cached input is repriced far below uncached input. A ledger can therefore
  pass billions of tokens and still show a modest list value. Wide reports print
  the effective `$/B` next to the total so the blended rate is explicit.
- Unattributed historical tokens and models without a published price use a
  blended rate from the priced models. The report shows the priced coverage
  percentage.
- The estimate is never added to actual cost and is never used for quota or
  billing decisions.
- Reports work offline using the bundled catalog. `opencode-tokens prices`
  refreshes it; `sync` also refreshes it when the network is available.

## How it works

Token Ledger is two cooperating plugins plus a CLI:

| Piece | Job |
| --- | --- |
| `index.ts` | Server plugin: records session usage, models, days, and durable history |
| `tui.tsx` | TUI plugin: `/tokens` dialog, palette command, footer total |
| `bin/opencode-tokens` | Standalone report, JSON/CSV export, database import |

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
- `sync` is safe to rerun. It reconstructs real daily and per-model history from
  OpenCode's own `session_message` table.

### Backfill

At startup the plugin imports the cumulative totals of existing sessions. Those
historical totals have no trustworthy day, so they are kept in session and
model totals but not invented into daily buckets. Run `opencode-tokens sync`
when you want true historical day detail.

## Data and privacy

Everything stays on your machine:

| Path | Purpose |
| --- | --- |
| `~/.config/opencode/plugins/opencode-token-ledger/` | Plugin code and bundled list prices |
| `~/.local/share/opencode/token-ledger/ledger-<hash>.json` | Readable ledger per project folder |
| `~/.local/share/opencode/token-ledger/pricing.json` | Optional refreshed price catalog |
| `~/.local/bin/opencode-tokens` | CLI entry point |

`$XDG_DATA_HOME`, `$XDG_CONFIG_HOME`, and `$XDG_BIN_HOME` are respected.

Token Ledger does not send your prompts, code, ledger, or session titles
anywhere. The only network request is the optional `prices` refresh, which
downloads the public models.dev catalog.

## Limitations

- Cost is whatever OpenCode reports. The `≈` value is an estimate from public
  list prices, not an invoice.
- Live recording happens for project locations OpenCode actually opens. A
  folder used only through a raw API call, without a client, is picked up by
  `opencode-tokens sync` instead.
- Per-day values use the session-wide blended rate, since `session_message`
  stores the token mix but the ledger stores only per-day totals. All-time
  values and per-session values use each session's exact model mix.
- `sync` reads OpenCode's internal SQLite schema. If a future OpenCode version
  changes it, live recording still works; only `sync` would need an update.

## Development

```sh
git clone https://github.com/wert-coder/opencode-token-ledger.git
cd opencode-token-ledger

./scripts/check.sh   # syntax + TUI bundle check (needs bun)
./test/smoke.sh      # fixture-based CLI value test (needs node)
```

The plugin files are plain TypeScript. OpenCode loads them directly; there is
no build step for normal use.

## License

MIT © [wert-coder](https://github.com/wert-coder)
