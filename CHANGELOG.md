# Changelog

## 0.3.0 (2026-12-14)

KPIs checked against Google's official documentation (Play Console Help "Download and export monthly reports", Android vitals, Play Developer Reporting API).

- Fixed: revenue was always empty. The earnings file is `earnings_YYYYMM.zip` and its package column is `Package ID`.
- Fixed: store listing visitors, acquisitions and conversion had no overall series. Google publishes only `country` and `traffic_source` files; the overall is now the sum of countries, and conversion is acquisitions / visitors.
- Fixed: installs on active devices read a legacy column name. `Install events` / `Uninstall events` are legacy and no longer warn when absent.
- Fixed: levels such as active devices or active subscriptions are no longer summed over days; they report the latest value.
- Crash and ANR status now uses Google's 28-day user-weighted rate, and a device-model breakdown uses the 8% per-phone-model threshold.
- If the Reporting API returns rates as percentages, they are converted to fractions.
- New KPIs: current device installs, current user installs, total user installs, daily device upgrades, daily crashes, daily ANRs, new / canceled / active subscriptions.

## 0.2.0 (2026-12-14)

Changes for Anthropic's directory rules. **Re-enter your key after updating.**

- The service account key is now pasted into a masked settings field and kept in Claude Code's credential store. The plugin no longer reads a key file from disk.
- The MCP server no longer bundles the MCP SDK. A small built-in stdio layer serves the same 11 tools, and the bundle ships as readable JavaScript.
- Removed the background rollout monitor and its `release_watch_set` / `release_watch_clear` tools. `release-watch` suggests `/loop` to re-check instead.
- Settings reach the server as `CLAUDE_PLUGIN_OPTION_*` variables, and the cache lives in the plugin's data directory.
- The confirmation hook uses the command and args form.

## 0.1.0 (2026-12-14)

First release.

- Android vitals from the Play Developer Reporting API: crash, ANR, slow start, slow rendering, wakeups, wakelocks, memory kills and error counts, with period comparison, breakdowns by version, Android version, device and country, and Google Play's bad behavior thresholds.
- Anomalies and top crash and ANR issues with Play Console links.
- Installs, uninstalls, active devices, ratings, store listing traffic and revenue from the Play Console monthly reports bucket, synced into a local SQLite cache.
- Reviews and their summary, and release status for every track.
- Optional write actions, off by default and confirmed one by one: reply to a review, and change a staged rollout.
- Skills: setup, daily brief, health deep dive, release watch, reviews, KPI report.
- Rollout watch monitor in Claude Code.
