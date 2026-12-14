# Security

## Reporting a vulnerability

Please report security problems privately through GitHub's [private vulnerability reporting](https://github.com/TamHuynh2023/play-console-insights/security/advisories/new) for this repository, not in a public issue. Include the version, steps to reproduce and the impact. You can expect a first answer within 7 days.

## Design notes

- The plugin reads your service account key from a file path you choose and never logs, prints or uploads it.
- It contacts only the Google API hosts listed in [PRIVACY.md](plugins/play-console-insights/PRIVACY.md).
- The MCP server is a single bundled Node.js program with no install step at runtime and no package downloads.
- Write actions (review replies, rollout changes) are disabled by default and need your confirmation for each call.
- Grant the service account only the Play Console permissions you need. Read-only access is enough for every report.
