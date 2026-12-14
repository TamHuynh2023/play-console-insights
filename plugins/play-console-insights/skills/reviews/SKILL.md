---
description: Analyze Google Play user reviews - rating mix, recurring themes and bugs, sentiment by app version and language, and draft replies to the reviews that need one. Use when the user asks what users are saying, why the rating dropped, to summarize or triage reviews, or to help reply to reviews.
---

# Reviews

Turn recent reviews into themes the team can act on, and draft replies the user approves one by one.

Google Play's API returns only reviews from about the last 7 days, plus older reviews that were edited recently. Say so when the user asks about a longer period, and suggest the `report` skill for rating trends over months.

## Steps

1. `reviews_summary` for the app: star distribution, average, counts by version and language, unanswered count.
2. `reviews_list` for the full texts. Ask for `translationLanguage` in the user's language when reviews are in several languages.
3. Group the reviews into themes, such as a crash on launch, login problems, a missing feature, praise or pricing. For each theme give its count, average stars, the versions involved and one short representative quote (under 20 words).
4. Link bug themes to stability data where they match: `vitals_top_issues` for the same versions.

## Report

```
**<App>, last 7 days**: <n> reviews, average <x.x ★> (<distribution>), <n> unanswered

| Theme | Reviews | Avg ★ | Versions | Example |
```

Then: what changed compared with the previous version, and the top 3 actions.

## Replies

1. Draft replies only for the reviews the user picks, or by default for unanswered 1 to 3 star reviews (at most 10).
2. Each reply is under 350 characters (Google's limit), in the reviewer's language, specific to what they wrote, with no promises about dates and no personal data.
3. Show every draft and post nothing until the user approves it. Posting needs write actions enabled. Post one at a time with `review_reply`; Claude Code asks the user to confirm each one.
