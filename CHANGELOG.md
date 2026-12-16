# Changelog

## 0.5.3 — 2026-12-16

- Daily activity blocks in the HTML dashboard now show GitHub-style details on
  hover, tap, or keyboard focus: the date, token total, message count, and top
  model. Arrow keys move between days, and Escape dismisses the tooltip.
- The tooltip uses the same aggregates as the page, so it adds no session
  titles, folders, IDs, or network requests.
- Added smoke coverage for tooltip markup, escaping, the single keyboard tab
  stop, and inline script syntax.

## 0.5.2 — 2026-12-12

- Restored the single-page terminal report. The Overview and Models tabs, six
  cards, and heatmap made `/tokens` feel cramped, so the report is once again
  the readable hero, Today / Last 7 Days, activity, models, and session table.
- Kept `w` to write the HTML dashboard and open it in the browser. The HTML
  dashboard is unchanged.

## 0.5.1 — 2026-12-12

- Made the HTML dashboard more compact: a narrower page, smaller cards and
  type, and tighter model rows.
- The dashboard heatmap now always shows the full 30-week grid instead of
  shrinking to the weeks that contain data.
- Press `w` in `/tokens` to write the HTML dashboard and open it in the
  browser.

## 0.5.0 — 2026-12-12

- Added a usage dashboard in two places: a new **Overview** tab in `/tokens`
  and a standalone `tokensight dashboard` HTML page.
- The Overview shows six cards — Sessions, Messages, Total tokens, Active days,
  Peak hour, and Favorite model — with all-time, 30-day, and 7-day filters, plus
  a daily-activity heatmap covering the last 30 weeks.
- The TUI now has **Overview** and **Models** tabs. Models keeps the detailed
  all-time hero, activity and model breakdowns, and the session table.
- The HTML dashboard is a single offline file with no scripts, fonts, or
  styles loaded from the network. It defaults to
  `~/.cache/tokensight/dashboard.html` with `0600` permissions and includes
  aggregates only: no session titles, directories, or IDs. `--out` and
  `--open` are supported.
- Daily buckets now store per-model usage and 24 hourly message counts
  (`daysVersion: 4`). `tokensight sync` backfills the new detail from
  `session_message`, and the plugin records it live, so period filters are
  exact instead of falling back to all-time data. Period **Sessions** counts
  follow each session's OpenCode update time, not the moment Tokensight first
  imported it, so older history no longer appears in 30-day or 7-day cards.
- Day and message counts now mean completed assistant messages, not
  compaction messages. Compaction tokens remain in totals and model history.
- Both interfaces follow the active theme: the TUI uses OpenCode's palette and
  theme mode, and the HTML page uses `prefers-color-scheme`.
- At 80×24 the Overview drops card notes and stays scrollable, while the
  Models tab keeps the full report available.
- Added regression coverage for per-day model/hour buckets, dashboard privacy,
  HTML escaping, offline output, and private file permissions.

## 0.4.3 — 2026-12-11

- Fixed `tokensight sync` erasing a moved session's earlier days and model
  breakdown when the source folder still had other sessions. The source ledger
  now rebuilds the pre-move slice from the messages it owns.
- Closed a sync/reconcile race: the timestamp used to merge live events is now
  captured before the database read, so events that land during an import are
  not skipped.
- A sync no longer lowers a day's live step count when it rebuilds day buckets
  from messages.
- A session moved back to its original folder is treated as live again instead
  of staying frozen as a moved copy.
- `--limit` now caps the session list in `--json` and `--csv` output too, not
  only in the text report. Totals still cover every filtered session.

## 0.4.2 — 2026-12-10

- Fixed database sync double-counting moved sessions: the old ledger copy is
  frozen and the destination continues from a cumulative baseline.
- Fixed forked sessions losing their own usage: OpenCode fork totals exclude
  copied parent history, so the old inherited-token baseline subtracted real
  usage. Fork creation times now only filter copied messages out of daily and
  model history, and sync repairs baselines recorded by older versions.
- `tokensight sync` now includes compaction messages in daily and model
  history instead of leaving tens of millions of tokens in `unattributed`.
- `tokensight sync` needs Node.js 22.13+ (the first release where
  `node:sqlite` works without a flag), and its error message says so.
- `tokensight sync` now marks sessions missing from OpenCode's database as
  tombstones, keeping their totals and model breakdown, while leaving moved
  sessions alone.
- Sync is fully offline again; `tokensight prices` is the only network request.
- A sync that lands while OpenCode is recording no longer drops the events seen
  during the import: the plugin merges them back into the rebuilt ledger and
  does the same on shutdown.
- Writes are atomic and private (`0700` folders, `0600` files), concurrent
  flushes are serialized, and a damaged ledger is quarantined instead of being
  replaced by an empty one.
