<div align="center">

# ◆ Tokensight

**Every token, in sight.**

Token, cost, and list-price tracking for OpenCode — across every session,
project, and model.

`/tokens` in the TUI · `tokensight` in your shell · no model calls

[![checks](https://github.com/wert-coder/tokensight/actions/workflows/ci.yml/badge.svg)](https://github.com/wert-coder/tokensight/actions/workflows/ci.yml)
[![release](https://img.shields.io/github/v/release/wert-coder/tokensight?color=56b6c2&label=release)](https://github.com/wert-coder/tokensight/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-56b6c2.svg)](LICENSE)
[![Node.js 22+](https://img.shields.io/badge/node-22%2B-7fd88f.svg)](https://nodejs.org/)
[![OpenCode plugin](https://img.shields.io/badge/opencode-plugin-56b6c2.svg)](https://opencode.ai/)

</div>

---

OpenCode shows usage for the session in front of you. Tokensight remembers the
rest: every session, every project, every model, even after compaction,
restarts, or switching folders.

- **One report for everything.** Per-project ledgers merge into a single view,
  with per-session, per-day, and per-model detail.
- **Spent vs. list value.** See what you actually paid, and what the same tokens
  would cost at published prices.
- **Free to check.** Reports read local files. Opening `/tokens` never calls a
  model or spends the tokens it is measuring.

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
  ⋯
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

*Sample data. Spent is `$0.00` because these are free models; the `≈` column is
what the same tokens would cost at published list prices.*

## Quick start

```sh
mkdir -p ~/.config/opencode/plugins ~/.local/bin

# 1. install the plugin
git clone https://github.com/wert-coder/tokensight.git \
  ~/.config/opencode/plugins/tokensight

# 2. link the terminal command (optional)
ln -sfn ~/.config/opencode/plugins/tokensight/bin/tokensight \
  ~/.local/bin/tokensight
```

Restart OpenCode once, then run `/tokens` in the TUI. The `tokensight` command
in a terminal shows the same report.

Already have OpenCode history? Run `tokensight sync` once to import it.

Upgrade later with:

```sh
git -C ~/.config/opencode/plugins/tokensight pull
```

If `tokensight` isn't found afterwards, add `~/.local/bin` to your `PATH`.

## The two numbers

**Spent** is what OpenCode reports. **≈ Value** is what the same token mix would
cost at published list prices. On free models, spent stays `$0.00` while value
still shows what the work was worth.

### Why a billion tokens isn't thousands of dollars

Most tokens in a long agent session are **cache reads**. The provider keeps a
processed copy of the conversation and reuses it on later turns, billing those
repeated tokens far below the price of fresh input.

In the sample above, 96% of all tokens are cache reads. That is why 3.9B tokens
show roughly $57 instead of thousands. The report prints the effective `$/B`
next to the total, so the blended rate is never hidden.

Prices come from [models.dev](https://models.dev). Free models are matched to
their paid sibling by stripping `-free`. The estimate is separate from actual
cost and is never used for billing. Reports work offline using the bundled
catalog; `tokensight prices` refreshes it.

## Use

### TUI

| Action | Command |
| --- | --- |
| Open the report | `/tokens` or `/tokenusage` |
| Open from the palette | **Tokensight: Show usage report** |
| Close | `Esc` |
| Scroll sessions | `↑` / `↓` |

The report includes summary cards for today, the last 7 days, and all time, a
current-session card, activity and model breakdowns, and a scrollable session
table. The footer shows the current session's total as you work.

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
| `tokensight sync` | Import history from OpenCode's database |
| `tokensight prices` | Refresh the list-price catalog |

`--json` includes totals, days, models, sessions, actual cost, and the
approximate `value` for each level. `--csv` adds a `value` column.

## Install

### Let the installer do it

```sh
git clone https://github.com/wert-coder/tokensight.git
cd tokensight
./scripts/install.sh
```

The installer copies the plugin files into your OpenCode config, links the
`tokensight` CLI, keeps `opencode-tokens` as a compatibility alias, and warns
if an older plugin folder is still present.

### Requirements

- OpenCode with plugin support
- Node.js 22+ for `tokensight sync`
- `bun` only if you want to run the development checks

The plugin itself runs inside OpenCode's Bun runtime and uses no external
packages.

### Upgrading from `opencode-token-ledger`

Tokensight uses the same ledger data and keeps the old `opencode-tokens`
command working. After installing the new plugin, remove the old folder so
OpenCode does not load both versions:

```sh
rm -rf ~/.config/opencode/plugins/opencode-token-ledger
```

Existing history in `~/.local/share/opencode/token-ledger/` is untouched.

## Data and privacy

Everything stays on your machine:

| Path | Purpose |
| --- | --- |
| `~/.config/opencode/plugins/tokensight/` | Plugin code and bundled prices |
| `~/.local/share/opencode/token-ledger/` | Readable ledger files, one per project |
| `~/.local/bin/tokensight` | CLI entry point |

`$XDG_DATA_HOME`, `$XDG_CONFIG_HOME`, and `$XDG_BIN_HOME` are respected.

Tokensight does not send your prompts, code, ledger, or session titles
anywhere. The only network request is the optional price refresh, which
downloads the public models.dev catalog.

## FAQ

**Does `/tokens` use model tokens?** No. It reads local files and renders the
report directly in the TUI.

**Why is spent `$0.00`?** You are using free models. The `≈` value shows what
the same tokens would cost at list prices.

**Why is the token count so high?** Cache reads are counted as tokens. They are
real usage, just much cheaper than fresh input.

**Does deleting a session lose its history?** No. Its totals stay in the ledger
as a tombstone, so all-time numbers do not shrink.

**Can I move the ledger?** Set `XDG_DATA_HOME` before starting OpenCode and the
CLI. The ledger lives under `<XDG_DATA_HOME>/opencode/token-ledger/`.

## Limitations

- Spent is whatever OpenCode reports. The `≈` value is an estimate from public
  list prices, not an invoice.
- Live recording covers project folders OpenCode actually opens. Anything else
  is picked up by `tokensight sync`.
- Per-day values use the session-wide blended rate; per-session and all-time
  values use each session's exact model mix.
- `sync` reads OpenCode's internal SQLite schema. If that changes upstream,
  live recording still works; only `sync` would need an update.

## Under the hood

<details>
<summary><b>How recording works</b></summary>

Tokensight is two cooperating plugins plus a CLI:

| Piece | Job |
| --- | --- |
| `index.ts` | Server plugin: records session usage, models, days, and durable history |
| `tui.tsx` | TUI plugin: `/tokens` dialog, palette command, footer total |
| `bin/tokensight` | Standalone report, JSON/CSV export, database import |

- `Session.Info.tokens` and `session.usage.updated` are the authoritative
  cumulative totals. They include compaction, title generation, and other
  auxiliary usage.
- `session.step.ended` supplies per-model attribution; `session.step.started`
  associates each assistant message with its model.
- One writer is elected per project folder per process, so multiple loaded
  project instances cannot double-count the same event.
- Totals are persisted in OpenCode plugin storage and in readable JSON files
  under `~/.local/share/opencode/token-ledger/`.
- Deleted sessions are kept as tombstones. Forked sessions keep a baseline so
  inherited tokens are not counted twice.
- At startup the plugin imports cumulative totals of existing sessions. Those
  have no trustworthy day, so run `tokensight sync` for true historical days.
- When several providers publish the same model, Tokensight prefers OpenCode,
  then OpenCode Go, then the model vendor and other listed providers.
- Tokens without a published price use a blended rate from priced models; the
  report shows the priced coverage percentage.

</details>

## Development

```sh
git clone https://github.com/wert-coder/tokensight.git
cd tokensight

./scripts/check.sh   # syntax + TUI bundle check (needs bun)
./test/smoke.sh      # fixture-based CLI test (needs node)
```

The plugin files are plain TypeScript. OpenCode loads them directly; there is
no build step for normal use.

## License

MIT © [wert-coder](https://github.com/wert-coder)
