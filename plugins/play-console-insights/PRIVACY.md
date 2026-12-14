# Privacy

Play Console Insights runs entirely on your computer. It has no server of its own and collects no analytics or telemetry.

## What it reads

- **Your service account key.** You paste it into the plugin's masked settings field, and Claude Code keeps it in its credential store, not in a settings file. The plugin uses it only to sign token requests to Google's OAuth endpoint; the key itself is never sent anywhere.
- **Your Google Play data.** Android vitals, crash and ANR issues, reviews, releases, and the monthly reports in your Play Console Cloud Storage bucket (installs, ratings, store listing traffic, earnings).

## Where data goes

The plugin talks only to these Google hosts:

- `oauth2.googleapis.com`, to get an access token
- `playdeveloperreporting.googleapis.com`, for vitals
- `androidpublisher.googleapis.com`, for reviews and releases
- `storage.googleapis.com`, for the monthly reports

Results go to Claude, as the answer to your request, under your Claude account's own data terms. Nothing is sent anywhere else.

## What it stores

Synced monthly report figures are cached in a local SQLite file in the plugin's data directory (`~/.claude/plugins/data/<plugin id>/insights.db`). Uninstalling the plugin deletes this directory unless you keep its data.

## Write actions

Replying to reviews and changing rollouts are off by default. When you turn them on, Claude Code asks you to confirm each action before it is sent to Google.
