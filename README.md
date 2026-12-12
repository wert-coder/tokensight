<div align="center">

# ✻ Tokensight

**Token usage and cost reports for OpenCode.**

Every session, every project, even after compaction or a restart.

`/tokens` in the TUI · `tokensight` in your shell · no model calls

[![checks](https://github.com/wert-coder/tokensight/actions/workflows/ci.yml/badge.svg)](https://github.com/wert-coder/tokensight/actions/workflows/ci.yml)
[![release](https://img.shields.io/github/v/release/wert-coder/tokensight?color=D97757&label=release)](https://github.com/wert-coder/tokensight/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-78855F.svg)](LICENSE)
[![Node.js 22.13+](https://img.shields.io/badge/node-22.13%2B-78855F.svg)](https://nodejs.org/)
[![OpenCode plugin](https://img.shields.io/badge/opencode-plugin-D97757.svg)](https://opencode.ai/)

</div>

---

OpenCode shows usage for the session in front of you. Tokensight remembers the
rest: every session, every project, every model, even after compaction,
restarts, or switching folders.

- **One report for everything.** Per-project ledgers merge into a single view,
  with per-session, per-day, and per-model detail.
- **A dashboard that stays local.** Six usage cards, period filters, and a
  contribution heatmap in `/tokens`, or as a self-contained HTML page.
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
command needs Node.js 22.13 or newer; the TUI does not.

Want a browser view? Run `tokensight dashboard`. It writes a private HTML file
to `~/.cache/tokensight/dashboard.html`; add `--open` to launch it.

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

![Tokensight's full-screen report in OpenCode, with all-time tokens on a dark hero panel and today and last-7-days cards](docs/preview.png)

*Sample data. The detailed view in OpenCode: all-time total on the hero panel,
with Today and Last 7 Days below it. Activity, models, and the session table
follow. Spent is `$0.00` because these are free models; the `≈` values are what
the same tokens would cost at published list prices.*

![Tokensight's local HTML dashboard in dark mode, with six usage cards and a blue contribution heatmap](docs/dashboard.png)

*The standalone dashboard. Overview cards answer the period filters; the
heatmap always shows the last 30 weeks of daily activity. Models has its own
tab. No session titles, folders, or IDs are included.*

## What the numbers mean

**Spent** is what OpenCode reports. **≈ Value** is an estimate of what the same
token mix would cost at published list prices. Free models show `$0.00` spent
but still show what the work would have been worth.

### Why billions of tokens can cost less than you expect

Long agent sessions mostly reuse context the model has already processed.
Providers cache that prefix and bill reused tokens as **cache reads**, far
cheaper than fresh input.

In the preview, 85% of tokens are cache reads. That is why 13.2B tokens come out
around $427 at list prices instead of thousands. The report shows the
cache-read share and the effective dollars-per-billion rate, so the blended
cost is visible rather than surprising.

Prices come from [models.dev](https://models.dev) and are bundled for offline
reports. Free models are valued at their paid sibling's rates when one exists.
`tokensight prices` refreshes the catalog.

## Use

### TUI

| Action | Command |
| --- | --- |
| Open the report | `/tokens` or `/tokenusage` |
| Open from the palette | **Tokensight: Show usage report** |
| Switch Overview / Models | `Tab`, or click the tab |
| Change period | `1` All · `2` 30 days · `3` 7 days |
| Open the HTML dashboard | `w` |
| Close | `Esc` |
| Scroll the report | `↑` / `↓`, `Page Up` / `Page Down`, `Home` / `End` |

The report opens full screen. **Overview** answers the selected period with six
cards: Sessions, Messages (completed assistant messages), Total tokens, Active
days, Peak hour, and Favorite model. A heatmap of daily activity for the last
30 weeks sits below. **Models** keeps the detailed all-time hero, current
session, activity and model breakdowns, and the session table. The whole report
scrolls as one page, and the Overview hides card notes at short terminal heights
so it remains usable at 80×24. Press `w` to write the standalone HTML
dashboard and open it in your browser without leaving the report. Outside a
session it opens as the largest dialog instead.

### HTML dashboard

```sh
tokensight dashboard            # ~/.cache/tokensight/dashboard.html
tokensight dashboard --open     # write it, then open the browser
tokensight dashboard --out ~/usage.html
```

The page is a single file with inline CSS and a few lines of inline JavaScript.
It loads no fonts, scripts, images, or styles from the network, and a
Content-Security-Policy blocks outbound requests. The default file is `0600`
inside a `0700` folder.

It mirrors the TUI: **Overview** and **Models** tabs, `All` / `30d` / `7d`
periods for the six cards and the model breakdown, and an all-time heatmap for
the last 30 weeks. Theme colors follow `prefers-color-scheme`.

The dashboard is aggregate-only. It never writes session titles, directories,
session IDs, or message content into the file. Regenerate it after new usage or
after `tokensight sync` to refresh the numbers.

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
| `tokensight dashboard` | Write the offline HTML dashboard |
| `tokensight dashboard --out FILE` | Write it somewhere else |
| `tokensight dashboard --open` | Write it and open the browser |
| `tokensight prices` | Refresh the list-price catalog |

`--json` includes totals, days, models, sessions, spent, and list value for
each level. `--csv` adds a `value` column. `--location` filters sessions while
activity and model breakdowns stay global; `--since` also drops earlier days.
`--limit` caps the listed sessions in every format without changing the
totals.

## Install details

### Requirements

- OpenCode with plugin support
- Node.js 22.13+ for `tokensight sync`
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
| `~/.cache/tokensight/dashboard.html` | Optional offline HTML dashboard |
| `~/.local/bin/tokensight` | CLI entry point |

`$XDG_DATA_HOME`, `$XDG_CONFIG_HOME`, `$XDG_BIN_HOME`, and `$XDG_CACHE_HOME`
are respected.

Tokensight does not send your prompts, code, ledger, or session titles
anywhere. `sync` is fully offline. The only network request is the optional
`tokensight prices` refresh, which downloads the public models.dev catalog. The
HTML dashboard is created locally with `0600` permissions and contains
aggregates only; opening it makes no network requests.

## FAQ

**Does `/tokens` use model tokens?** No. It reads local files and renders the
report directly in the TUI.

**Why is spent `$0.00`?** You are using free models. The `≈` value shows what
the same tokens would cost at list prices.

**Does deleting a session lose its history?** No. Its totals stay in the ledger
as a tombstone, so all-time numbers do not shrink. `tokensight sync` also marks
sessions that vanished from OpenCode's database as tombstones.

**Can I move the ledger?** Set `XDG_DATA_HOME` before starting OpenCode and the
CLI. The ledger lives under `<XDG_DATA_HOME>/opencode/token-ledger/`.

## Limitations

- Spent is whatever OpenCode reports. The `≈` value is an estimate, not an
  invoice.
- Live recording covers project folders OpenCode opens. Run `tokensight sync`
  to fill in earlier history.
- Per-day model and hourly detail starts with version 0.5.0. Run
  `tokensight sync` once to backfill it for older history; until then the
  period filters show `—` for Peak hour and Favorite model.
- The HTML dashboard is a snapshot. Run `tokensight dashboard` again after new
  usage or a sync.
- `sync` reads OpenCode's internal database schema. If that changes upstream,
  live recording still works; only `sync` would need an update.
- Deleted sessions keep their all-time totals and model breakdown, but
  OpenCode removes their messages, so `sync` cannot rebuild their per-day
  history.

## Under the hood

<details>
<summary><b>How recording works</b></summary>

Tokensight is two plugins plus a CLI:

| Piece | Job |
| --- | --- |
| `index.ts` | Server plugin: records usage, models, days, and history |
| `tui.tsx` | TUI plugin: `/tokens` Overview/Models report, palette command, footer total |
| `bin/tokensight` | Report, JSON/CSV export, database import, HTML dashboard |

- `Session.Info.tokens` and `session.usage.updated` are the authoritative
  cumulative totals. They include compaction, title generation, and other
  auxiliary usage.
- `session.step.ended` supplies per-model attribution; `session.step.started`
  associates each assistant message with its model.
- One writer is elected per project folder per process, so multiple loaded
  project instances cannot double-count the same event.
- Totals are persisted in OpenCode plugin storage and in readable JSON files
  under `~/.local/share/opencode/token-ledger/`.
- Deleted sessions are kept as tombstones, including their model breakdown.
  Forked sessions use their creation boundary so copied parent history is not
  counted twice. Moved sessions freeze the old folder copy and continue in the
  destination ledger without double-counting days.
- At startup the plugin imports existing session totals. Those have no
  trustworthy day, so run `tokensight sync` for true historical days. Sync uses
  assistant and compaction messages, so context compaction is dated too.
- Each day stores total usage, a per-model breakdown, and 24 hourly buckets for
  completed assistant messages. `sync` rebuilds those buckets from
  `session_message`; live recording updates them as steps end. Compaction
  tokens stay in totals and model history but do not inflate Messages.
- The standalone dashboard reuses the same merged ledgers. It reads them,
  renders one HTML file, and never writes session detail into the page.
- When several providers publish the same model, Tokensight prefers OpenCode,
  then OpenCode Go, then the model vendor and other listed providers.
- Unpriced tokens use a blended rate from priced models. Per-day values use one
  global blended rate across priced models; per-session and all-time values use
  the exact model mix where it is known.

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
