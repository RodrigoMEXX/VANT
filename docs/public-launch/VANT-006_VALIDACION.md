# VANT-006 · Validación de obligaciones AGPL y oferta de código fuente (AUD-06 / QS-08)

**Fecha:** 19 de diciembre de 2026
**Rama / SHA base auditado:** `antigravity/vant-006` desde `origin/codex/vant-public-launch` (`a2aa30ba4875f443ab2c8afc1a6eae5c1947c974`)
**Alcance de la auditoría inicial:** Solo lectura documental y comprobaciones públicas de solo lectura. No se modificó código funcional, licencias, enlaces públicos, `pilot`, producción, el PR #8 (`codex/vant-005`) ni datos de atletas. Los derechos de uso de **VisualGym** ya están resueltos por decisión del propietario y quedan fuera de esta revisión.
**Estado de QS-08:** cerrado en producción para `ca655285` el 19 de diciembre de 2026 (CDMX). Las secciones 1–6 conservan el registro histórico. Véase el [cierre](#7-cierre-de-qs-08-en-producción).

---

## 1. Licencia y avisos heredados de openGym

- **Licencia principal (`LICENSE`):** **GNU Affero General Public License v3.0** (`Version 3, 19 November 2007`).
- **Declaración en manifiestos y artefactos:**
  - [`NOTICE.md`](../../NOTICE.md): `openGym — Copyright (C) 2026 Duarte Santos. openGym's own code is licensed under the GNU AGPL v3.0`. Incluye excepciones adicionales bajo la sección 7 para tiendas de aplicaciones y el SDK móvil de Garmin Connect IQ, además de avisos MIT/Apache 2.0 de terceros (`MuscleMap`, `lean-qr`, `jsQR`, `@capacitor-mlkit/barcode-scanning`).
  - [`api/package.json`](../../api/package.json) (`version: 1.4.5`): `"license": "AGPL-3.0-or-later"`.
  - [`frontend/package.json`](../../frontend/package.json) (`version: 1.4.5`, `vantVersion: 1.4.0`): `"license": "AGPL-3.0-or-later"`.
  - [`api/openapi.yaml`](../../api/openapi.yaml#L134-L139): `license: AGPL-3.0-or-later`, pero `contact.url` apunta al espejo upstream `https://gitlab.com/DuarteSantos8/opengym`.
  - [`api/Dockerfile`](../../api/Dockerfile#L21-L30) y [`web/Dockerfile`](../../web/Dockerfile#L63-L72): etiquetas OCI `org.opencontainers.image.licenses="AGPL-3.0-or-later"`, mientras `org.opencontainers.image.source` y `documentation` apuntan a `https://github.com/DuarteSantos8/openGym` (upstream).
  - [`frontend/src/lib/liftosaur-exercises.js`](../../frontend/src/lib/liftosaur-exercises.js): también documenta código/datos derivados bajo **AGPL-3.0** (`github.com/astashov/liftosaur`, commit `1931c20`).

---

## 2. Dónde ofrece VANT el código fuente actualmente

### En el repositorio (`a2aa30ba`)
- **Ajustes → Acerca de (`frontend/src/views/Settings.jsx`, líneas 1377–1384):**
  ```jsx
  <div className="dim small sp-version">
    openGym v{__APP_VERSION__} · {t('free & open source (AGPL v3)')}<br />
    <a href="https://github.com/DuarteSantos8/openGym" target="_blank" rel="noopener"><span>{t('Source code')}</span></a><br />
    ...
    see <a href="https://github.com/DuarteSantos8/openGym/blob/main/NOTICE.md" target="_blank" rel="noopener"><span>NOTICE.md</span></a>
  </div>
  ```
- **Constante de modo demo (`frontend/src/lib/demo.js`, línea 14):**
  - `export const REPO = 'https://gitlab.com/DuarteSantos8/opengym'` (usada en enlaces «Self-host» de `Login.jsx` y `Settings.jsx` cuando `DEMO` es true).
- **Otros enlaces heredados:** documentación, `README.md`, `website/`, `api/oauth.js` y `frontend/src/lib/update.js` siguen apuntando a `DuarteSantos8/openGym`.
- **Inyección de versión (`frontend/vite.config.js`, líneas 103–109):** `__APP_VERSION__` usa `package.json` (`1.4.5`) y solo añade `+<APP_BUILD>` si `APP_BUILD` se define al compilar.

### En la web pública activa (`https://app.trainvant.com/`) — comprobación de solo lectura (2026-12-20 UTC)
- `GET /` → `HTTP/2 200`, `last-modified: Sat, 19 Dec 2026 22:41:56 GMT`, `assets/index-ccn205OA.js`.
- `GET /sw.js` → `CACHE = 'opengym-rt-fa1d4301dc'`.
- `GET /assets/Settings-BycXhASX.js` (chunk referenciado por `index-ccn205OA.js`):
  - Texto mostrado: `openGym v1.4.5 · free & open source (AGPL v3)` (sin sufijo `APP_BUILD` ni SHA).
  - Enlace `Source code`: **`https://github.com/DuarteSantos8/openGym`** (upstream).
  - Enlace `NOTICE.md`: **`https://github.com/DuarteSantos8/openGym/blob/main/NOTICE.md`** (upstream).
  - Ocurrencias de `RodrigoMEXX`: **0**.

---

## 3. Verificación de versión activa y correspondencia del código fuente

| Superficie | Versión / SHA confirmado | Evidencia | ¿El enlace ofrece el código fuente correspondiente? |
|---|---|---|---|
| **Web pública** (`https://app.trainvant.com/`) | **SHA activo NO verificado en esta sesión.** El último SHA documentado para producción tras PR #6 en [`VANT-004_P0_AUDITORIA.md`](VANT-004_P0_AUDITORIA.md) es `b8227bde503cc8d476d7bad36bea5545888f8c20` (web `2552bc61-13a8-4b70-be2b-b9aa77a8650f`). La UI servida solo muestra `openGym v1.4.5` y `sw.js` usa el hash de build `fa1d4301dc`. | Comprobación pública `curl` a `/`, `/sw.js` y `assets/Settings-BycXhASX.js`. No se consultó Railway en la auditoría inicial; véase §6 para la verificación posterior. | **NO.** Apunta a `https://github.com/DuarteSantos8/openGym` (upstream sin las modificaciones de VANT ni el commit servido). |
| **API pública** (`https://app.trainvant.com/api/*`) | **SHA activo NO verificado en esta sesión.** El último SHA documentado tras PR #6 es `b8227bde503cc8d476d7bad36bea5545888f8c20` (API `e94cc53b-c8bb-4664-8145-c150f1fed2ff`). | `GET /api/config` (`HTTP 200`) y `GET /api/health` (`{"ok":true,"users":12,"writable":true}`) no devuelven versión, `APP_BUILD` ni SHA. No se consultó Railway en la auditoría inicial; véase §6 para la verificación posterior. | **NO / no verificable.** Ni la API ni la UI ofrecen un enlace al código fuente correspondiente a la revisión exacta servida por el backend. |
| **Repositorio público de VANT** | `https://github.com/RodrigoMEXX/VANT` (`private: false`, `default_branch: main`, licencia detectada `AGPL-3.0`). | `GET https://api.github.com/repos/RodrigoMEXX/VANT` → `200`. URLs de árbol verificadas con `HTTP 200`: [`b8227bde`](https://github.com/RodrigoMEXX/VANT/tree/b8227bde503cc8d476d7bad36bea5545888f8c20) y [`a2aa30ba`](https://github.com/RodrigoMEXX/VANT/tree/a2aa30ba4875f443ab2c8afc1a6eae5c1947c974). | El código de VANT ya es público en GitHub, pero **la app no enlaza a él** ni identifica el SHA/tag exacto servido en producción. |

### Evaluación AGPL v3.0 (Sección 13)
Como VANT modifica un programa bajo **AGPL v3.0** (`openGym`) e interactúa remotamente con usuarios a través de red, la **sección 13** exige ofrecer de forma prominente y gratuita el **código fuente correspondiente de la versión modificada exacta que se sirve** (frontend/web y backend/API), no solo un enlace al repositorio upstream ni una referencia genérica a `main`.

---

## 4. Qué pasó y qué falta

### Qué pasó
- Se confirmó la licencia heredada (`GNU AGPL v3.0`), `NOTICE.md` y metadatos `AGPL-3.0-or-later` en `api/`, `frontend/` y Dockerfiles.
- Se confirmó mediante consulta pública de solo lectura que **`https://github.com/RodrigoMEXX/VANT` es público** y sirve con `HTTP 200` los commits `b8227bde503cc8d476d7bad36bea5545888f8c20` y `a2aa30ba4875f443ab2c8afc1a6eae5c1947c974`.
- Se confirmó que **`https://app.trainvant.com/`** sirve el bundle `assets/Settings-BycXhASX.js` cuyo enlace `Source code` sigue apuntando al upstream `https://github.com/DuarteSantos8/openGym` y cuyo rótulo muestra `openGym v1.4.5` sin SHA.

### Qué falta (brechas para cerrar QS-08)
1. **Oferta de código fuente desalineada (brecha confirmada):** el enlace visible `Source code` (y el de `NOTICE.md`) apunta al upstream `DuarteSantos8/openGym` en lugar de `https://github.com/RodrigoMEXX/VANT/tree/<SHA_ACTIVO>` (o release/tag inmutable de la pareja web/API servida).
2. **Versión activa no verificada directamente:** no se confirmó en Railway (fuera del alcance de esta pasada) el SHA/digest actual de los servicios `web` y `api` tras `2026-12-19 22:41:56 GMT`, y ni la UI ni `/api/config` / `/api/health` exponen el SHA servido.
3. **Metadatos secundarios heredados:** `api/Dockerfile`, `web/Dockerfile`, `api/openapi.yaml` y `frontend/src/lib/demo.js` conservan URLs de upstream (`DuarteSantos8/openGym`).
4. **Cobertura de versión web/API:** confirmar si la pareja `web` y `api` servida en producción se despliega siempre desde el mismo SHA o, si difieren, enlazar ambos commits explícitamente.

---

## 5. Corrección mínima recomendada (para una tarea posterior autorizada)

1. **Inyectar el SHA del commit en el build web** (por ejemplo usando `APP_BUILD` o una variable de build de Railway ya disponible como `RAILWAY_GIT_COMMIT_SHA` en `web/Dockerfile` / `frontend/vite.config.js`), para que el artefacto web muestre la versión exacta (p. ej. `1.4.5+<sha7>`).
2. **Actualizar `frontend/src/views/Settings.jsx` (líneas 1378–1384)** para:
   - Enlazar `Source code` al repositorio público de VANT en el commit/tag exacto servido: `https://github.com/RodrigoMEXX/VANT/tree/<COMMIT_SHA>` (con fallback a `https://github.com/RodrigoMEXX/VANT` solo si no hubiera SHA inyectado en desarrollo local).
   - Actualizar el enlace de `NOTICE.md` al mismo commit/repo de VANT, manteniendo los avisos de atribución y licencia de terceros y la referencia a upstream `openGym`.
3. **Si `api` y `web` pueden desplegarse en SHAs distintos:** exponer el SHA de compilación de la API en una ruta pública de metadatos (o en `GET /api/config`) o documentar en la misma página de Acerca de ambos SHAs enlazados a `https://github.com/RodrigoMEXX/VANT/tree/<SHA>`.
4. **Actualizar metadatos OCI y `openapi.yaml`** (`org.opencontainers.image.source`, `org.opencontainers.image.revision`, `contact.url`) en una pasada separada o junto al PR de remediación.
5. **Re-verificar QS-08 tras el despliegue autorizado:** comprobar en `https://app.trainvant.com/` que el enlace visible abre exactamente el código fuente público de la revisión activa de web y API (HTTP 200) y confirmar los SHA/digests activos en Railway.

---

## 6. Actualización de remediación local (19 de diciembre de 2026)

- **Producción verificada en Railway (solo lectura, 19 dic 2026):** web y API mostraban como activo el despliegue desde GitHub del PR #6. El registro de despliegue de producción en GitHub y el merge del PR confirman el mismo SHA completo para ambos: `b8227bde503cc8d476d7bad36bea5545888f8c20`. Esta revisión describe el hotfix en producción; no es un valor que deba fijarse en el candidato.
- **Parche local mínimo (sin push, merge ni despliegue):**
  - `frontend/src/lib/source-info.js`: helper puro que valida SHAs completos de 40 caracteres hex y genera enlaces inmutables a `https://github.com/RodrigoMEXX/VANT/tree/<SHA>` (y `NOTICE.md` en ese SHA). Nunca sustituye un SHA ausente o inválido por una rama móvil ni por el upstream `openGym`.
  - `api/Dockerfile` y `api/server.js`: propaga `VCS_REF` al runtime y expone `source_commit` (solo si hay SHA válido de 40 hex en `VANT_SOURCE_COMMIT`, `RAILWAY_GIT_COMMIT_SHA`, `SOURCE_COMMIT` o `VCS_REF`) en `GET /api/config`.
  - `web/Dockerfile` y `frontend/vite.config.js`: acepta `VCS_REF` y `RAILWAY_GIT_COMMIT_SHA` en el build y define `__SOURCE_COMMIT__`.
  - `frontend/src/views/Settings.jsx`: en Acerca de (`sp-version`), muestra un solo enlace cuando `web` y `API` comparten SHA, enlaces separados y etiquetados cuando difieren, o aviso explícito sin enlace sustituto cuando falta algún SHA. Preserva la atribución a `openGym` (Duarte Santos), `AGPL v3`, el texto de medios Gym visual y `NOTICE.md`.
  - `frontend/src/lib/source-info.test.js`: 7 pruebas unitarias en Vitest.
- **Pruebas ejecutadas localmente:**
  - `cd frontend && npx vitest run src/lib/source-info.test.js` → **7/7 aprobadas** (mismo runner que el CI).
  - `node --check api/server.js` y `node --check frontend/vite.config.js` → **OK**.
  - Comprobación estática de `tap-targets` en `sp-version` de `Settings.jsx` → **3 enlaces, todos envueltos en `<span>`**.
  - Enlaces públicos sin sesión para `a2aa30ba4875f443ab2c8afc1a6eae5c1947c974` (`tree`, `NOTICE.md`, `web/Dockerfile`, `api/Dockerfile`, `docs/SELF_HOSTING.md`) → **HTTP 200**.
  - La verificación del PR se ejecuta en una copia local con dependencias instaladas. No se levantó ningún entorno adicional en Railway.
- **Verificación adicional:** compilación web local con un SHA de prueba; el artefacto incluyó el SHA completo. Una API local con directorio de datos temporal devolvió el SHA de prueba desde `GET /api/config`.
- **Aceptación del candidato:** en el Staging existente, cotejar los SHA de web y API con sus despliegues, y comprobar que los enlaces de Acerca de abren sin sesión el código fuente y las instrucciones de compilación de esos mismos commits. No reutilizar el SHA del hotfix como valor fijo. Producción requiere autorización separada.
- **Estado de QS-08:** **ABIERTO (pendiente de despliegue autorizado y verificación en producción).**

## 7. Cierre de QS-08 en producción

**Fecha:** 19 de diciembre de 2026, CDMX. **SHA efectivo:** `ca655285382e810a1927c6b48067e5d96e88cc28`. El [PR #9](https://github.com/RodrigoMEXX/VANT/pull/9) se integró a lanzamiento y el [PR #10](https://github.com/RodrigoMEXX/VANT/pull/10) a `pilot`.

- Railway producción mostraba activos Web (`4543f912-bef8-4188-96e7-e5e7b179be79`) y API (`db4b910e-5020-4a23-aa12-3677e22d40d7`). Los dos estados de Railway en GitHub corresponden al [commit exacto](https://github.com/RodrigoMEXX/VANT/commit/ca655285382e810a1927c6b48067e5d96e88cc28).
- `GET /api/health`: HTTP 200, `ok: true` y `writable: true`. `GET /api/config`: HTTP 200 y `source_commit: ca655285382e810a1927c6b48067e5d96e88cc28`.
- En [Ajustes → Acerca de](https://app.trainvant.com/#/settings/about) se observó el enlace combinado Web/API al [árbol de VANT](https://github.com/RodrigoMEXX/VANT/tree/ca655285382e810a1927c6b48067e5d96e88cc28) y el enlace a [NOTICE.md](https://github.com/RodrigoMEXX/VANT/blob/ca655285382e810a1927c6b48067e5d96e88cc28/NOTICE.md) en el mismo SHA. Ambos destinos devolvieron HTTP 200 sin autenticación.
- Railway mostraba **Rollback** en el despliegue anterior de Web (`2552bc61-13a8-4b70-be2b-b9aa77a8650f`) y de API (`e94cc53b-c8bb-4664-8145-c150f1fed2ff`), ambos asociados a la revisión de referencia `b8227bde`. Se verificó la disponibilidad sin ejecutar el rollback.
- Se reutilizó la [evidencia de Docker Compose](https://github.com/RodrigoMEXX/VANT/actions/runs/50580722898) de los dos candidatos; no se repitieron las pruebas aprobadas.

**Resultado:** QS-08 y VANT-006 cerrados para la versión verificada. Este cierre no autoriza el lanzamiento público ni cambia otras puertas de calidad.
