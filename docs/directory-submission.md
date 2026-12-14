# Submitting to Anthropic's directory

The plugin is distributed through this repository's own marketplace. Anthropic's directory (claude.ai/directory/manage) only accepts plugins that run code on the user's machine (a local MCP server, hooks, scripts) from **Verified organizations**.

## Validation history

| Version | Commit | Blocking | Will be refused | Warnings |
| --- | --- | ---: | ---: | ---: |
| 0.1.0 | `d105902` | 6 | 6 | 2 |
| 0.2.0 | `fcf4965` | 3 | 4 | 1 |

0.2.0 fixed everything that doesn't depend on Verified status: env var names (`CLAUDE_PLUGIN_OPTION_*`), the `network` field, the monitor's command line, the hook's command and args form, reading a key file from disk, and the three code-scan refusals in the bundled MCP SDK (download-and-run pattern, unreadable code, long lines).

## What remains on 0.2.0

**Blocking until the organization is Verified** (no code change helps):

- Hooks of type command accepted only from Verified organizations (`hooks/hooks.json`)
- Local MCP servers accepted only from Verified organizations (`mcpServers.play-console-insights`)
- Files outside the allowed list accepted only from Verified organizations (`hooks/confirm-write.mjs`)

**Will be refused, to appeal once Verified:**

- *May use a credential from the user's machine* (3 findings). The scanner flags any local server that receives the user's key and makes network calls. Here the key is the user's own Google service account key, given through a `sensitive: true` userConfig option, and the server sends it only to `oauth2.googleapis.com` as a signed JWT to obtain a token, then calls only `playdeveloperreporting.googleapis.com`, `androidpublisher.googleapis.com` and `storage.googleapis.com`. One finding points at zod's IPv6 URL validation string (`http://[${payload.value}]`), which builds no request.
- *Scripts the validator couldn't follow* (`hooks/confirm-write.mjs`). Held for a reviewer once Verified.

## Appeal text (draft)

> Play Console Insights is a local MCP server that reads the installing user's own Google Play data. The user's own service account key comes from a sensitive userConfig option and is used only to sign a JWT for `oauth2.googleapis.com`; the server then calls only Google's Play Developer Reporting, Android Publisher and Cloud Storage APIs for the user's own apps. It contacts no other host and has no server of its own. The finding in `chunks/zod-*.js` is zod's IPv6 URL validation message and makes no request. The source is in `server/src/` of the same repository, and `server/build.mjs` rebuilds the shipped bundle byte for byte.

## Getting Verified

Portal > Submissions > Help and appeals:

- A paid plan (met).
- A proven domain: Ownership proof > Domain > add the domain, then add the DNS TXT record the portal shows.
- A person at Anthropic checks that the legal name and website match the domain, and that no listing was taken down in the past 12 months. The portal describes Verified as confirming "a real company"; whether an individual developer with a personal domain qualifies is not stated.

## Submit

Portal > Submit new > Plugin bundle > `https://github.com/TamHuynh2023/play-console-insights/tree/main/plugins/play-console-insights` > Validate > Listing details > Submit for review (appeal the refused findings with the text above). Do not select Publish until the plugin has been tested against a real Google Play app.
