# Actually Free Health Data — isolated latency pilot

**Goal:** measure whether HealthKit workout delivery reaches VANT in seconds, without opening another app or changing the existing HealthySync integration.

**Architecture:** A temporary, authenticated Staging-only webhook receives the provider's documented open-health-export/v1 JSON. A strict workout adapter reuses VANT's existing HealthKit normalization. A short-lived in-memory pilot stores only test receipts and selected workout summary; it never writes the permanent HealthSync tables, activates readiness or shares routes. The existing HealthSync account sheet provides recoverable temporary credentials and starts/polls the observation. All setup remains independent from the official onboarding.

**Stack:** Node ESM, existing API auth/CSRF/HTTPS/rate-limit, React, existing Staging.

## Source audit (read-only)
- Upstream: https://github.com/elijahmurray/actually-free-health-data/tree/806e02c849422c9c38356dcee22c056af158e7fc (MIT; App Store Mexico: iOS 17+, free, optional tips).
- HealthKitSource.swift requests read only, workoutType, one observer per selected type with .immediate. Background Delivery entitlement present. App.swift initializes observers before launch finishes. SyncCoordinator coalesces concurrent callbacks and retries a pending run; hourly BGAppRefreshTask is fallback. .immediate remains best effort, not a latency guarantee.
- Webhook.swift sends JSON to configured URL with custom headers; credentials in device-only Keychain after first unlock, anchors saved after successful delivery, retries exponential backoff. Source scan found no analytics SDK, no developer health-data endpoint. App Store binary was not reverse-engineered; repo source is evidence, not a binary attestation.
- Risk: app permits HTTP destinations; pilot requires exact direct HTTPS host and no redirects. It ignores background-delivery registration errors; verify physical iOS callbacks. Locked phone/force quit may delay delivery. Do not select preset Agent Office; choose custom webhook. GPS off. First-sync date limited to today and actual destination only workouts. Do not share tokens/screenshots of tokens.
- Payload schema: workouts id UUID, type, start, end, durationMin, activeKcal/distanceKm/avgHr/maxHr/source, optional route. No device ID, timezone or export ID; pilot binds device/zone at issuance and derives export ID deterministically. Send test is empty test:true; must never count as a workout. Sleep/metrics not in first phase.
- Preserve healthkit UUID canonical IDs, units and absence semantics. Never insert into existing health tables yet because cross-provider de-duplication, source fidelity, deletion and richer metric reconciliation require separate review.

## Implementation
- [ ] Red: test exact provider fixture, conversion, invalid version, malformed and oversized arrays, out-of-scope data/routes, empty test, invalid dates, distinct/canonical IDs.
- [ ] Green: pure adapter using normalizeBatch, plus temp pilot receiver with per-session token, strict HTTPS/Staging scope, no cookie auth on ingest, 45-minute TTL, owner rate limits, re-auth after read; no storage in history or logs.
- [ ] Red/green: connection test and real workout observation, stale/backfill exclusions, duplicates, expiration, cross-account isolation, session revocation, explicit cancel, production disabled. 
- [ ] UI: show temporary credential, exact URL, workout-only settings and observe/poll controls, message on completion, explicit revoke; ES/EN. Existing shortcut untouched.
- [ ] QA: focused tests + release CI; staging only if verified, no production.
- [ ] Phone: compare 3+ fresh workouts, end→server, no app switch; test vendor-specific Apple Health write timing. Pilot result is not a promise of instant delivery.

## Internal Staging-only HTTP contract (not public API)
- POST /api/healthsync/actually-pilot/start: authenticated own account + consent:true, zone IANA; returns temporary Bearer token and HTTPS upload URL; 45-minute lifetime; new token revokes old.
- POST /api/healthsync/actually-pilot/credentials: authenticated and same-origin; recovers the same unexpired owner-bound token after app remount without persistent browser storage. No token in status polling.
- POST /api/healthsync/actually-pilot/upload: scoped token only, 256 KiB cap, max 500 records, no route, metrics or sleep; 200 for empty Send test and accepted workout-only payload. No permanent history write.
- POST /api/healthsync/actually-pilot/observe: authenticated start of 5-minute observation.
- GET /api/healthsync/actually-pilot/status: authenticated private status, first receipt end→server, duration and selected statistics, count of unique newly received workouts. Test payloads, historical data, duplicates, and results outside the window cannot count.
- POST /api/healthsync/actually-pilot/stop: revoke and erase immediately; account erasure also clears. Server restart discards all pilots. No production routes.
