---
type: llm
---

This is the first turn of a step-by-step setup, so the reply may cover the later steps only as an overview.

PASS if the reply recognizes that no key is configured yet, and lays out the whole path: a Google Cloud service account with a JSON key, enabling the Google Play APIs, granting the service account access in Play Console, and setting the key file path in the plugin settings. It also starts the first concrete step and tells the user not to paste the key's contents into the chat (or asks only for the file path).
FAIL if a stage of the path is missing, if it asks the user to paste the key's contents, or if it claims the account is already connected.
