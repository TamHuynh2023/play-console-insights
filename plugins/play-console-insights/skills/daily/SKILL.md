---
description: Morning brief for Google Play apps - stability against Android vitals bad-behavior thresholds, new anomalies, installs and rating trend, unanswered reviews, and the state of any staged rollout, in one short report. Use when the user asks how their app or apps are doing, for a daily or morning summary, a status check, or "anything I should know about my app today".
---

# Daily brief

Produce a brief the user can read in under a minute. Lead with what needs action; skip sections that have nothing to report.

## Gather

1. Apps: use the app the user named, else the default package, else call `apps_list` and cover every app (at most 5; name the rest).
2. For each app, in parallel where possible:
   - `kpi_query` with `kpis: ["user_perceived_crash_rate", "user_perceived_anr_rate"]`, `compare: true`. The default range is the last 28 days ending at data freshness.
   - `vitals_anomalies` for the last 7 days.
   - `vitals_top_issues` with `limit: 3`.
   - `release_status`, to see a production release in progress.
   - `reviews_summary`.
   - If installs data is available: `kpi_query` with `kpis: ["daily_user_installs", "daily_average_rating"]`. If it says to run `reports_sync`, run `reports_sync` with `months: 2` once, then query again. If no reports bucket is configured, skip installs and mention it once at the end.

## Decide what needs action

Flag an item as **Action** when any of these hold:

- A vitals KPI has `status: over_threshold`. Google Play reduces visibility for apps over these thresholds.
- A KPI's trend is `worse` with a change of 10% or more.
- An anomaly was detected in the last 7 days.
- A staged rollout is in progress and its version's crash or ANR rate is higher than the previous version's. Suggest the `release-watch` skill.
- There are 1 to 3 star reviews without a reply.

## Write the brief

```
# <App name> - <date>

**Action**
- <one line per action item, with the number and its threshold or previous value>

**Stability**  crash <x.xx%> (<trend>), ANR <x.xx%> (<trend>)   [data through <freshness date>]
**Growth**     installs <total, 7d> (<delta>), rating <x.xx ★> (<delta>)
**Releases**   <track: version, rollout %, status> or "no release in progress"
**Reviews**    <n> new, <n> unanswered (<n> at 1-3 ★)
**Top issue**  <type> <cause> in <location>, <users> users
```

One block per app. End with at most two suggested next steps that name a skill (`health`, `release-watch`, `reviews`, `report`). Say "nothing needs attention" when there are no action items. Never invent a number; when a tool fails, show its message and hint on that line instead.
