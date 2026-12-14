# Submitting to Anthropic's directory

Status on 2026-12-14: validation on `main @ d105902` in the developer portal (claude.ai/directory/manage) reported 6 blocking findings, 6 that would be refused, and 2 warnings. Most come from one rule: only **Verified organizations** may ship local MCP servers, command hooks, monitors and script files. Until then the plugin is distributed through this repository's own marketplace.

## 1. Get Verified

Verified means Anthropic knows the organization is a real company. The portal (Submissions > Help and appeals) lists the requirements:

- A paid plan (met).
- A proven domain: add the DNS TXT record the portal shows (Help and appeals > Ownership proof > Prove a domain) to a domain the organization owns.
- A person at Anthropic checks that the legal name and website match the domain, and that no listing was taken down in the past 12 months.

## 2. Fix the remaining findings

These also apply to a Verified organization.

| Finding (portal wording) | Fix |
| --- | --- |
| Server env sets a variable name outside the directory's list | Rename `PCI_KEY_FILE`, `PCI_GCS_BUCKET`, `PCI_DEFAULT_PACKAGE`, `PCI_ENABLE_WRITES` to `CLAUDE_PLUGIN_OPTION_<KEY>` in `plugin.json` and `server/src/config.ts`. Pass `PCI_DATA_DIR` differently or drop it (the server can fall back to `CLAUDE_PLUGIN_DATA`, which Claude Code exports to MCP processes). |
| Unrecognized field `network` | Remove `network` from `plugin.json` (keep the host list in PRIVACY.md). |
| May use a credential from the user's machine (3 findings) | Take the key as a `sensitive: true` userConfig value (the key JSON itself, stored in Claude Code's credential store) instead of a file path the server reads, and drop the monitor's key-file use. |
| Hook is written as one line | `"command": "node", "args": ["${CLAUDE_PLUGIN_ROOT}/hooks/confirm-write.mjs"]`. |
| Command path can't be followed | The monitor passes `${CLAUDE_PLUGIN_DATA}` on its command line. Read it from the environment inside `monitor.js` instead, or drop the monitor. |
| Code the directory may not be able to read; image or font file the plugin's code could run; download-and-run pattern (all in `server/dist/chunks/mcp-*.js`) | Build without minification (`minify: false`, more chunks to stay under 256 KiB each), and if the patterns come from the MCP SDK or ajv source, appeal with that explanation. |
| Scripts the validator couldn't follow | Held for a reviewer once Verified; no change needed beyond the above. |

## 3. Submit

Portal > Submit new > Plugin bundle > `https://github.com/TamHuynh2023/play-console-insights/tree/main/plugins/play-console-insights` > Validate > fix blocking > Listing details > Submit for review. Do not select Publish until the plugin has been tested against a real Google Play app.
