# VANT Profile Identity: staging acceptance

No new volume, provider, AI or plan. Account uses the existing crop, camera/gallery chooser, 256/192 px WebP/JPEG canvas export and private per-account media volume. State stores a reference, not bytes. The server can confirm availability only when the profile points to a validated on-disk file. In Account → Edit profile, the existing camera control and photo picker appear above the name field; the crop opens over the editor. Saving a photo updates its local preview without a sync banner or a success toast. Upload retries remain automatic and a local preview is not proof of synchronization. Ordinary uploads and progress-photo authorization are unchanged. Existing private ZIP/export and account-deletion media machinery is reused.

Coach visibility is off for existing and new grants unless the athlete explicitly chooses Profile picture for their active coach in My Trainer. This is not the Progress photos grant. No lead or administrator bypass exists. The endpoint returns only the current avatar, does not accept a media hash, and checks the authenticated account and live direct grant for each read. Coach avatars are held only in memory as object URLs, cleared on offline/hidden/account change/unmount, and rechecked every minute while open. Revocation stops all new reads immediately; a photo already visible can remain until the next recheck. The PWA service worker does not cache API responses.

The server bounds size, verifies JPEG/WebP container/frame headers and permitted metadata-free segments and recomputes SHA-256 before verifying availability or allowing coach retrieval. New purpose-tagged avatar uploads apply the same policy before persistence; general media uploads retain their original capabilities. This is bounded structural validation, not full codec decoding. Legacy files that fail this policy remain owner-media and will not be shared. A stale avatar write cannot undo a newer selection/removal stamp and importing an old personal ZIP preserves the current identity when known.

## Still requiring evidence before production

- Physical iPhone: gallery/camera, crop/zoom, image shown in a second signed-in session after airplane mode and resumption, logout/login, another device, HEIC input and JPEG fallback, Free/Premium/EDA.
- Actual Staging: MEDIA_UPLOADS, config media.avatar, DATA_DIR mount/quota and state plus file after an API restart. Use synthetic identities and media.
- Synthetic export/import, account deletion, restore in quarantine and reconciliation of newer state/org revocations before enabling access. Personal ZIP restore does not replace VANT-007 volume and permission reconciliation.
- At the hard size ceiling, one active copy per 100/1,000/10,000 accounts is 3.125/31.25/312.5 MiB before filesystem overhead, pending/replaced copies, and backups. Egress depends on view activity and cache-free coach refreshes. Reuse does not ensure zero incremental cost.

## Evidence from this candidate

- Synthetic API: current coach grants/revocation, independent media scopes, unknown/invalid image content, 32 KiB cap, account isolation, stale synchronization after removal.
- Local API lifecycle: confirmed the same image bytes after restarting against the original synthetic data directory; removal clears status and the normal sweep removes the detached file. This is **not** a Railway restart or VANT-007 restore.
- Frontend targeted: 56 tests across Avatar, sharing scope parity, media synchronization and Trainer, and a successful production build. The unrelated OpenAPI coverage check still reports the existing undocumented managed export-media route.
- On the existing Staging baseline (`c984c2a5`), verified `DATA_DIR=/data`, a volume separate from production, `media.avatar=true`, and 200 MB general media quota. No deployment in this verification. Cost assumptions and evidence are in the PR.
