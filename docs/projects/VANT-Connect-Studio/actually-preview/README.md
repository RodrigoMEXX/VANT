# Actually / VANT Connect — prototype (local QA only)

Open `actually-guide.html` directly in Safari or Chrome. The file is self-contained, uses no external calls, stores only the guide position and language, and has no production access. The phone illustrations are intentionally inert; only VANT's bottom navigation, language, copy utility buttons, and explicitly labelled demo receipt controls react.

## Content
Ten steps: install, select Workouts, authorize Health, create Webhook, configure URL, add one Authorization/Bearer header, test HTTP endpoint, save Workouts-only destination using today's history, inspect Sync log, verify actual receipt in VANT. Includes Spanish and English text and fixed footer with safe-area accommodation. Demo assets never copy real credentials. Native illustrations retain the complete phone shape; labels and forms are illustrative, not screenshots, and may differ by Actually/iOS version (especially HealthKit permissions). The illustrations are in English because the reference iPhone is configured in English.

### Evidence / asset
- Actually official open-source repository: https://github.com/elijahmurray/actually-free-health-data (pinned review commit `806e02c849422c9c38356dcee22c056af158e7fc`); app icon is resized and embedded from the official repository, retaining appearance. MIT license notice below.
- Official repo screenshots + SwiftUI controls and user-observed QA navigation served as references; phone renders are HTML/CSS re-creations. The UI is not evidence of a completed production connection.
- Observed pilot import latencies: 3.2s and 4.2s; another arrived after 108.6s. Do not advertise guaranteed immediate background delivery. iOS background work is best effort; users should not force close Actually, and can open it as fallback. Test HTTP 200 confirms the endpoint only, not health permissions or successful workout import.

## Integration gate (future, not implemented in this prototype)
- Availability: `GET /api/config`, feature flag `actually_healthsync`.
- Consent: `POST /api/healthsync/actually/connect` body `{consent:true,zone:"America/Mexico_City"}`, expected 201 with `{token,url}`. Header value is full `Bearer ${token}`.
- Resume: `POST /api/healthsync/actually/credentials` authenticated, same contract. Keep token only in memory; the visible copy field is masked. Never store credentials in localStorage/sessionStorage or logs.
- Verify: GET `/api/healthsync/actually/status`, fields `connected,verifiedAt,lastSync,lastData,testVerifiedAt`. Test receipt distinct from real workout receipt. UI needs real workout import before verified status, with clear retry and waiting states.
- Disconnect: `POST /api/healthsync/actually/disconnect`.
- Feature isolated: no existing Health Sync flow altered. Integration requires backend acceptance tests, real iPhone test, permissions matrix, copied URL/auth header, duplicate suppression, and user approval to promote.

## Verification
Run `node verify-preview.cjs` with Chrome installed, using a new isolated headless profile. Tests exercise the actual HTML entry point: 10 screens, small viewport overflow/footer, illustration inertness, copy buttons, error/success simulation, live language switch, persisted step/language on reload, final restart, and back navigation.
MIT License

Copyright (c) 2026 Elijah Murray

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## QA integration of approved preview (local branch only)

The approved guide is now reachable from **Settings → VANT Connect → Actually** on iPhone, alongside the existing Apple Health/HealthySync connection. No automatic launch and no Android native sync change. The independent server flag `actually_healthsync === true` gates the row and component; the server defaults to disabled. Existing temporary pilot remains separate.

- Implementation: `frontend/src/components/ActuallyConnectWizard.jsx`, `ActuallyConnectWizard.css`, and static inert illustration module `ActuallyGuideVisual.js` (no dynamic user data in HTML).
- Explicit workout-only consent before credential creation. URL and complete Bearer stay in component memory; only masked placeholders enter DOM; clipboard errors provide feedback. Reopen/resume obtains the existing grant, without issuing a new token. Save and exit persists only an owner-scoped numeric step. Confirmed revoke preserves imported history.
- Actual App Store URL: https://apps.apple.com/app/actually-free-health-data/id6847408042. No hypothetical app deep-link or automatic redirect; return manually.
- Verification distinguishes `testVerifiedAt` from a real import (`verifiedAt`, `lastSync`, `lastData`); pending/failure does not show success. Foreground and bounded visible polling checks status, and verified receipt updates the workout view.
- English/Spanish available via VANT locale; native illustration labels remain English (Actually’s App Store listing describes the app as English only).
- HealthySync remains available for recovery/sleep and its existing history/status flows. The separate Actually adapter is workout-only; no routes/sleep or automatic Android export was introduced.

