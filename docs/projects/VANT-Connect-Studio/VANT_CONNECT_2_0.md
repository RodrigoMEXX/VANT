# VANT Connect 2.0 · Entrega de la fase A

Base verificada en GitHub: `b29ce4490df994afa53cd7877fa68abcfd91bcdc`, rama `pilot` de `RodrigoMEXX/VANT`. El desarrollo se hizo en `codex/vant-connect-2-0`. El árbol de trabajo original tenía cambios en curso. La implementación usó una copia aislada de la rama nueva.

## Cobertura observada

| Origen y transporte | Contrato y datos | Destino y evidencia |
| --- | --- | --- |
| Apple Health mediante HealthySync 1.0.6 | v1/v2. Entrenamientos con duración, distancia, energía activa y pulso medio/máximo cuando llegan. El contrato existente también admite sueño, SDNN, pulso en reposo, actividad, peso y algunas muestras avanzadas. | API, vistas y vínculos existentes. Se volvió a probar con los fixtures existentes. La prueba física documentada en [STATUS.md](STATUS.md) corresponde a una revisión anterior. |
| Apple Health mediante Capacitor iOS | El plugin nativo de esta base puede leer entrenamientos, pulso, peso, composición y recuperación con sus permisos propios. | Camino nativo existente. Los campos que este plugin puede leer no amplían por sí solos lo que HealthySync envía. |
| Health Connect mediante Capacitor Android | En `pilot`, el SDK 1.1.0 lee sesiones básicas, pulso, peso, composición, reposo, RMSSD, sueño y pasos. Conserva intervalos despierto en la salida de sueño y ofrece pasos agregados. | Flujo nativo local existente. Su salida todavía no alimenta el nuevo contrato. |
| Health Connect, endpoint Android v1 | Se aceptan sesiones incluso breves, laps y segmentos explícitos, muestras de series, recuperación, actividad y masa corporal. Los campos exactos están en el registro `api/sources/health-connect-model.js`. | API privada del atleta, probada con datos sintéticos. Ninguna métrica nueva se verificó en un dispositivo ni se proyectó a la PWA, Readiness, Demand o Coach Workspace. |

