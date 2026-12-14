# VANT Connect 2.0 · Contrato y lector Android

Base verificada en GitHub: `b29ce4490df994afa53cd7877fa68abcfd91bcdc`, rama `pilot` de `RodrigoMEXX/VANT`. El desarrollo se hizo en `codex/vant-connect-2-0`. El árbol de trabajo original tenía cambios en curso. La implementación usó una copia aislada de la rama nueva.

## Segunda entrega · Retención, series y Android en primer plano

### Almacenamiento longitudinal

- **90 días desde la medición** para puntos de series de alto detalle. Se guardan los tiempos originales y su precisión de nanosegundos cuando está presente.
- **760 días** para entrenamientos, métricas escalares e intervalos de frecuencia baja y estadísticas de cada serie. Las estadísticas cifradas incluyen cantidad de muestras, suma, mínimo, máximo y extremos temporales. Permiten calcular medias ponderadas por cantidad de muestras y elaborar informes trimestrales y anuales por origen. La consulta permite seleccionar un intervalo y recorrerlo con un cursor. La fase D sigue pendiente para incorporar estos datos a las vistas de informes.
- **45 días** para recibos técnicos sin valores de salud y para intentos de ensamblaje incompletos. Las partes antiguas se compactan a estadísticas antes de guardarse si ya superan el periodo de detalle. La limpieza compacta partes pendientes al vencer el plazo de detalle, conserva su huella cifrada para reconocer reintentos y elimina las partes publicadas de alta resolución. Los marcadores de borrado usan el plazo longitudinal para impedir reintroducir datos por reenvío.
- La migración guarda registros, partes y recibos Android en tablas propias y conserva el esquema de HealthySync para permitir la reversión. Los accesos se limitan al propietario. Desconectar o cambiar el consentimiento elimina ensamblajes pendientes. Borrar los datos de Android o la cuenta elimina también partes y estadísticas. La revocación conserva los historiales ya autorizados hasta que se borren o venzan. Apple mantiene su política de retención anterior.

El contrato sigue siendo v1. Cada parte contiene hasta 256 puntos y `part: {index, count}` identifica la posición y el total. Se permiten 1 024 partes por versión de un registro. Los límites por solicitud de 500 elementos y 256 KiB siguen vigentes. El emisor Android divide antes de 200 KiB y 100 elementos. Publicar una corrección requiere todas sus partes. Un ensamblaje incompleto conserva visible la versión anterior. El cliente puede recuperar el detalle por `GET /api/health-connect/series?id=…&revision=…&part=…` sin mezclar versiones. Cambiar el contenido de una parte recibida con la misma versión genera un descarte explícito. Quien necesite puntos crudos de más de 90 días debe exportarlos mientras el detalle siga disponible.

### Cuota y simulación anual

El modelo de seis días por semana varía las sesiones entre 45 y 105 minutos, usa de tres a cinco canales a 1 Hz, conserva sesiones y recuperación y simula tres canales de actividad por minuto durante el entrenamiento. La ventana de 90 días se desplaza diariamente. La prueba contrasta el máximo de filas de un año y la proyección de 760 días con las cuotas. Es una simulación de cardinalidad, no una prueba de escritura de todo el volumen en SQLite.

| Atletas | Registros anuales | Puntos generados en el año | Máximo anual por cuenta | Máximo de partes detalladas por cuenta en 90 días |
| --- | ---: | ---: | ---: | ---: |
| 30 | 2 491 344 | 154 926 840 | 83 654 | 7 200 |
| 100 | 8 302 895 | 518 159 340 | 83 681 | 7 200 |

Todas las cuentas superaron las 20 000 filas al año. Los límites nuevos son 200 000 filas normalizadas, 30 000 partes en retención y 10 000 recibos por cuenta. La proyección de 760 días del caso más denso es de aproximadamente 174 240 filas. En el caso de 100 atletas, la suma de los máximos individuales de la ventana cruda fue de 131 962 620 puntos. La cuota es una barrera de seguridad. Antes de habilitar este alcance en staging hay que medir volumen cifrado, concurrencia real, respaldo y restauración bajo el perfil de series de este modelo.

### Health Connect Enhanced

| Categoría | Lector implementado con AndroidX 1.1.0 | Destino |
| --- | --- | --- |
| Entrenamientos | Sesión explícita, tipo original, título, tiempos, zona cuando llega, procedencia, vueltas con distancia reportada, segmentos y repeticiones reportadas. Cinta, bici fija, remo indoor, HIIT y recuperación preservan el subtipo. Se aceptan sesiones breves, fuerza y títulos como HYROX. | Duración transcurrida y detalle de sesión. Se conservan títulos y segmentos aportados por la fuente. No se deducen estaciones ni se añaden sesiones a partir de pasos. |
| Series deportivas | Pulso, velocidad, potencia, cadencias de pasos y de pedaleo. VO₂ máx. con método reportado cuando existe. | Series paginadas con origen por registro. Los totales y muestras deportivas que la fuente graba por separado conservan su propia procedencia. |
| Recuperación | Sueño con etapas de Android, RMSSD, pulso en reposo, respiración, saturación, temperatura corporal y basal. Temperatura cutánea como desviación, con basal y ubicación cuando llegan y el proveedor expone la función. | Muestras o etapas según el tipo. La desviación cutánea no se usa como temperatura corporal absoluta. |
| Actividad | Pasos, distancia, calorías activas y totales, desnivel positivo, pisos y empujes de silla de ruedas. | Intervalos por origen. No se suman fuentes coincidentes automáticamente. |
| Cuerpo | Peso, altura, grasa, masa magra, ósea y de agua y tasa metabólica basal. | Muestras por origen y unidad. |

