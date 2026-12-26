# VANT Profile Setup — Staging validation, 22 December 2026

Status: technical QA and independent review passed, deployed exclusively to Staging; physical Owner acceptance pending. No merges or production deployment.

- Approved base: b142bef38553f50775a5c1c372c45da5b2d0950b (Adaptive Status 2.0 closeout).
- Isolated branch: codex/vant-profile-setup-qa.
- Reviewed and deployed SHA: `54a91ef451f76d14ff911f18ae56c4b0c0b6aed0`.
- Independent reviewer: GPT-6.2 Sol Medium, turn `01a29c8a-27f2-7302-8bb4-bde096fb0347`, APTO para Staging, no new P0/P1/P2. First and second findings and fixes documented in PLAN.md.
- API Staging deployment: `75af68b5-b2c8-476d-a274-8f91089c44f2`; Web: `7a0c0e99-60f1-4df1-b2ac-31d16f6879d8`. Both exact SHA, SUCCESS; /api/health and /api/config verified, avatar capability and bundled Profile Setup CSS verified.
- Staging isolated; existing resources and included credit, no new infrastructure, spending limits or plans modified. Production Web/API unchanged at `ca655285382e810a1927c6b48067e5d96e88cc28`.
- `VANT_PROFILE_SETUP=1` set only in Staging API. Adaptive Status allowlist preserved. Production flag absent.
- Live read-only synthetic sign-in checks: Free pending, Premium pending, EDA pending, Owner excluded, Coach excluded. All passed; no profile setup was consumed or real data touched. Fresh authenticated Chrome session (390×844) also auto-opened the actual deployed name dialog at step 1, with no simultaneous Morning Assessment; session logged out without completing.

## Test evidence
- 8/8 directed API tests: validation, roles and account isolation, verified photo, concurrent completed intent, interrupted intent discard, GC pins and newer edits. Workout records and grants preserved.
- 35/35 media receive/GC/avatar regression tests. Red reproduction of the two recovery issues followed by green.
- 44 directed frontend tests on final unchanged frontend correction, and successful build (14.07 s); prior targeted 87-test pass. Chrome synthetic fixture: 18 layouts (390×844, 320×568, 1080×800, light/dark, three steps), crop and preview. Physical keyboard/gallery/PWA are not claimed as passed.
- Profile UI reuses the Morning Assessment header, progress, colors, transition and safe areas. Photo remains optional and uses existing private upload and avatar revision system. No full-document state push initiated by the onboarding.

## Owner protocol
1. Open https://vant-stg-web-vant-002-staging.up.railway.app/ with connection. Use a synthetic athlete account not yet completed. Sign out and reopen installed PWA if cached.
2. Name step appears automatically. Blank cannot continue; 10 characters accepted, longer input limited. Back/close cannot omit name.
3. Photo: choose a synthetic image, crop, preview and Continue. On another synthetic account use Skip for now. Existing photo remains unless explicitly changed.
4. Complete. Confirm the success screen and Enter VANT. Close/reopen; the flow must not repeat. Sign in to another device with same account and verify preferred name and photo. Verify Free, Premium and EDA; owner/coach excluded.
5. Verify dark/light, keyboard, Android/iOS PWA and offline transition while an active workout is preserved. Morning Assessment can appear after profile setup when eligible; never both at once.
6. If an upload is interrupted, reopen with connection and explicitly resume or discard pending photo. Never use real athlete data to test.

## Rollback (Staging only)
Disable the feature flag first using the current API, and resolve or safely preserve any in-progress synthetic photo intents before rolling API back (older code does not pin them). Rollback candidates confirmed available: Web `832de7f6-e5df-49a8-990e-7d67a6b9b8f9` / `7564d29ae897397918962d04ee07e3bb5ada71eb`; API `453a2159-8619-4a06-bfd8-9177c0edf64e` / `f17dc24d378c65376278a4d818f3da1bc471acc0`. No schema migration; preserve identity/user files. Do not touch production, pilot or Public Launch.

