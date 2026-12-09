# Changelog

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
