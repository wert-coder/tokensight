<div align="center">

# ◆ Tokensight

**Token usage and cost reports for OpenCode.**

Every session, every project, even after compaction or a restart.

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
- **Free to check.** Reports read local files, so opening `/tokens` does not
  spend the tokens it is measuring.

## Quick start

```sh
mkdir -p ~/.config/opencode/plugins ~/.local/bin

# install the plugin
git clone https://github.com/wert-coder/tokensight.git \
  ~/.config/opencode/plugins/tokensight

# link the terminal command (optional)
ln -sfn ~/.config/opencode/plugins/tokensight/bin/tokensight \
  ~/.local/bin/tokensight
```

Restart OpenCode once, then run `/tokens`. If you linked the CLI, `tokensight`
shows the same report in a terminal.

Already have OpenCode history? Run `tokensight sync` once to import it. That
command needs Node.js 22 or newer; the TUI does not.

If `tokensight` isn't found, add `~/.local/bin` to your `PATH`.

Upgrade later:

```sh
git -C ~/.config/opencode/plugins/tokensight pull
```

### Prefer an installer?

```sh
git clone https://github.com/wert-coder/tokensight.git
cd tokensight
./scripts/install.sh
```

This copies the plugin into your OpenCode config and links the `tokensight`
command. Run it again after `git pull` to update.

## Preview

```text
  ◆ TOKENSIGHT                                                               updated 5:22 PM
  ──────────────────────────────────────────────────────────────────────────────────────────

  TODAY                          LAST 7 DAYS                     ALL TIME

  118M tokens                    1.41B tokens                    3.9B tokens
  1.07k steps                    7 active days                   6 sessions

  TOKENS input 128M · output 8.7M · cache read 3.75B (96%) · reasoning 11M

  VALUE ≈ $57.16 at published list prices · $0.00 spent · ≈ $14.68/B effective
  ──────────────────────────────────────────────────────────────────────────────────────────

  ACTIVITY                                     MODELS
  Today      ██████████░░░░░░░░░░░░    118M  7.5%    deepseek-v4.1-flash-free      2.5B  ≈$23.03
  Yesterday  ████████████████████    249M  16%     minimax-m3.1-flash-free      1.08B  ≈$23.25
  Dec 7      ███████████████████     226M  14%     glm-5.3-flash-free            312M  ≈$10.88
  Dec 6      ██████████████████████  279M  18%
  Dec 5      ██████████████████      212M  14%
  ⋯
  ──────────────────────────────────────────────────────────────────────────────────────────
  SESSIONS · 6                                                         sorted by tokens
  #    SESSION                                FOLDER       TOKENS UPDATED   ≈VALUE
    1  Refactor auth middleware               api            1.12B      5m   ≈$10.26
    2  Audit cache behavior                   api            1.12B   Dec 1   ≈$10.26
    3  Ship dashboard charts                  web             678M      1h   ≈$14.92
    4  Prototype search ranking               web             407M  Nov 24    ≈$8.33
    5  Write release notes                    docs            312M      2d   ≈$10.88
    6  Investigate flaky build                infra           258M      1d    ≈$2.51
  ──────────────────────────────────────────────────────────────────────────────────────────
  Esc closes · ↑/↓ scroll                                          list prices from models.dev
```

*Sample data. Spent is `$0.00` because these are free models; the `≈` column is
what the same tokens would cost at published list prices.*

## What the numbers mean

**Spent** is what OpenCode reports. **≈ Value** is an estimate of what the same
token mix would cost at published list prices. Free models show `$0.00` spent
but still show what the work would have been worth.

### Why 3B tokens can be less than $100

Long agent sessions mostly reuse context the model has already processed.
Providers cache that prefix and bill reused tokens as **cache reads**, far
cheaper than fresh input.

In the preview, 96% of tokens are cache reads. That is why 3.9B tokens come out
around $57 instead of thousands. The report shows the cache-read share and the
effective dollars-per-billion rate, so the blended cost is visible rather than
surprising.

Prices come from [models.dev](https://models.dev) and are bundled for offline
reports. Free models are valued at their paid sibling's rates when one exists.
`tokensight prices` refreshes the catalog.

## Use

### TUI

| Action | Command |
| --- | --- |
| Open the report | `/tokens` or `/tokenusage` |
| Open from the palette | **Tokensight: Show usage report** |
| Close | `Esc` |
| Scroll the report | `↑` / `↓`, `Page Up` / `Page Down`, `Home` / `End` |

The report opens full screen and has three cards (today, last 7 days, all
time), a current-session strip, activity and model breakdowns, and a table of
every session. It scrolls as one page, so the cards stay readable even on an
80×24 terminal. Outside a session it opens as the largest dialog instead.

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

`--json` includes totals, days, models, sessions, spent, and list value for
each level. `--csv` adds a `value` column.

## Install details

### Requirements

- OpenCode with plugin support
- Node.js 22+ for `tokensight sync`
- Bun only for development checks

The plugin runs inside OpenCode's Bun runtime and uses no external packages.

### Uninstall

```sh
rm -rf ~/.config/opencode/plugins/tokensight
rm -f ~/.local/bin/tokensight ~/.local/bin/opencode-tokens
```

Ledger files are left in place.

## Data and privacy

Everything stays on your machine:

| Path | Purpose |
| --- | --- |
| `~/.config/opencode/plugins/tokensight/` | Plugin and bundled prices |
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

**Does deleting a session lose its history?** No. Its totals stay in the ledger
as a tombstone, so all-time numbers do not shrink.

**Can I move the ledger?** Set `XDG_DATA_HOME` before starting OpenCode and the
CLI. The ledger lives under `<XDG_DATA_HOME>/opencode/token-ledger/`.

## Limitations

- Spent is whatever OpenCode reports. The `≈` value is an estimate, not an
  invoice.
- Live recording covers project folders OpenCode opens. Run `tokensight sync`
  to fill in earlier history.
- `sync` reads OpenCode's internal database schema. If that changes upstream,
  live recording still works; only `sync` would need an update.

## Under the hood

<details>
<summary><b>How recording works</b></summary>

Tokensight is two plugins plus a CLI:

| Piece | Job |
| --- | --- |
| `index.ts` | Server plugin: records usage, models, days, and history |
| `tui.tsx` | TUI plugin: `/tokens` dialog, palette command, footer total |
| `bin/tokensight` | Report, JSON/CSV export, database import |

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
- At startup the plugin imports existing session totals. Those have no
  trustworthy day, so run `tokensight sync` for true historical days.
- When several providers publish the same model, Tokensight prefers OpenCode,
  then OpenCode Go, then the model vendor and other listed providers.
- Unpriced tokens use a blended rate from priced models. Per-day values use the
  session's blended rate; per-session and all-time values use the exact model
  mix.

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