## Owner acceptance and wearable ring alignment — 2026-12-22

Rodrigo physically tested Profile Setup and reported "todo bien". He identified a separate visual regression in the wearable Morning Assessment: the 94% readiness ring was left aligned. The shared card's three-column grid could override the single-column preview due to equal selector specificity. The fix is confined to MorningCheckin.css and explicitly scopes the preview's grid and ring styling to its card. No calculation, API, storage, profile flow, or ordinary three-ring card logic changed.

Evidence: regression failed before the fix with three computed columns; after the fix 24/24 targeted MorningCheckin/ProfileSetup tests passed and the production frontend build succeeded. Chrome verified the actual compiled CSS with the real card renderer at 280, 350 and 400 px content widths in both themes: zero horizontal deviation for ring and label, 94% unchanged, ordinary card retains three columns. Owner authorized direct Staging Web deployment only; retain existing Staging API and production deployments. Physical confirmation of corrected ring remains pending.

Deployment verified: Web Staging `bab2b75206b30e629570588be33a80c0f1dba22f`, deployment `f99ee8c0-7616-4263-96ad-82ba0c813acf`, SUCCESS; expected compiled CSS served via HTTPS, API health/config healthy, prior Web rollback available. Staging API remained `54a91ef451f76d14ff911f18ae56c4b0c0b6aed0`; production Web and API unchanged. No flags or billing settings changed.

## Home card spacing — 2026-12-25

Owner reported that VANT Status and the weekly calendar touched. Reproduced against the currently deployed Staging Web in a synthetic Premium session at 390 × 844, light and dark: Status→calendar 0 CSS px, calendar→Health and recovery 12 CSS px. The VANT Status mounts inside its own wrapper without the shared card margin. The existing 12 px spacing now applies to the explicit Home Status wrapper class only; Morning Assessment preview is unaffected. A browser regression probe with the equivalent wrapper margin measured 12 px / 12 px in both themes. The initial selector using :has was absent from the compiled CSS, so the final candidate uses an explicit class instead. No API, flags, data or training behavior modified.

Final candidate: 46/46 targeted tests passed (Home, ReadinessCard and MorningCheckin); frontend build passed; compiled CSS and Home component class verified.

Deployment verified: Web Staging `75e3d0c9427cc38359e87e589d17998cebe03845`, deployment `be3a1efb-b086-462a-938f-07fcf5747225`, SUCCESS; API `54a91ef4` and both production services unchanged. Previous Web rollback available. Real deployed synthetic Premium browser measured Status→calendar and calendar→Health and recovery = exactly 12 CSS px in both themes at 320, 390 and 430 px (6/6 checks). Physical iPhone visual confirmation remains optional. No merge or production deployment.

## Home VANT Status — ring hierarchy (2026-12-25)

Owner approved 1:1.4:1 diameter proportions. Use the existing Home wrapper for the three-ring layout (including the assigned athlete Home); maintain horizontal center alignment and a common label row, a responsive maximum width, current solid ring colors, values and metric calculations. Single-ring and final Morning Assessment cards remain unchanged. Synthetic Premium live browser baseline 1.000×; candidate CSS probe at 320, 390, 430 and 640 px in light and dark measured 1.3996–1.4002×, center alignment within 0.02 CSS px and label alignment within 0.05 px. At 390 px ring diameters: 90.58 / 126.83 / 90.58 CSS px before the SVG inset. No backend, data or flags changed.

Targeted regression suite 38/38 passed; build passed and compiled ratio CSS verified.

Deployment verified: Web Staging `bb0568b34f9081f22f743e585cb75558ea9dfa95`, deployment `577519f5-5033-4275-bf20-3b10547ed8b3` SUCCESS. Real deployed Premium synthetic browser passed all eight viewport/theme checks (1.3996–1.4002×, centers within 0.02 px and labels within 0.05 px). API and both production SHA/deployment IDs unchanged; previous Web rollback retained. Assigned Home uses the same layout class; no active linked EDA session was changed to force a visual check. No merge or production deployment.
