# Play Insights

Track your Google Play apps from Claude Code. Play Insights reads Android vitals (crash and ANR rates, slow starts, anomalies), installs, ratings, revenue, reviews and release status from the official Google Play APIs and your Play Console monthly reports. It turns them into daily briefs, KPI reports and rollout alerts.

Play Insights is an independent open-source project. It is not affiliated with, endorsed by, or sponsored by Google. Google Play is a trademark of Google LLC.

> Status: in development. Setup, tools and skills are documented here as they land.

## Install

```bash
claude plugin marketplace add <owner>/play-insights
claude plugin install play-insights@play-insights
```

When you enable the plugin, Claude Code asks for the path to your own service account key file. Your key and your data stay on your machine.

## License

MIT