En Android, la sección **Compartir con Health Connect** usa la sesión emparejada de VANT para solicitar una credencial de ingestión. El envío usa HTTPS, con redirecciones deshabilitadas. La credencial y los cursores usan el almacén seguro existente en Android. Cada tipo se lee solo si tiene permiso y consentimiento. La carga histórica empieza con un token de cambios por tipo, usa ventanas y páginas acotadas y solicita historial ampliado solo cuando el atleta lo elige y el proveedor lo admite. La transferencia guarda un cursor después del último acuse de la página. Los reintentos reutilizan los UUID de solicitudes con contenido idéntico. Una revocación en mitad de un recorrido detiene la lectura del tipo afectado y permite seguir con los otros permisos. El botón permite continuar el envío mientras la app está abierta.

El flujo procesa altas, correcciones y borrados que entrega Changes API. Si caduca un cursor, vuelve a leer el intervalo permitido y avisa. Un escaneo tras una caducidad puede recuperar altas y cambios pero no acredita borrados anteriores que el proveedor ya no comunica. La app conserva esos datos hasta una orden de borrado confirmada. Cerrar la sesión cancela transferencias y limpia la credencial local vinculada a esa cuenta. La revocación remota necesita conexión o una sesión válida para completarse.

Las vueltas y segmentos solo viajan con consentimiento de muestras avanzadas. GPS, dinámicas sin representación equivalente, nutrición, ascenso inferido y fusiones ambiguas no se importan. La asociación de series y totales de distintos tipos a una sesión por coincidencia de origen y cobertura sigue pendiente, así como la ingestión directa de métricas propietarias de relojes. Consulte las [clases de Health Connect](https://developer.android.com/health-and-fitness/health-connect/data-types) y el [contrato de sincronización](https://developer.android.com/health-and-fitness/health-connect/sync-data).

### Probar el APK en un teléfono

1. Use un teléfono Android con Health Connect operativo y una cuenta de VANT de prueba. Descargue el APK `sideloadDebug` de esta entrega. Por USB, habilite depuración y confirme la huella de la computadora. Instale con `adb install -r app-sideload-debug.apk`. Este APK tiene firma de depuración.
2. Empareje el APK con el servidor de pruebas por HTTPS. Para ese servidor independiente habilite `VANT_HEALTHSYNC=1` y `VANT_HEALTH_CONNECT=1`, configure `VANT_HEALTHSYNC_KEY` y utilice un `DATA_DIR` exclusivo de pruebas. Use un perfil desechable y registros de prueba.
3. En **Ajustes → Integraciones → Compartir con Health Connect**, elija las categorías y pulse **Autorizar y sincronizar**. Conceda una parte de los permisos para validar que las categorías restantes siguen funcionando. Si aparece **Continuar sincronización**, mantenga la app abierta y pulse el botón hasta completar las páginas. Active permiso de historial solo para ensayar la importación ampliada.
4. Compruebe la recepción en VANT y contraste fecha, origen, duración, vueltas y muestras con el registro de prueba en Health Connect. Para una serie superior a 256 puntos, verifique las páginas consecutivas y el total de muestras mediante la API privada del atleta.
5. Durante una carga, corte y restaure la red. Reintente y compruebe que el conteo de series no se duplica. Edite y borre una sesión en la aplicación de origen que la escribió, vuelva a sincronizar y compruebe que el cambio llega a la misma cuenta. Retire un permiso de Android y repita.
6. Desconecte el envío y confirme que se conserva el historial importado. Para probar borrado, utilice exclusivamente la cuenta desechable. Desactive `VANT_HEALTH_CONNECT` en el servidor si necesita parar nuevas cargas.

Para reproducir una compilación Android sin CocoaPods use Node compatible con el repo, Java 21, Android SDK 36 y las dependencias del lockfile. Desde `frontend` ejecute `VITE_MOBILE=1 npm exec -- vite build`, `node scripts/check-season-clock.mjs dist`, `node ../scripts/catalogue/stage-media.mjs dist`, `npm exec -- cap sync android` y `node scripts/check-mobile-bundle.mjs`. Desde `frontend/android` ejecute `./gradlew --no-daemon --max-workers=2 :app:testSideloadDebugUnitTest :app:assembleSideloadDebug`. En la Mac de esta prueba, Gradle se recuperó de un fallo de HotSpot/G1 usando `JAVA_TOOL_OPTIONS=-XX:+UseSerialGC`. El procedimiento oficial para preparar los paquetes está en [SDK Manager](https://developer.android.com/tools/sdkmanager).

### Estado del segundo corte

Pasaron 30 pruebas dirigidas de API y una prueba adicional del flujo en primer plano. Esta última conecta el emisor de la app con el backend local, reconstruye 600 muestras y procesa el borrado que devuelve Changes API simulado. Pasaron 62 pruebas dirigidas de frontend, la compilación web y 135 pruebas JVM de Android. La comprobación de OpenAPI pasó con 215 operaciones. La validación del transporte usó páginas, permisos y fallos de red simulados y datos sintéticos. La comprobación por ADB no encontró teléfonos ni emuladores conectados. Falta validar en un teléfono la autorización, recepción y recuperación reales en primer plano. WorkManager y la sincronización con la app cerrada quedan después de ese ensayo. El entorno de compilación con Java 21 y SDK 36 está preparado. El APK de prueba se generó con la variante `sideloadDebug` y el paquete `ch.duartesantos.opengym.test`. Ninguna prueba acredita por sí sola las métricas que un reloj específico escribirá en el teléfono.

## Primera entrega · Evidencia histórica

Las secciones restantes conservan el estado de fase A. La política y el lector de la segunda entrega expuestos arriba sustituyen las limitaciones iniciales de Android.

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
