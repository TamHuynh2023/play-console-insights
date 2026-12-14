---
description: Deep dive into a Google Play app's technical health - crash, ANR, slow start, slow rendering, wakeups, wakelocks and memory kills, broken down by app version, Android version, device and country, with the top crash and ANR issues. Use when the user asks why crashes or ANRs went up, which devices or versions are affected, whether the app is over Google Play's bad behavior thresholds, or for an Android vitals review.
---

# App health deep dive

Answer "how healthy is this app, and where exactly does it hurt" with evidence from Android vitals.

## Steps

1. **Overview.** `kpi_query` with `kpis: ["user_perceived_crash_rate", "user_perceived_anr_rate", "slow_start_rate", "slow_rendering_rate_30fps", "excessive_wakeup_rate", "stuck_background_wakelock_rate", "user_perceived_lmk_rate"]`, `compare: true`. Note each KPI's status and trend, and the data freshness date. For crash and ANR, the status uses the 28-day user-weighted rate, the same one Google uses for its bad behavior thresholds; a device-model breakdown is judged against Google's 8% per-device threshold.
2. **Find the slice.** For each KPI that is `over_threshold` or trending `worse` (at most 3 KPIs), call `kpi_query` for that KPI with `breakdown` set to `versionCode`, then `apiLevel`, then `deviceModel`. Stop at the first breakdown where one value is clearly worse than the rest: at least 1.5 times the overall average and a meaningful share of users.
3. **Find the cause.** `vitals_top_issues` with `type: "CRASH"` or `type: "ANR"`, matching the worst KPI, `limit: 10`. Link issues to the slice from step 2 by version range or by location.
4. **Check for spikes.** `vitals_anomalies` for the period.
5. If the user named a version, device or country, filter with `filter` instead of a breakdown, for example `filter: { "versionCode": "1252" }`.

## Report

- One line per KPI: value, threshold, trend, status.
- **Where it hurts**: the slice from step 2, with its value against the overall value.
- **Likely causes**: the top issues, each with type, cause, location, users, version range and its Play Console link.
- **What to do**: concrete next steps in priority order, such as fixing a specific issue, halting a rollout (suggest the `release-watch` skill), or targeting a device.

Keep the evidence visible: every claim cites the number that supports it. Say "not enough data" for slices with few users rather than reading noise as a trend.
