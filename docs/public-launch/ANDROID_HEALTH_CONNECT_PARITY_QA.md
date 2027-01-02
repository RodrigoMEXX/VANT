# Android Health Connect — parity candidate (Staging only)

The QA native reader previously displayed temporary exercise and sleep rows independent of the canonical VANT health history. Android now has its own authenticated, explicit account import grant. The service is available only for the exact Staging origin; by default only the dedicated Android Premium QA account can activate it. `VANT_ANDROID_HEALTH_CONNECT=1` is an explicit Staging rollout toggle. It does not enable production.

- GET /api/healthsync/android/status: owner's current grant/consent and last import.
- POST /api/healthsync/android/connect: consent=true, source=garmin, scopes sleep/exercise, history, metrics, recovery and IANA zone. The grant is scoped to the current account/session version. No bearer upload credential is issued; use the authenticated VANT session.
- POST /api/healthsync/android/upload: grant + bounded workout, sleep and optional vitals arrays. Only Garmin source; history max 30 days; exercise metrics and HRV/RHR require separate consent. IDs are namespaced and encrypted under the existing health store. No write to Health Connect. No fabricated laps or GPS.
- POST /api/healthsync/android/disconnect: revoke future uploads/readiness input without deleting existing owner history. The existing owner health-data deletion removes Android too.

The app sends actual sleep stages; awake and unknown intervals are excluded from sleep scores. Android RMSSD is not labelled Apple SDNN. Existing readiness, workouts, recovery and Studio paths use the shared records. A stored local consent binding contains owner and grant only, no health measurements. On restart it verifies against the current signed-in account and current permissions.

Acceptance requires real-device tests: consent, history on reopen, revocation, sleep phases versus Garmin, morning assessment and readiness, exercise metrics, manual workout linkage and post-workout Studio, logout/switch account, automatic update, unavailable/missing metrics, and iOS regression. A Garmin workout may lack individual metrics or phases; no fabricated values. Native foreground/resume sync still depends on Garmin writing to Health Connect and does not promise OS background delivery. Production release and expanded manufacturer coverage are separate gates.
