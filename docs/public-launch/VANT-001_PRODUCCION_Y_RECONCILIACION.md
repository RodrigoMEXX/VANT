# VANT-001 · Producción y preparación de la reconciliación

**Corte:** 17 de diciembre de 2026. **Resultado:** versiones activas identificadas. Plan de reconciliación preparado para una autorización posterior.

## Producción verificada en Railway

En **VANT-app / production**, `railway service status` señaló los dos despliegues activos en `SUCCESS`, con `stopped=false`. Se cruzó cada ID con `railway deployment list`. Ambos proceden de **`RodrigoMEXX/VANT`**, rama **`pilot`**, commit **`79d93488f271ac6f79ee772e819c5e6c5df0c46f`**, runtime Railway **V2**. Los manifiestos de ese commit declaran VANT web **1.4.0** y paquetes web/API **1.4.5**. [Proyecto Railway](https://railway.com/project/851393d6-749f-4a22-af6e-8ea2ee8d057f?environmentId=2075f410-06b3-475a-9a75-68f27daa28b7)

| Servicio | Despliegue activo | Creación UTC | Identificador de imagen |
|---|---|---|---|
| Web | `07ddfdb4-8e37-447b-8798-e5e922f47d35` | 2026-12-17 03:42:31.847 | Digest no devuelto por la consulta; ID y SHA comprobados |
| API | `24bbf833-faf4-4689-8bca-515216cd4c12` | 2026-12-17 03:45:06.298 | `sha256:b8333edfa226bed74db914fbc7867d8b1d2c87788a29b5fec1e18381cbc39e6f` |

**Referencia histórica de reversión.** La pareja anterior de código en `b18d1488` fue web `fd4fc6c6-aa7d-4e15-a164-5dfcdeb2313f` y API `a82affd2-6766-4397-8e67-0b52273e01bd`. Ambas figuran como `REMOVED`. Otro despliegue de API con el SHA actual y el mismo digest, `adeff423-28d5-4bf1-9bd7-ee134757ad5a`, también figura como `REMOVED`. Su disponibilidad para reversión y la compatibilidad de configuración/volumen deben comprobarse antes de una intervención. El estado de Railway acredita qué despliegue está activo; las pruebas funcionales siguen referidas al candidato indicado en la auditoría. [Referencia de estados de Railway](https://docs.railway.com/deployments/reference)

**Origen y configuración.** `app.trainvant.com` es el dominio público de web y coincide con el origen configurado de la API. La raíz respondió HTTP 200 y `GET /api/config` confirmó acceso gestionado y contraseña habilitados, con invitación de registro y modo invitado desactivados. En la configuración de Railway también están habilitados `TRAINERS`, `VANT_HEALTHSYNC` y `VANT_SMART_SYNC`. La activación contextual por cuenta quedó sin verificar. El código activo conserva la exigencia de vínculo en modo gestionado para el atleta; el alta independiente obligatoria sigue en VANT-002. [Web de VANT](https://app.trainvant.com/) · [Configuración pública](https://app.trainvant.com/api/config)

## Mapa para reconciliar

GitHub resolvió la URL de `origin` (`RodrigoGu/openGym`) y la fuente informada por Railway (`RodrigoMEXX/VANT`) al mismo repositorio, ID **1474975696**. [Repositorio canónico](https://github.com/RodrigoMEXX/VANT)

La referencia de comparación es el commit activo `79d93488`, disponible localmente. Los números indican commits exclusivos de **activo / referencia**. Se consultó GitHub sin actualizar las referencias de este checkout.

| Referencia | SHA corto | Activo / referencia | Implicación |
|---|---|---|---|
| `pilot` en GitHub | `79d93488` | 0 / 0 | Coincide con producción al corte |
| `origin/pilot` local | `b18d1488` | 1 / 0 | Referencia local atrasada. El commit adicional cambia Smart Sync, API, estado e Historial |
| `main`, local y remoto | `e4a68a94` | 127 / 0 | Base heredada. Su directorio de trabajo contiene cambios sin guardar |
| `staging` | `f12c4fc2` | 42 / 5 | Diverge desde `d8644afa`. Revisar por separado alta de coaches, navegación y orden de atletas |
| `codex/vant-cambios-pendientes` | `d8644afa` | 42 / 0 | Ancestro de producción, con otros directorios de trabajo y ramas de reserva que deben preservarse |
| `codex/assigned-plan-grid` local / remoto | `4a679ebe` / `907057d7` | 18 / 0 y 23 / 0 | Ambos commits ya están en el historial activo |
| `codex/vant-smart-merge` | `96aae38d` | 7 / 6 | Línea divergente. Hubo un despliegue web histórico; no está en la historia del commit activo |
| `codex/smart-weight-units` en GitHub | `d78b646d` | Pendiente | Rama visible en remoto, objeto ausente localmente; reservar revisión en una copia aislada |

Hay **111 rutas** que coinciden entre el trabajo local rastreado o sin rastrear de `main` y el delta entre su HEAD y producción. Es un indicador de solapamiento, no un conteo de conflictos Git. Priorizar `api/server.js`, permisos, esquema OpenAPI, Readiness, autenticación, sincronización, historial e idiomas. Revisar equivalencia de parches antes de incorporar cambios por segunda vez.

## Inventario de preservación

Se enumeraron 35 registros de worktree, 30 legibles y 5 registros con directorio enlazado ausente. Diez worktrees legibles tienen cambios, con cero rutas preparadas en el índice en esos diez. No se encontraron entradas de stash. Las cifras excluyen archivos ignorados y distinguen cambios rastreados de archivos individuales sin rastrear.

| Worktree | HEAD | Rastreados sin preparar | Sin rastrear |
|---|---|---:|---:|
| Principal `main` | `e4a68a94` | 77 | 127 |
| `coach-workspace-phase1`, detached | `4a679ebe` | 54 | 34 |
| `vant-ai-phase-0` | `4a679ebe` | 0 | 42 |
| `vant-autosync-v2` | `5fd25886` | 8 | 1 |
| `vant-coach-foundation` | `6ee93490` | 9 | 1 |
| `vant-connect-healthsync` | `a439a8f8` | 1 | 2 |
| `vant-sync-fallback` | `5d08e105` | 3 | 5 |
| `vant-tour-fix` | `f12c4fc2` | 4 | 0 |
| `vant-visualizer-fase01` | `52e5a4e9` | 23 | 38 |
| `vant-workout-release` | `52e5a4e9` | 22 | 6 |

Los cinco worktrees ausentes están registrados bajo `/private/tmp`: `vant-greetings-release`, `vant-health-fix`, `vant-release-check`, `vant-running-distance` y `vant-visualizer-release`. Sus ramas y commits siguen registrados. El contenido que no hubiese sido confirmado en Git es desconocido.

## Ejecución propuesta para una autorización posterior

1. **Respaldar antes de integrar.** Guardar las referencias locales y todos los HEAD, incluidos los separados, en una copia privada comprobable. Por cada worktree, preservar por separado el índice, los cambios rastreados (incluidos binarios y borrados) y los archivos sin rastrear. Revisar los ignorados para rescatar trabajo propio; aislar credenciales y datos locales de cualquier parche o publicación. No limpiar los worktrees ausentes. Si se encuentra una copia anterior, verificar su contenido antes de usarla.
2. **Probar recuperación.** Abrir el respaldo en un directorio aislado. Cotejar SHA, estados del índice, rutas, hashes, permisos y enlaces. Confirmar especialmente que `coach-workspace-phase1` puede recrearse en su HEAD separado y que los cambios de dos worktrees con el mismo SHA siguen siendo independientes. Registrar ruta privada, fecha e integridad del respaldo.
3. **Preparar un candidato desde producción.** Verificar otra vez la pareja activa y las puntas remotas. Partir de su commit en una copia aislada sin mover `main`, `pilot`, `staging` ni reserva. Clasificar el trabajo de cada origen como ya incorporado, equivalente, único, en conflicto o fuera de alcance. Revisar primero la divergencia de staging y las rutas coincidentes con `main`; someter Smart Merge y las ramas de funciones a decisiones explícitas antes de incorporarlas.
4. **Verificar y presentar diferencias.** Comparar contenido y contratos de web/API, alta pública y piloto, persistencia/sync, permisos, modelos Readiness/HealthSync y documentación. Adjuntar el mapa de cambios preservados, los conflictos resueltos y los resultados sobre el candidato para autorización separada. Si algo falta, detener la consolidación y recuperar desde la copia comprobada.

La preparación se completó con consultas de lectura y documentación. La creación y verificación de respaldos de código y la integración efectiva quedan para una autorización posterior.
