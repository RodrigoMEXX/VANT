# VANT Smart Merge v1.0

Implementación del 14 de diciembre de 2026 en `codex/vant-smart-merge`. La auditoría del paquete partió de `pilot` en `b29ce449`. El trabajo reutiliza `763d149497e7a88f60efe1d301fce65907b528ae`, la revisión registrada después del despliegue de VANT Connect 2.0, para conservar los canales Apple Health, HealthySync y Health Connect. La rama `pilot` y la copia de trabajo principal quedaron intactas.

## Implementación

- El servidor vincula actividades importadas con ocurrencias verificables del atleta. Usa el horario local, la disciplina, la revisión vigente al comenzar el entrenamiento y, cuando existen, el intervalo del registro de VANT y los totales comparables de la sesión.
- Vincula automáticamente los candidatos inequívocos. Una actividad ambigua puede sugerir hasta tres ocurrencias concretas. El atleta puede confirmar, rechazar, corregir o desvincular. Las decisiones persisten tras refrescar o reimportar. La detección de competencia posterior deja disponible la revisión.
- La relación vive en una tabla SQLite aditiva con invariantes de unicidad por atleta, actividad y ocurrencia. La ingesta confirma el lote aunque falle la reconciliación. La tabla guarda metadatos de asociación y conserva la separación de las fuentes cifradas. Al borrar o purgar el registro de origen se limpia su relación. La revocación elimina las asociaciones del proveedor correspondiente y conserva los registros importados de acuerdo con la política del canal. Cada proveedor requiere su propio consentimiento y conexión vigentes.
- El calendario y el detalle presentan la evidencia externa en la sesión existente. Historial, estadísticas e informes usan la proyección canónica en los rangos cubiertos. Para fuerza, el registro de VANT conserva la autoridad sobre series, repeticiones, peso y esfuerzo. Los datos faltantes se omiten.
- El editor permite indicar una hora local y duración y distancia totales de la sesión. Los totales se usan cuando se indican explícitamente. Las revisiones históricas existentes conservan su prescripción original.
- Las métricas visibles son fecha y hora de inicio, fuente, duración, distancia, ritmo global, frecuencia cardíaca media o máxima y energía activa, según disponibilidad real. Smart Merge conserva los datos originales en sus canales de origen y proyecta resúmenes para el atleta. Las mediciones de copias quedan en sus fuentes y se usa un registro canónico por actividad, sin sumar ni combinar campos entre copias.

## Validación

- Pasaron 50 pruebas dirigidas de API con Node 22, HTTP local y SQLite temporal. Suites ejecutadas desde la raíz con `node --test api/test/{smart-merge,healthsync,health-connect,health-connect-foreground,health-connect-series,openapi-routes,server-readiness,trainer-agenda,trainer-occurrences,trainer-program-schema,trainer-workout-history}.test.js`.

- La prueba de API nueva comprueba candidatos con y sin hora, dobles sesiones, revisión histórica, sesión nativa de fuerza, ecos de VANT, unicidad por ocurrencia, aislamiento, rechazo persistente, duplicados entre proveedores, revocación, eliminación y restauración de una copia SQLite sintética. Tras restaurar, vuelve a leer el vínculo manual y prueba que apagar la función deja disponible la actividad en la API anterior.
- Las tres suites de frontend de `healthsync-workouts`, `health-connect` y `health-read` pasaron 72 pruebas. Incluyen un registro de carrera de VANT vinculado que se cuenta una vez y otra carrera que permanece independiente.
- `npm run build` en `frontend` completó. Vite emitió advertencias por tamaño de algunos paquetes e importaciones mixtas. `node scripts/build-api-docs.mjs --check` confirmó los 217 endpoints y 37 esquemas de la documentación.

## Límites y pendientes del piloto

- El coach conserva las proyecciones actuales. El consentimiento existente se concede por proveedor para el atleta y carece de un alcance explícito para compartir evidencia de reloj con el coach. El indicador y las métricas Smart Merge quedan en la vista del atleta. Readiness, demanda, adherencia verificada y VANT Status conservan sus reglas actuales.
- Sin un historial de ocurrencias verificable, el dato sigue disponible como actividad independiente. La reconciliación automática se ejecuta con nuevas importaciones y cambios de estado, con ventanas acotadas. No se ha corrido un backfill masivo. La vista general recupera la proyección Smart Merge de los últimos 31 días. Las consultas por fecha admiten rangos de hasta 370 días en el cliente y segmentan las consultas. Una respuesta superior a 1.000 actividades requiere acotar el rango.
- Cada ocurrencia admite un vínculo activo. La v1 no agrega grabaciones separadas como calentamiento y series, ni extrae el rendimiento de intervalos o estaciones. Los consumidores fuera de esta proyección conservan la cobertura anterior. Los recaps y la experiencia de coach requieren validación específica antes de ampliar su alcance.
- Falta una sesión de aceptación en iPhone/PWA y Android físicos, incluidos estados de mala conexión y correcciones desde la interfaz. También falta medir falsos positivos y rechazos en un piloto autorizado. No se ejercitó cada caso M01–M30 como prueba de extremo a extremo independiente.

## Railway y reversión

Estado de entrega local. La revisión sigue pendiente de autorización para publicar y desplegar.

1. Antes de desplegar, confirmar las revisiones activas en Railway, guardar sus IDs y confirmar disponibilidad de restauración. Las referencias del despliegue anterior son `c5d027f4-2446-4011-8cff-13e0d3facf29` para API y `77e602ea-fe2b-467f-98b3-5ff9bc33fb22` para web, ambas asociadas a `763d1494`. Si Railway ya desplegó otra revisión, guardar esa revisión como punto de reversión.
2. Desplegar el commit exacto de la rama independiente en ambos servicios con `VANT_SMART_MERGE=0`. Verificar salud de API, carga de la PWA y rutas existentes. Para un piloto consentido, configurar primero `VANT_SMART_MERGE_OWNERS` con los IDs autorizados y después activar `VANT_SMART_MERGE=1`. Una lista vacía con el flag activo permite todos los perfiles elegibles.
3. En el piloto, importar una carrera inequívoca, dos sesiones del mismo tipo para revisar ambigüedad y una actividad sin plan. Verificar el calendario, el historial, el informe, la persistencia de rechazo y el funcionamiento del registro manual. Comparar los conteos agregados de vínculos, revisiones, independientes y correcciones. Usar datos sintéticos o cuentas autorizadas.
4. Para una reversión funcional, poner `VANT_SMART_MERGE=0` y aplicar el cambio en el servicio API. La tabla queda disponible para reactivar la función y los registros de entrenamiento permanecen disponibles por los canales previos.
5. Para revertir binarios o configuración, restaurar el despliegue anterior de API y web. Railway restaura la imagen y variables del despliegue dentro del plazo de retención. Fuera de ese plazo, usar **Redeploy** de la revisión anterior con su configuración registrada. Mantener el volumen de datos durante la reversión del código. [Acciones de despliegue de Railway](https://docs.railway.com/deployments/deployment-actions)