- The writer rechecks lock ownership before flushing, so a stale leader cannot
  overwrite a newer writer. The heartbeat no longer recreates a lock that
  another process took over.
- Usage events are marked as handled only after their updates succeed, so a
  transient session API failure no longer silently drops a step. Live steps
  are also counted on their own day immediately, so the Today card no longer
  reads `0 steps` between syncs.
- CSV exports neutralize spreadsheet formulas, and terminal output strips
  control characters from titles and paths.
- Fixed JSON `--since` filtering, populated the JSON `count`, rejected invalid
  dates and unknown options with a nonzero exit, and fixed DST-safe week and
  yesterday calculations.
- Price lookup now understands provider-qualified model IDs.
- The installer copies the CLI into the plugin directory and links to that copy,
  so it survives deleting the clone.
- CI now bundles `index.ts` as well as the TUI.
- Added regression coverage for sync, compaction, tombstones, moved rows, fork
  baselines, JSON filters, invalid arguments, CSV injection, and control
  characters.

## 0.4.1 — 2026-12-10

- Replaced the cramped four-row block digits in the Today and Last 7 Days cards
  with a single bold value line, so the cards stay legible at 80×24.
- Kept the all-time hero and tightened its block digits: the 1 has a top flag,
  the decimal point is narrower, and the number no longer has wide gaps.
- Spelled out `Last 7 Days` and `tokens` in the cards at narrow widths.
- Refreshed the README screenshot.

## 0.4.0 — 2026-12-10

- Redesigned the report around a warm, Claude-inspired palette: paper
  background, cream cards, ink text, and coral and olive accents.
- All-time token usage is now the hero: a dark panel with five-row block digits,
  plus session, step, folder, and cache-share totals. Today and Last 7 Days are
  cards with four-row digits and coloured top strips.
- Restyled the header, value lines, activity and model sections, current-session
  strip, empty state, dialog fallback, and scrollbar.
- Brought the `tokensight` CLI onto the same palette, with a coral header,
  olive bars, and coloured summary-card strips.
- Added a report screenshot to the README and updated the walkthrough.

## 0.3.1 — 2026-12-09

- Fixed the full-screen report clipping on short terminals: at 80×24 the header
  and summary cards now render in full, and the whole report scrolls as one page
  with the arrow keys, Page Up/Down, Home, and End.
- Removed the fixed-height layout that squeezed the cards until only their
  accent bars showed.
- The full-screen panel takes focus when it opens, so typing and scrolling no
  longer land in the prompt behind it.
- The dialog fallback is height-limited and scrollable too, and narrow widths
  split long token lines instead of wrapping them.
- Added a visible `↑/↓ scroll` hint to the report header.

## 0.3.0 — 2026-12-09

- `/tokens` now opens as a full-screen session panel, using the full width and
  height available instead of the 116-column dialog.
- The three summary cards are taller, with more room around the totals and the
  word `tokens` next to each number.
- The CLI summary cards use the same `tokens` unit and have more breathing room.
- The xlarge dialog remains as a fallback when there is no session to open the
  panel in.

## 0.2.2 — 2026-12-09

- Removed the `local · no model calls` note from the TUI and CLI headers. The
  reports are local by design, so the line was redundant.

## 0.2.1 — 2026-12-09

- Decluttered the TUI header and summary: one title line, usage cards without
  repeated dollar figures, and a single value line.
- Grouped model variants under one name and removed the model bars, so the
  model list is shorter and easier to scan.
- The folder column now appears only when sessions come from different folders.
- `CURRENT` is a compact two-line strip instead of a separate three-line block.
- Rewrote the README around a three-step quick start and a direct description;
  moved recording internals into a collapsible section.
- Updated the project and package descriptions.

## 0.2.0 — 2026-12-09

- Renamed the project to **Tokensight**.
- Added the `tokensight` CLI; `opencode-tokens` remains as a compatibility alias.
- New install path: `~/.config/opencode/plugins/tokensight/`.
- Reused the existing ledger data at `~/.local/share/opencode/token-ledger/`.
- Added effective `$/B` to wide reports so cache-heavy token mixes are easier to read.
- Fixed a formatter bug that stripped trailing zeros from whole token counts
  (for example, `320M` could render as `32M`).
- Refreshed the README around the new name, cache pricing, installation, and FAQ.

## 0.1.0 — 2026-12-09

- Initial release as `opencode-token-ledger`.
- Server plugin records cumulative tokens, cost, per-model attribution, and days.
- `/tokens` TUI report with summary cards, activity, models, and a scrollable session table.
- `opencode-tokens` CLI with text, JSON, and CSV output.
- Durable per-folder ledgers with tombstones and fork baselines.
- SQLite backfill (`sync`) and optional price refresh (`prices`).
