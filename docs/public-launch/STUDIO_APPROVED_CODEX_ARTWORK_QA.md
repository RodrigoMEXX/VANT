# VANT Studio — approved Codex artwork QA

Source of truth: the Codex visual review titled **Diseña stickers piloto para VANT**, latest `VANT-Studio-Lote-06-Ajuste.html` (December 29, 2026). Its approval registry `approvedCodes`, `batchFiveApproved` and `revisions` explicitly identify the following accepted designs. The underlying renderer geometry is reused, not redesigned. The illustration/review catalog and third-party reference images are not included in the product.

| Artwork | Reference | Data prerequisite | QA status |
| --- | --- | --- | --- |
| V10 En marcha | SA-48-07 | actual start time and measured distance | implemented |
| V14 Periodo | TS-12-03 | recorded date | implemented |
| V15 Órbita | TS-14-05 | recorded duration | implemented |
| V17 Señal de ruta | PP-07-02 | distance, pace, duration | implemented; decorative sign, not a map or GPS claim |
| V21 Crono LCD | PP-07-01 | recorded date, duration and distance | implemented |
| V23 Pulso | SA-39-01 | actual timed HR samples and reliable zone definitions | blocked: average/max HR alone cannot recreate the approved trace or zones |
| V25 Marea | TS-08-03 | recorded duration | implemented |
| V26 Cinta de sesión | TS-22-01 | recorded duration, optional private-by-default custom text | implemented |
| V27 Pie de foto centrado | SA-36-04 | actual start, date, distance, pace, duration | implemented |
| V04-R Fósforo · Ojo de pez | TS-09-02 | recorded duration | implemented |
| V03B-R Mercurio · Violeta inflado | TS-07-06 | recorded duration | implemented |

The remaining review catalog pieces are not approved by this explicit registry (including V28/V31 awaiting feedback); no speculative implementation is included. Previously approved iMessage/IG/notification and selected text families are unchanged.

- The same renderer produces the transparent PNG seen in the gallery and used for copy/save/share. No interpolated or synthetic stats. Missing metrics suppress unavailable designs in the compact completion gallery. Existing distance units and actual reported duration are respected; actual start is a separate field from finish timestamp.
- Bilingual ES/EN translated artwork labels and day/month/time display, exact source Bodoni Moda and Caveat fonts with OFL license files served under `/licenses/workout-sharing/`. Fonts load only when used. The three complex duration artworks yield between raster chunks to allow UI work; there is no global artwork bitmap cache retaining session data. On older Safari implementations without Canvas blur, the same alpha-based surface uses a separable Gaussian approximation.
- Local focused QA: 41 model/gallery tests passed. Browser check at 390 px used synthetic running data, true production canvas/renderWorkoutPng functions and ES/EN locale packs: 20 unique localized renderings, byte-identical export/preview, alpha border non-clipping and supported ink variation. Longer 100 h duration rendered without blanks; fallback alpha is byte-exact and mean RGB deviation 1.78/255. Chromium HTML fixture is not a physical iOS run. Physical iOS/Android smoke of real gallery and clipboard remains the release gate.
