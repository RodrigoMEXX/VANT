# VANT Analytics · API de rendimiento individual

`GET /api/trainer/member/performance` devuelve agregados de rendimiento y los campos mínimos de sesión que permiten rastrear la carga. La ruta requiere autenticación y verifica `workouts` y `metrics` antes de leer los datos. Utiliza las mismas reglas de acceso del historial de [2A](./ANALYTICS_DATA_CONTRACT.md).

| Parámetro | Contrato |
|---|---|
| `id` | ID del atleta. |
| `from`, `to` | Fechas ISO inclusivas. Rango obligatorio de 1 a 366 días. El día final puede ser hoy. |
| `today` | Fecha local opcional, aceptada dentro del margen habitual del servidor para la fecha del cliente. La respuesta indica la fecha efectiva. |
| `timeZone` | Zona IANA de presentación opcional. No cambia la fecha almacenada que determina la pertenencia al rango. |

Ejemplo con datos sintéticos:

```http
GET /api/trainer/member/performance?id=atleta_demo&from=2026-11-13&to=2026-12-10&today=2026-12-11&timeZone=America%2FMexico_City
```

| Grupo de respuesta | Campos |
|---|---|
| Identidad | `athleteId`, `today`, `timeZone`, `dateBasis: "stored-date"`, `source: "synced-workouts"`, `version: "1.1.0"`. |
| Contexto | `range: { from, to, days, open }`, `loadUnit: "kg"`, `recordedUnit` (`kg`, `lb` o nulo), `permissions: { workouts, metrics }`. |
| Indicadores | `summary` contiene valores, muestras observadas y elegibles por métrica. Por ejemplo, `durationSeconds: { "value": 3900, "observed": 2, "eligible": 3 }`. |
| Cobertura | `coverage.status` y conteos de sesiones, parciales, registros sin fecha, series de calentamiento excluidas, lados y modos desconocidos. |
| Evolución | `timeline[]` con ventana de cada semana, estado y agregados de sesiones, segundos y volumen. Cada elemento de `exercises[]` identifica una variante, su unidad de carga normalizada y los puntos diarios. La muestra de e1RM incluye carga, reps, RIR y procedencia. |
| Carga interna | `trainingLoad` incluye el resumen, parejas día/semana, distribución por modalidad, comparación y evidencia mínima por sesión. |
| Comparación | `comparison.range`, `comparison.status` y `metrics` con valor previo, delta y porcentaje cuando existe base comparable. |

Los parámetros `history`, `before`, `cursor` y `limit` son inválidos aquí. El cálculo incluye toda la ventana. Para ver los registros subyacentes, consulta la API paginada de historial con el rango correspondiente.

Errores relevantes: 400 para rango o parámetros inválidos, 401 al caducar la sesión, 403 si falta un permiso para una conexión conocida, 404 para un atleta desconocido o una conexión invisible y 429 al superar el presupuesto existente. Se usa `Cache-Control: no-store`. El servidor no devuelve notas, planes, registros completos, ni información de wearables con los agregados.

## Carga interna 2D

`trainingLoad.version` es `1.0.0`. El resumen aporta `unit`, `load`, `averageRpe`, `recorded`, `evaluated`, `withDuration`, `observed`, `coverage`, `undated` y `status`. Los estados son `unavailable`, `empty`, `insufficient`, `subtotal` y `complete`. `daily[]` y `weekly[]` identifican su intervalo con `from` y `to`. `modalities[]` identifica la clasificación con `id`. Cada grupo incluye el mismo resumen de sus muestras. El cero y el dato nulo son distintos.

`sessions[]` contiene `historyKey`, `date`, `start`, `name`, `partial`, `modality`, `durationSeconds`, `rpe`, `recordedAt`, `source` y `sessionTrainingLoad`. En la ficha se puede consultar ese cálculo individual y abrir el día correspondiente en la pestaña de historial. La ampliación no expone series, notas ni detalles de planes a través de la métrica de carga. La ruta y los grants son los vigentes para Rendimiento. La respuesta puede conservar la sección autorizada del [contrato de adherencia 2C](./PLANNED_VS_EXECUTED_CONTRACT.md).
