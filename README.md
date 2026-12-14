# Play Console Insights (unofficial)

![Play Console Insights](plugins/play-console-insights/.claude-plugin/icon.png)

A Claude plugin that tracks your Google Play apps: Android vitals, installs, ratings, revenue, reviews and releases, with daily briefs, KPI reports and rollout alerts. It uses Google's official APIs with your own service account, and runs on your computer.

Play Console Insights is an independent open-source project. It is not affiliated with, endorsed by, or sponsored by Google. Google Play and Play Console are trademarks of Google LLC.

## Install

```bash
claude plugin marketplace add TamHuynh2023/play-console-insights
claude plugin install play-console-insights@play-console-insights
```

Then run `/play-console-insights:setup`. The full guide is in the [plugin README](plugins/play-console-insights/README.md).

## Repository layout

| Path | What it holds |
| --- | --- |
| `plugins/play-console-insights/` | The plugin: manifest, skills, hook, monitor, evals and the built MCP server |
| `server/` | MCP server source (TypeScript), tests and build |
| `tools/discovery/` | Google API discovery documents the server is built against |

## Develop

```bash
cd server
npm ci
npm run typecheck && npm test && npm run build
```

`npm run build` writes the bundle to `plugins/play-console-insights/server/dist/` and fails if any file reaches 256 KiB, the directory's per-file limit. Commit the rebuilt bundle with the source change.

## Security and privacy

See [SECURITY.md](SECURITY.md) and [PRIVACY.md](plugins/play-console-insights/PRIVACY.md).

## License

MIT
