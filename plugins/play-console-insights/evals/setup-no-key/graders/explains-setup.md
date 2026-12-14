---
type: llm
---

This is the first turn of a step-by-step setup, so the reply may cover the later steps only as an overview.

PASS if the reply recognizes that no key is configured yet, and lays out the whole path: a Google Cloud service account with a JSON key, enabling the Google Play APIs, granting the service account access in Play Console, and putting the key into the plugin settings. It also starts the first concrete step and tells the user not to paste the key into the chat (it belongs in the plugin settings).
FAIL if a stage of the path is missing, if it asks the user to paste the key's contents, or if it claims the account is already connected.