Focused regression (60 tests, four files) and local Chrome mobile visual QA (EN 375×667, ES 390×844, ten steps each, fixed footer/no overflow with synthetic API fixtures) passed; production build completed locally. Actual receipt import remains subject to iOS scheduling and requires end-to-end device QA with the flagged backend before promotion.

## Native UI fidelity refinement (2026-12-30)

Rodrigo supplied a real iPhone Webhook editor capture in light appearance: gray sheet backdrop, rounded cancellation/save controls and grouped settings, Batch size: 500 with +/- stepper, stacked header name/value, Add header, Keychain footer, Send test with explanatory footer. The live guard exposed status only and its socket was unavailable; no native control or additional device screenshots were performed. Reconstructed the remaining screens from the pinned SwiftUI `OnboardingView`, `DestinationsView`, `RootView`, `SyncView`, `AboutView`, and `HealthType` definitions. Notably Sync log is a section under Sync, not a tab, and the Add section has Webhook, Agent Office, and Files / iCloud Drive. New connection title is New webhook; the supplied image is the existing Webhook editor. HealthKit's system authorization prompt is illustrative and varies by iOS. All credentials are masked; all native controls are inert; the real test state comes from VANT's existing status endpoint. Optional sleep is rendered enabled only after existing consent, and its date starts yesterday. No real data was added, no token changed. No claim of pixel-perfect certification on physical device. Upstream MIT attribution above remains intact.

### Physical device mapping (2026-12-30, Actually 1.0.0 build 2)

Supervised USB inspection of the user's iPhone confirmed all four main tabs. Captures remain local and private rather than committed to the repository; no credentials or raw health records were inspected or exported, no destination was saved or edited, no manual sync or live test was sent, and the temporary new webhook draft was cancelled.

- **Destinations:** large native heading; existing destination card shows status dot and selected types; Add list uses red glyphs and circular plus. The empty-state introduction remains source-based.
- **New webhook:** rounded modal, Cancel/Save, default name Webhook, Enabled on, empty URL example, 500 batch size, prefilled Authorization and Bearer. Replace the existing value instead of adding a duplicate header. Scroll for Send test, Send and Send history from. The Send list only includes globally selected types. The draft initially used a prior date; the guide asks users to explicitly select today (or yesterday for separately consented sleep).
- **Sync:** native app icon, Last sync summary, red Sync now, destination status, explanation of iOS throttling, and Sync log rows. No fictitious import success in the VANT state.
- **About:** app identity, Your data → Data types and Health permissions, privacy. The actual Data types modal lists nine types; Workouts and Sleep were selected on the test device. Global selection precedes webhook setup. The route switch below the list is confirmed in the source, not separately photographed.
- **Export:** range selector, JSON/CSV segment, selected data types, Export now share sheet. Export is not needed for VANT's webhook flow and was not executed.
- All four tabs use a floating iOS tab bar with a red selected icon and rounded gray selection. Illustrations now follow this structure and the real light modal. The first-launch native wizard and iOS Health authorization remain source-based illustrations because this installed app was already configured; no settings reset was performed.

This evidence corrects the guide's existing-header instruction and global Data types sheet. All controls shown inside phone illustrations remain inert, with VANT's genuine actions outside.

### Premium revision after the iPhone review (30 Dec 2026)
The guide adopts the existing approved HealthSync shell, five animated progress phases, directional motion, top close button, fixed navigation, and masked copy cards above the step illustration. Native excerpts are full-width and highlight only the specific control (URL or the Bearer value, never the entire Authorization header). Authorization is prefilled; there is no header-name copy action. The copied Bearer remains complete and private. The actual sync confirmation remains sourced from VANT, not the simulated controls. No changes to HealthSync's guide, connection credentials, ingestion, or permissions. Regression: 71 tests; 20 rendered synthetic screens (375×812 light EN and 375×667 dark ES), fixed footer, no vertical or horizontal overflow, no synthetic secret in the DOM. Managed ES/EN and build pass.
