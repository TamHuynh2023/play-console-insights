---
description: Set up or troubleshoot Play Console Insights - create the Google Cloud service account, enable the APIs, grant Play Console access, find the reports bucket, and verify the connection. Use when the user installs the plugin, when any play-console-insights tool returns "No service account key configured", a 401 or a 403, or when the user asks how to connect their Google Play account.
---

# Set up Play Console Insights

Walk the user through connecting their own Google Play developer account. Start with a short overview of the whole path so they know what's ahead: (1) a Google Cloud service account with a JSON key, (2) the Google Play Developer Reporting API and the Google Play Android Developer API enabled, (3) the service account's email invited in Play Console > Users and permissions, (4) the key's contents, and optionally the reports bucket, saved in the plugin settings. Then go one step at a time, wait for the user to confirm each step that happens in their browser, and verify at the end with a real call. Never ask the user to paste the key into the chat. The key goes only into the plugin's masked settings field, which Claude Code keeps in its credential store.

## 1. Check what already works

Call the `apps_list` tool.

- It lists apps: the key works. Skip to step 6.
- "No service account key configured": start at step 2.
- 401: the key in the settings is not valid key content, or the key was revoked. Start at step 3 to make a new key.
- 403: the key works but lacks access. Go to steps 4 and 5.

Also check that Node.js 22.13 or later is installed by running `node --version`. If it is older or missing, tell the user to install the current LTS from nodejs.org first, because the plugin's server runs on Node.

## 2. Pick or create a Google Cloud project

In the Google Cloud console, the user picks an existing project or creates one, for example `play-console-insights`. Any project works; it doesn't need billing for these APIs.

## 3. Create the service account and its key

1. In Google Cloud console > IAM & Admin > Service Accounts, create a service account, for example `play-insights-reader`. It needs no Google Cloud roles.
2. Open it > Keys > Add key > Create new key > JSON. The browser downloads a `.json` file.
3. The user keeps that file private and out of any git repository. They will paste its contents into the plugin settings in step 6, then can delete the download.

## 4. Enable the APIs

In the same project, under APIs & Services > Library, enable:

- **Google Play Developer Reporting API** (vitals, anomalies, crash and ANR issues)
- **Google Play Android Developer API** (reviews and releases)

The bucket reports need no extra API.

## 5. Grant access in Play Console

1. In Play Console > Users and permissions > Invite new users, invite the service account's email (it ends in `iam.gserviceaccount.com`).
2. Grant access to the apps to track. For read-only use, grant **View app information and download bulk reports (read-only)** and **View financial data, orders, and cancellation survey responses** (for revenue).
3. Only if the user wants to reply to reviews or change rollouts from Claude, also grant **Reply to reviews** and **Release to production, exclude devices, and use Play App Signing**.

New permissions can take up to 24 hours to apply to the reports bucket.

## 6. Fill in the plugin settings

In Claude Code, run `/plugin`, open Play Console Insights under installed plugins and choose Configure (or run `claude plugin configure play-console-insights@play-console-insights` in a terminal), and set:

- **Service account key**: open the JSON file from step 3 in a text editor, copy all of it, and paste it into this masked field. Base64 of the file also works.
- **Reports bucket**: in Play Console > Download reports > Statistics, choose "Copy Cloud Storage URI". The bucket id is the part after `gs://` and before the next `/`, for example `pubsite_prod_rev_01234567890987654321`.
- **Default app package**: the package to use when none is named, such as `com.example.app`.
- **Enable write actions**: leave off unless the user wants replies and rollout changes from Claude.

Then the user restarts the session, or runs `/reload-plugins`, so the server picks up the settings.

## 7. Verify

1. `apps_list` lists the user's apps.
2. `kpi_query` with `kpis: ["user_perceived_crash_rate"]` for one app returns a table.
3. If a bucket is set, `reports_sync` with `months: 1` downloads files and reports coverage.

Report each check as passed or failed, with the tool's message for a failure and the matching step to revisit.