El registro identifica clase de AndroidX, categoría de consentimiento, unidad, forma, límites, política futura de agregación y visibilidad. La política del registro describe cómo tratar una magnitud al construir agregados. La fase A conserva los datos por origen y no ejecuta esas agregaciones. Las clases se contrastaron con las [referencias de tipos de Health Connect](https://developer.android.com/health-and-fitness/health-connect/data-types). La disponibilidad de cada clase y de sus datos efectivos se debe comprobar en Android con el SDK del repo. Tampoco se verificó que Garmin, Polar, COROS o Apple Watch entreguen los mismos datos. GPS, temperatura periférica o de muñeca, biomecánica y nutrición quedan fuera de este contrato.

## Contrato Android v1

1. El atleta autenticado concede consentimiento explícito en `POST /api/health-connect/connect` con `{consent: true, deviceId, scopes}`. `deviceId` es un UUID de instalación. La API devuelve una credencial de escritura de un solo propósito. Hay una credencial Android activa por cuenta. Emitir otra sustituye la anterior. El vínculo comprueba UUID, token y versión de sesión. Este mecanismo no atestigua hardware. El cliente nativo deberá proteger el token con almacenamiento seguro.
2. `POST /api/health-connect/sync` exige la credencial Android, `X-Device-Id`, `source: "android-health-connect"`, `schema_version: 1`, UUID de exportación, `generated_at`, zona IANA y `date_range`. La primera importación puede dividir el historial en ventanas de hasta 30 días. El servidor acepta registros de hasta 90 días, un máximo de 500 elementos combinados y 256 KiB por petición. Cada serie, lista de fases de sueño, lista de vueltas o lista de segmentos admite hasta 256 entradas.
3. Cada registro lleva `id: "healthconnect:<UUID de Health Connect>"`, `data_origin`, `start_at`, `end_at` y `modified_at`. Se conservan los offsets explícitos, fabricante, modelo y modo de registro cuando llegan. El identificador normalizado incluye la instalación. Repetir un UUID desde otra instalación conserva ambas entregas hasta que exista conciliación entre fuentes. Los orígenes de escritura propios de VANT se descartan. Los tiempos son ISO 8601 con offset. Las series llevan `samples: [{at, value}]` ordenadas. Para sueño, el valor es el tiempo transcurrido de la sesión en segundos y `stages` conserva los intervalos que llegaron. El tiempo transcurrido no se usa como tiempo dormido.
4. Las sesiones conservan tipo original numérico, deporte, subtipo y título reportados, tiempo transcurrido y, cuando se suministran, tiempos activos y en movimiento, distancia, desnivel, energía activa y total, y pulso mínimo, medio y máximo. Las vueltas y los segmentos requieren `advanced`. El ritmo transcurrido se deriva solo con distancia positiva. Las coordenadas se excluyen. Los tiempos de vuelta y segmento se validan contra la sesión. Los datos faltantes quedan ausentes. Se conservan ceros válidos como energía o velocidad.
5. Un lote parcialmente válido guarda sus elementos válidos y devuelve cantidades y motivos de descarte. Reenviar el mismo lote devuelve la conciliación guardada. Reusar el UUID con contenido normalizado diferente devuelve 409. Las correcciones comprueban timestamps, métrica y origen. El borrado usa ID y tipo. Si una muestra aún no existe, se debe enviar también su clave `type` para autorizar el marcador de borrado. El cliente debe conservar el mismo UUID de exportación durante el reintento y avanzar su cursor solo tras un acuse durable. La implementación del cursor pertenece al lector nativo.
6. `GET /api/health-connect` devuelve el estado y, con `kind=workout` o `kind=metric`, páginas privadas de hasta 50 registros. Soporta `type` en la lectura de métricas. La emisión del token no establece `verifiedAt`. La primera recepción útil sí. Un administrador o entrenador consulta únicamente sus propios registros en esta ruta. Desconectar revoca la credencial y conserva los datos. Borrar revoca y elimina los datos de Android del propietario. El borrado de Apple tiene su propia ruta y la eliminación de cuenta abarca los dos proveedores.

## Almacenamiento, activación y reversión

El cambio añade la tabla `health_connect_connections` a la base existente `healthsync.sqlite` con `CREATE TABLE IF NOT EXISTS`. Reutiliza el almacenamiento cifrado, las transacciones, la conciliación y los límites de frecuencia de HealthySync. Los registros nuevos usan clases e identificadores separados. Los registros y enlaces históricos de Apple conservan sus claves y el formato de cifrado. Los tokens solo se guardan como hash. Los campos indexados, como cuenta, tipo y fechas, permanecen en SQLite como metadatos. El contenido normalizado se cifra con AES-256-GCM. No se registran los cuerpos de los lotes ni los tokens. La entrega no habilita acceso a entrenadores ni a sistemas de IA.

La retención Android de registros y marcadores es de 90 días. La de recibos es de 45 días. Hay límites por cuenta de 20 000 filas Android y 10 000 recibos. Los recibos de Android excluyen información de salud. La eliminación por usuario y la retención se aplican a la base principal. El operador gestiona expiración y acceso a las copias de respaldo.

En staging, comprobar primero `DATA_DIR`, HTTPS y `VANT_HEALTHSYNC_KEY` siguiendo [STATUS.md](STATUS.md). Usar datos desechables y un respaldo coherente de SQLite con la clave custodiada por separado. Habilitar `VANT_HEALTH_CONNECT=1` junto con `VANT_HEALTHSYNC=1` solo para probar el endpoint. Ante un problema, desactivar la flag Android y reiniciar en la misma revisión. El endpoint de carga devuelve 404 y siguen disponibles la consulta, la revocación y el borrado Android del propietario mientras el módulo HealthySync esté habilitado. Conservar el volumen y la clave. Revertir a un binario anterior deja las nuevas filas sin gestión Android. Para una reversión a binario anterior, conservar un respaldo y disponer de esta revisión para atender retención o borrado.

## Entrega y verificación por fase

| Fase | Implementación y verificación | Pendientes |
| --- | --- | --- |
| A · Contrato e ingestión | Adapter Android v1, flag, credenciales por alcance, procedencia, unidades, registro cifrado, cuotas, conciliación y lectura por propietario. Fixture HTTP con aislamiento, rotación, corrección, borrado y coexistencia Apple. Fixture de capacidad de 30 y 100 atletas con respaldo de SQLite, `quick_check` y lectura descifrada. | Integrar y validar con la app nativa. Calibrar límites y medir concurrencia real, latencias y volumen con series largas en staging. |
| B · Android nativo | Verificada la infraestructura de Capacitor existente y el SDK fijado. El comando de Gradle no arrancó en este host debido a la ausencia de un runtime Java. | Lector paginado y permisos por alcance, envío y cursor seguro, cobertura y asociación por origen, foreground fiable, WorkManager, APK y ensayos físicos. |
| C · Apple | Regresión del contrato existente y revisión del plugin nativo de Apple. | Contrastar nuevos campos contra payloads sanitizados de HealthySync y verificar equipos, relojes y latencia de entrega en segundo plano. |
| D · Importación y vistas | La lectura nueva se limita al propietario y conserva sesiones breves y simultáneas para una futura conciliación. | Dedupe entre transportes, revisión e importación con un toque, vínculo con ocurrencias de plan, permisos de coach y proyección en Readiness/Demand. |
| E · Pruebas y liberación | Pruebas de contrato y regresión, carga sintética y restauración local. | Matriz de dispositivos, permisos revocados y parciales reales, sincronización sin PWA, staging y revisión del propietario. |

La suite general de la API pasó 1 192 de 1 192 pruebas con Node 22.23.1. Una pasada dirigida posterior incorporó los nuevos fixtures de series, carga y coexistencia de los dos proveedores en una misma cuenta y pasó 15 de 15 pruebas. Pasaron también las 23 pruebas de PWA para Actividad, detección de entrenamientos HealthySync y estado de recepción. La compilación de la PWA pasó con avisos de Vite sobre tamaño de chunks e importaciones dinámicas. La documentación OpenAPI generada coincide con la especificación.

La corrida dirigida almacenó 1 500 registros de 30 atletas en 1,87 s y 5 000 registros de 100 atletas en 4,18 s, con 1,61 MB y 5,24 MB de SQLite, respectivamente. La segunda pasada incluyó reenvíos de las 30 cuentas de la primera. La prueba usa un proceso y el almacenamiento local, sin carga de red concurrente. El respaldo restaurado pasó `PRAGMA quick_check` y se pudo consultar con la clave original.

El comando Android `./gradlew --no-daemon testSideloadDebugUnitTest assembleSideloadDebug` se detuvo antes de ejecutar Gradle porque no encontró un runtime Java. La configuración de CI usa Java 21 y Android SDK 36. Tampoco se realizaron ensayos físicos de iOS o Android en esta revisión.

Para reproducir la verificación dirigida desde el repo, con Node y dependencias instaladas:

```sh
node --test api/test/health-connect.test.js api/test/healthsync.test.js api/test/openapi-routes.test.js api/test/server-readiness.test.js
node scripts/build-api-docs.mjs --check
(cd frontend && ./node_modules/.bin/vitest run src/lib/activities.test.js src/lib/healthsync-workouts.test.js src/lib/healthsync-freshness.test.js)
npm run build --prefix frontend
```
