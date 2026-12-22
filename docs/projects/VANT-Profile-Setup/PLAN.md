# VANT Profile Setup — Implementation Plan
> **For agentic workers:** Use superpowers:executing-plans, TDD and an independent final Codex review.
**Goal:** Once per athlete account, confirm a required 1–10 character preferred name and optionally add a photo.
**Architecture:** Build on b142bef3 (accepted Status 2.0 QA). Reuse existing preferred name, private media store, avatar crop, state revision/merge and Morning Assessment styling. Backend returns a server-authoritative pending indicator only on the enabled managed athlete cohort. No new storage or provider.
**Spec:** Owner-approved HTML VANT_Profile_Setup.html and approval 22 Dec 2026. Three screens: name, optional picture, success. Existing valid name/photo prefilled/preserved. Do not interrupt an active workout, access onboarding, or overlay Morning Assessment. No production, public launch or extra charges.
## Constraints and verification
- Default-off server flag VANT_PROFILE_SETUP, enabled only in Staging. Account/session-bound write; no coach/owner or revoked-account bypass.
- Name normalized using existing rules, 1–10 Unicode code points. Persistent completion marker in users DB, not in local storage. Repeated completion is idempotent and never overwrites an existing completed profile.
- Photo goes through existing verified avatar uploader, bounded 32 KiB/256px and private per-user storage. Do not change grants. New photo must be verified on server before completion; optional skip preserves existing picture.
- Only show success on server confirmation. Failure retains input and permits retry; active session and offline access are not interrupted.
- Native dialogue uses existing MorningCheckin layout, progress, transition and safe-area CSS. Localized copy, keyboard and reduced motion; no dismissal on Escape.
## Tasks
- [ ] API tests in server-password.test.js and server-avatar.test.js: default-off, managed athlete access, valid/invalid names, wrong account, no repeat, persisted DB, verified fresh photo and isolation. Implement guarded endpoint and publicUser field; update OpenAPI.
- [ ] UI tests ProfileSetup.test.jsx: validation, explicit skip photo, save retry, back, completion and gating; inline existing crop with callback. Mount gate in App.jsx and preserve independent Morning Assessment, Smart Sync and tour priority.
- [ ] Run directed frontend/API regression tests, build, verify git diff; inspect visual layout at mobile and desktop sizes if feasible.
- [ ] Independent Codex review exact SHA before deployment to existing Staging only. Confirm web/API SHAs, isolation, rollback, budget. Record evidence and user protocol; no merge.

## Independent review 1 — NO APTO (54fa26f9)
P1: no full-document PUT from this flow (account switch risk). P1: photo must not be applied by a losing concurrent device or silently retained after a failed completion/skip. P2: retain the draft during disconnected pauses. Correction: verified upload is unreferenced until account-bound server commit. A durable pending intent before the server's avatar-only state write makes interrupted writes resumable; only explicit Resume may complete a previously persisted selection. No client state push. Keep the component mounted and suspend the dialog when offline or a workout is active.

## Independent review 2 — NO APTO (36263965)
P1: pending previous photo could become unreferenced and be removed by media sweep before discard. P2: hash-only ownership could revert a user's newer re-selection of the same file. Correction: server-owned per-account recovery pins for both hashes during the durable intent (not exposed in export); persist exact avatar edit stamp before state write and require matching stamp plus metadata before undo. If a previous file is missing unexpectedly, refuse rather than claim successful restoration. Remove pins after the intent completes; regular GC then applies.
