# Changelog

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
