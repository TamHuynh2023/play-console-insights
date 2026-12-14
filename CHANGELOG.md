# Changelog

## 0.1.0 (2026-12-14)

First release.

- Android vitals from the Play Developer Reporting API: crash, ANR, slow start, slow rendering, wakeups, wakelocks, memory kills and error counts, with period comparison, breakdowns by version, Android version, device and country, and Google Play's bad behavior thresholds.
- Anomalies and top crash and ANR issues with Play Console links.
- Installs, uninstalls, active devices, ratings, store listing traffic and revenue from the Play Console monthly reports bucket, synced into a local SQLite cache.
- Reviews and their summary, and release status for every track.
- Optional write actions, off by default and confirmed one by one: reply to a review, and change a staged rollout.
- Skills: setup, daily brief, health deep dive, release watch, reviews, KPI report.
- Rollout watch monitor in Claude Code.
