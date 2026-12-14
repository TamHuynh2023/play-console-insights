---
description: Watch a Google Play release during a staged rollout - compare the new version's crash and ANR rates with the previous version, check new crash issues, and recommend whether to continue, hold, halt or complete the rollout. Use when the user just released a version, asks whether a rollout is safe, whether to increase the rollout percentage, or to keep an eye on a release.
---

# Release watch

Decide, with evidence, whether a rollout should continue.

## Steps

1. **Find the release.** `release_status` for the app. Take the production release that is `inProgress` or `halted`; if the user named a track or version, use that one. Note its version codes and `userFraction`.
2. **Compare versions.** `kpi_query` with `kpis: ["user_perceived_crash_rate", "user_perceived_anr_rate"]`, `breakdown: "versionCode"`, from the release date (or the last 7 days), with `granularity: "daily"`. Hourly data is available for crash and ANR; use `granularity: "hourly"` for a release younger than 2 days. Compare the new version with the previous version that has the most users.
3. **New issues.** `vitals_top_issues` filtered to the period since release. An issue whose first version is the new version is a new regression.
4. **Reviews.** `reviews_list` with `versionCode` set to the new version, to catch complaints about the new build.

## Recommend

- **Continue or increase**: the new version's crash and ANR are within 10% of the previous version's and under the thresholds, with no new top-5 issue.
- **Hold**: worse by 10 to 30%, or too few users to judge (under about 1,000 daily users on the new version). Check again later.
- **Halt**: worse by more than 30%, over a threshold, or a new crash issue in the top 3.
- **Complete**: rolled out widely, stable for at least 3 days.

Present the comparison as a table (version, users, crash, ANR, new issues), then the recommendation and the reason in one sentence.

## Acting on it

Only when the user asks, and only if write actions are enabled, call `rollout_update` with the action they chose (`set_fraction`, `halt`, `resume` or `complete`). Claude Code asks the user to confirm before it runs; never retry around a refusal. If write actions are disabled, tell the user they can enable them in the plugin settings, or act in Play Console.

## Keep watching

When the recommendation is Continue or Hold, offer to keep watching. On yes, call `release_watch_set` with the new and previous version codes. In Claude Code, this skill starts the plugin's `rollout-watch` monitor, which checks the watched release hourly and reports here only when the new version crosses a threshold or gets more than 30% worse than the previous version. Call `release_watch_clear` when the rollout completes or the user stops watching. Where monitors don't run (claude.ai, Cowork, or `claude -p`), suggest `/loop 1h /play-console-insights:release-watch` instead.
