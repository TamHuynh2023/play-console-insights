---
description: Weekly or monthly KPI report for Google Play apps - installs, uninstalls, active devices, ratings, store listing conversion, revenue and Android vitals against the previous period, saved as a Markdown file. Use when the user asks for a weekly or monthly report, KPIs, growth numbers, revenue, a stakeholder update, or a comparison between periods or apps.
---

# KPI report

Build a report a product owner can forward as is.

## Steps

1. **Period.** The user's period, else the last full calendar month, else the last 7 full days for a weekly report. The previous period is the same length right before it.
2. **Sync.** If a reports bucket is configured, call `reports_sync` with enough `months` to cover both periods. The bucket's monthly files lag 3 to 7 days, and revenue is final only after the 5th of the next month; say so when the period is that recent.
3. **Query.** `kpi_query` with `compare: true` for the period, in three groups:
   - Growth: `daily_user_installs`, `daily_user_uninstalls`, `active_device_installs`, `current_user_installs`, `store_listing_visitors`, `store_listing_acquisitions`, `store_listing_conversion_rate`.
   - Quality: `daily_average_rating`, `user_perceived_crash_rate`, `user_perceived_anr_rate`, `daily_crashes`, `daily_anrs`.
   - Money: `revenue_net`, `revenue_gross`, `new_subscriptions`, `canceled_subscriptions`, `active_subscriptions`.
   Skip a group whose data isn't available, and say why in one line.
4. **Where it moved.** For the two KPIs with the largest change, query again with `breakdown: "country"` (or `versionCode` for vitals) to show which slice drove it.

## Write the file

Save `play-report-<package>-<period>.md` in the current directory, then show the summary in chat.

```
# <App> - <period>

## Summary
<3 bullets: biggest win, biggest risk, one recommendation>

## KPIs
| KPI | <period> | Previous | Change |
(totals for flows such as installs and revenue, the latest value for levels such as active devices or active subscriptions, averages for rates and ratings; ▲/▼ with the change in %)

## Drivers
<the breakdowns from step 4>

## Notes
<data freshness per source, anything skipped>
```

Use the KPI's own unit (percent, stars, currency code). Every number comes from a tool result; never estimate a missing one.
