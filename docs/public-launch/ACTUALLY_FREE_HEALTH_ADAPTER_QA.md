# Actually Free Health Data – permanent workout adapter (QA)

**Scope:** Apple Health workout summaries only; this does not replace HealthySync for recovery/sleep or create a native application. Tested locally with synthetic accounts and no production or Staging connection. Do not enable until deployment gates below are closed.

## Why a fallback is necessary

On the physical Staging device, the isolated pilot had two automatic deliveries at 3.2 s and 4.2 s and one at 108.6 s (the last was confirmed after reopening Actually). This validates fast transport, **not** a guaranteed instantaneous delivery. iOS controls background wakeups, and third-party wearable apps may themselves delay writing to Apple Health. Test with locked phone, longer separation between workouts, non-Apple wearables and battery-saving states before advertising the feature. Never force the athlete to wait to save or pretend an absent measurement is zero.

## Environment and storage

- `VANT_ACTUALLY_HEALTHSYNC=1` opts in on approved QA only. Absent/false means no credentials, no upload, no UI config flag. Independently requires existing `VANT_HEALTHSYNC=1`, HTTPS and a 32-byte (64-hex) protected storage key.
- Uses the existing encrypted `healthsync.sqlite` store; additive `CREATE TABLE IF NOT EXISTS actually_connections`, with no destructive migration. Each account has one independent durable grant/device. Its digest and random nonce are stored; the actual Bearer value is deterministically derived using an HMAC domain distinct from the health encryption context. Keys survive API restarts when the storage key is unchanged; never put authorization values in logs, URLs, localStorage or status polling. Keep the storage key stable and backed up. If it must be rotated, existing encrypted records require controlled key migration and Actually credentials must be rotated. A changed key invalidates old grants immediately; the owner must explicitly reconnect, and the API will never return a reconstructed credential whose digest differs from the stored grant.
- HealthySync and Actually grants are independent; a revoked, rotated, disabled-account, expired-benefit or changed-session-version credential cannot upload. HTTPS transport protection, CSRF protection on authenticated writes, scoped Bearer exemption on upload and rate limits reuse the existing health ingress.
- The API accepts only `open-health-export/v1` / Actually payload, workouts plus workout deletion records; GPS routes, metrics and sleep are refused. Use Workout data only, GPS off. Source labels are sanitized. Existing encrypted canonical record identity `(owner, kind, SHA256("healthkit:"+lowercase UUID))` is shared between providers. First provider retains record ownership. A later cross-provider upload of that UUID counts as a duplicate, cannot overwrite richer original data or delete a record owned by the other provider; different UUIDs from external sources are not guessed to be the same workout. The same-provider retry/correction/deletion continues to use existing ingestion logic. HealthySync consent/verification and batch receipts remain independent of Actually. A valid duplicate may verify Actually’s read without changing canonical history.
- Disconnect invalidates the grant and retains canonical imported history. The existing explicit `DELETE /api/healthsync` erases all imported Apple Health history and both grants (including linked records). Account deletion also erases both. This is **not** a per-provider delete. No separate raw provider payload or GPS stored. A partially configured grant can be revoked via Manage connection at any subsequent guide step; confirmation revokes Actually only and leaves imported workouts intact. No new destructive UI action was added. Before public availability, provide a clearly labeled, owner-scoped privacy path for Actually-only users (also after the feature flag/benefit ends) and decide how safe provider-specific erasure handles first-provider canonical records and shared duplicates. Do not conflate revocation with the existing all-Apple-Health delete or remove HealthySync sleep/recovery implicitly.

## API contract (signed-in unless specified)

Existing `GET /api/config` returns `actually_healthsync:true` only when enabled and eligible.

| Method + path | Body / response |
| --- | --- |
| POST /api/healthsync/actually/connect | `{consent:true,zone:"America/Mexico_City"}` → 201 `{token,url}`. Explicit consent required. Repeating rotates and resets verification, not workout history. |
| POST /api/healthsync/actually/credentials | Authenticated owner only, no body → 200 same `{token,url}` across app switches/restarts; 404 if inactive. This is for resumable setup, **not** polling. |
| GET /api/healthsync/actually/status | `{connected,verifiedAt,lastSync,lastData,testVerifiedAt}`; times epoch milliseconds or null. Real workout receipt verifies `verifiedAt`; successful empty "Send test" verifies only `testVerifiedAt`. No token or personal identifiers. |
| POST /api/healthsync/actually/disconnect | `{ok:true}` revokes; accessible for history/privacy when benefit ends or the flag is off. |
| POST /api/healthsync/actually/upload | Native POST with `Authorization: Bearer <token>`, JSON provider request; 200 `{ok:true,test:boolean,received,duplicates,deleted}`; 401 invalid/revoked, 422 out of scope/schema, 429 rate-limited, 404 disabled. The URL supplied by VANT is already complete. Do not append paths or put token in URL. |
| GET /api/healthsync?status=1 | Existing HealthySync status unchanged except optional `actuallyConnected` + `actuallyVerifiedAt` while feature enabled. |
| GET /api/healthsync/workouts?from=YYYY-MM-DD&through=YYYY-MM-DD | Existing canonical workout query: records from both providers with stable ID, duration, HR/calories/distance when present; `integrationProvider:'actually'` for Actually-owned workouts, otherwise `healthysync`. Can use existing explicit completed workout link. |

All routes handling health history/credentials require HTTPS and use no-store. Test payload is empty (`test:true`); real data, not merely HTTP 200, is needed to verify the permission. Validate exact status in UI, guide the user to **About → Data types → Save → Allow Apple Health**, **Destinations → Webhook**, enter URL and Authorization header, Enabled, workouts only, date, Send test and Save. **Do not** auto-enable advanced, sleep or GPS.

## Rollout / rollback gates

1. Run local API, UI and existing Staging QA; confirm migration against a synthetic legacy volume and backup/restore before enabling.
2. Merge no work from unrelated branches, inspect Git diff, CI and end-to-end physical tests before an approved Staging flag; no production deploy from this branch.
3. Verify complete native request and late Studio hydration against independent device/account and real non-Apple wearable. Verify data always arrives even after lock/background/resume; quantify latency and provide a nonblocking fallback (open Actually manually if user chooses).
4. Disable feature flag for rollback; preserve additive schema, retained data and independently revoke existing grants if necessary. A pre-adapter binary can still read the shared history but labels records as HealthySync and does not know the Actually grant table, so **do not roll back to an older binary with retained grants** without a migration/deletion plan. Snapshot restore must also rotate any restored grant and preserve revocations. Do not manually drop tables or manipulate real health data.
5. User only approved QA parallel work. No change to Railway or production.
