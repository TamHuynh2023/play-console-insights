# Play Console Insights (unofficial)

Track your Google Play apps from Claude. Play Console Insights reads Android vitals (crash and ANR rates, slow starts, anomalies, top crash and ANR issues), installs, ratings, revenue, reviews and release status from the official Google Play APIs and your Play Console monthly reports. It turns them into daily briefs, KPI reports and rollout alerts.

Play Console Insights is an independent open-source project. It is not affiliated with, endorsed by, or sponsored by Google. Google Play and Play Console are trademarks of Google LLC.

> Status: in development. Setup, tools and skills are documented here as they land.

## Install

```bash
claude plugin marketplace add TamHuynh2023/play-console-insights
claude plugin install play-console-insights@play-console-insights
```

When you enable the plugin, Claude asks for the path to your own service account key file. Your key and your data stay on your machine.

## License

MIT
