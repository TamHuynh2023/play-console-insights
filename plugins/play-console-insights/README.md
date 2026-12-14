# Play Console Insights (unofficial)

Track your Google Play apps from Claude: Android vitals, installs, ratings, revenue, reviews and releases, with daily briefs, KPI reports and rollout alerts.

Ask things like "how is my app doing today?", "why did crashes go up this week?", "can I raise the rollout of 5.2.0 to 50%?", or "what are people complaining about in reviews?". Claude answers from your own Play Console data, through Google's official APIs.

Play Console Insights is an independent open-source project. It is not affiliated with, endorsed by, or sponsored by Google. Google Play and Play Console are trademarks of Google LLC.

## What it covers

| Area | Data | Source |
| --- | --- | --- |
| Stability | Crash and ANR rates (user-perceived and overall, with Google's 28-day user-weighted rate), slow starts, slow rendering, excessive wakeups, stuck wakelocks, memory kills, error counts, against Google Play's bad behavior thresholds (1.09% crash, 0.47% ANR, 8% per phone model); daily crash and ANR counts | Play Developer Reporting API, reports bucket |
| Issues | Anomalies, top crash and ANR clusters with Play Console links | Play Developer Reporting API |
| Growth | Installs, uninstalls and upgrades (user and device), installs on active devices, current and total user installs, store listing visitors, acquisitions and conversion | Play Console monthly reports bucket |
| Ratings | Daily and total average rating, and reviews from about the last 7 days | Reports bucket, Android Publisher API |
| Revenue | Net and gross revenue by day and country; new, canceled and active subscriptions | Reports bucket (earnings, subscriptions) |
| Releases | Every track's releases, status and rollout percentage | Android Publisher API |

Every KPI can be compared with the previous period and broken down by app version, Android version, device, country or traffic source, where Google provides that dimension.

## Skills

| Command | What it does |
| --- | --- |
| `/play-console-insights:setup` | Connect your Google Play account and verify it |
| `/play-console-insights:daily` | Morning brief: what needs action today |
| `/play-console-insights:health` | Vitals deep dive by version, device and Android version |
| `/play-console-insights:release-watch` | Compare a new release with the previous one and recommend continue, hold or halt |
| `/play-console-insights:reviews` | Themes, sentiment and draft replies |
| `/play-console-insights:report` | Weekly or monthly KPI report as a Markdown file |

You don't need the commands: Claude picks the right skill from your question.

## Install

In Claude Code:

```bash
claude plugin marketplace add TamHuynh2023/play-console-insights
claude plugin install play-console-insights@play-console-insights
```

Then run `/play-console-insights:setup`, which walks you through creating the key and pasting it into the plugin's masked settings field.

It needs Node.js 22.13 or later on your machine. The plugin's MCP server runs locally, so it works in Claude Code and in Cowork sessions on your computer. It doesn't run in claude.ai chat in the browser.

## Setup

Run `/play-console-insights:setup` and Claude walks you through it. In short:

1. In Google Cloud, create a service account and download a JSON key.
2. Enable the **Google Play Developer Reporting API** and the **Google Play Android Developer API** in that project.
3. In Play Console > Users and permissions, invite the service account's email and grant it access to your apps. Read-only access to app information and bulk reports is enough for everything except revenue (financial data) and the optional write actions.
4. In the plugin settings, paste the key file's contents into the masked key field, and set your reports bucket id (from Play Console > Download reports > Copy Cloud Storage URI, such as `pubsite_prod_rev_01234567890987654321`), and optionally a default package.

| Setting | Required | Purpose |
| --- | --- | --- |
| Service account key | Yes, to see any data | The JSON key's contents, pasted into a masked field and kept in Claude Code's credential store. Until it's set, every tool answers with the setup steps. |
| Reports bucket | No | Needed for installs, ratings history, store traffic and revenue |
| Default app package | No | Used when you don't name an app |
| Enable write actions | No, off by default | Allow review replies and rollout changes |

## Write actions

With **Enable write actions** on, Claude can reply to a review and change a staged rollout (raise the percentage, halt, resume, complete). Claude Code asks you to confirm every write, showing exactly what will be sent, and the skills only act when you ask. Grant the service account the matching Play Console permissions only if you want this.

## Rollout checks

`/play-console-insights:release-watch` compares a staged release with the previous version and recommends whether to continue, hold, halt or complete it. To keep checking, run it with `/loop 1h /play-console-insights:release-watch`.

## Data freshness and limits

- Vitals lag about one to two days. Hourly crash and ANR data is available for recent days.
- The monthly reports lag 3 to 7 days, and revenue is final after the 5th of the next month.
- Google's reviews API returns only about the last 7 days of reviews.
- Synced report figures are cached locally, so repeated questions don't download them again.

## Privacy

Everything runs on your computer and talks only to Google's API hosts. See [PRIVACY.md](PRIVACY.md).

## Development

The MCP server's source, tests and build live in the [repository](https://github.com/TamHuynh2023/play-console-insights) under `server/`. The plugin ships the built bundle.

## License

MIT. See [LICENSE](LICENSE).
