# Welcome Experience (VANT-009 follow-up)

Base: unified Account UI. No changes to profile photos, icons, navigation, streak, or dates.

- Catalog v2: exactly 100 approved Spanish (Mexico) sentences, with original word order, punctuation and name position. Prefer the saved display name, with a bounded legacy fallback.
- Daily choice: first valid assignment on the server wins; reload, navigation, and changes in the training context do not rotate it. Explicit rest takes precedence; return messages require a recorded gap of at least 14 days. Dates are local civil dates. Two devices in different time zones may be on different dates.
- Offline: reuse the user's cached choice. On a cold offline opening, persist a neutral provisional result; if another device already confirmed a different greeting, the offline device keeps what it showed that day without replacing the server choice. A cold offline device cannot know a remote choice.
- Migration: v2 uses a separate history stored alongside the old one. Only the old greeting cache key is removed in the client. Existing account deletion removes both versions.

## Narrow-screen acceptance gate

Chromium sizing sweep using the existing header geometry, 320 CSS px, 215 px available with a three-digit streak, 14 px floor: 3/100 phrases overflow with Roy, 36/100 with AlexandraG, 83/100 with WWWWWWWWWW. Current draft preserves existing overflow behavior; it does **not** meet the no-truncation acceptance criterion. No editorial change. Recommended decision: restrict daily selection to unchanged, eligible phrases whose widest required layout fits the smallest supported viewport, with deterministic eligibility across devices. Alternative: allow two lines only on overflow. Do not deploy until the decision and revalidation.

Physical iPhone after deploying the accepted candidate to Staging: open Home in portrait with short and 10-character names in light/dark mode; verify greeting, free streak and no gear/date. Reload, navigate and reopen offline with warmed cache; verify the same phrase. Confirm on another connected device with the same account/civil date.

## Rollback

Build and deploy a Staging revision that excludes this PR while retaining any independently approved profile changes, or use the known baseline if both changes need reverting. Restore paired web/API versions. Legacy files are retained; no DB mutation or data migration is required.
