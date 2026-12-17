# VANT Analytics · Contrato de historial deportivo v1

Paquete 2A, tarea 2.1. El contrato cubre los entrenamientos sincronizados que el atleta comparte. Usa la ruta existente `GET /api/trainer/member`.

## Consultar el historial

| Parámetro | Comportamiento |
|---|---|
| `id` | Identificador del atleta. La autorización se resuelve con la cuenta autenticada y los grants activos. |
| `history=profile` | Carga inicial de la ficha con la primera página estable. Incluye las demás secciones de la ficha según sus permisos habituales. |
| `history=stable` | Consulta únicamente el historial. Admite una primera página o una continuación. |
| `from`, `to` | Límites inclusivos en formato `YYYY-MM-DD`. Cada extremo omitido queda abierto. El filtro se aplica a `workout.d`, la fecha guardada en el registro. |
| `timeZone` | Zona IANA opcional para el contexto de presentación, por ejemplo `America/Mexico_City`. La zona acompaña la consulta y el cursor. La fecha guardada conserva su significado y la hora de inicio se devuelve como época Unix en milisegundos. |
| `limit` | Entre 1 y 100 registros por página. Valor predeterminado 20. |
| `cursor` | Copia exacta de `history.nextCursor`. Repite atleta, rango, zona y límite, con `history=stable`. |

La respuesta incluye `history.version`, `athleteId`, rango, zona, `dateBasis`, límite, orden, fuente, permisos efectivos de entrenamientos y notas, cobertura y cursor. `workouts.list` conserva la proyección de entrenamientos y añade `historyKey` para identificar filas, incluso cuando registros antiguos comparten la clave heredada. El modo estrecho incluye solo nombres de ejercicios y comentarios del entrenador referentes a los entrenamientos de la página. El modo ficha conserva las categorías autorizadas de la ficha, entre ellas las métricas, los planes y las mediciones.

### Ejemplo

```http
GET /api/trainer/member?id=atleta_demo&history=stable&from=2026-11-01&to=2026-11-30&timeZone=America%2FMexico_City&limit=20
```

Fragmento ilustrativo de `history`:

```json
{
  "version": 1,
  "athleteId": "atleta_demo",
  "from": "2026-11-01",
  "to": "2026-11-30",
  "timeZone": "America/Mexico_City",
  "dateBasis": "stored-date",
  "limit": 20,
  "order": ["date:desc", "start:desc:nulls-last", "id:desc"],
  "source": "synced-workouts",
  "permissions": { "workouts": "view", "notes": "off" },
  "coverage": { "status": "available", "records": 28, "partialRecords": 0, "missingStart": 2, "undatedRecords": 0 },
  "nextCursor": "<cursor-opaco-del-servidor>"
}
```

```http
GET /api/trainer/member?id=atleta_demo&history=stable&from=2026-11-01&to=2026-11-30&timeZone=America%2FMexico_City&limit=20&cursor=<valor-codificado>
```

`nextCursor: null` indica fin del recorrido. El campo heredado `workouts.next` queda en `null` en el contrato nuevo. Los clientes que omiten `history` siguen usando `before` y `workouts.next`, con el comportamiento histórico por día.

## Cobertura y datos faltantes

| Significado | Cómo leerlo |
|---|---|
| Valor cero | Un cero explícito en un campo de la serie, por ejemplo `sets[0].w: 0`, se conserva. Los totales heredados de la tarjeta siguen sus fórmulas previas y no sirven para imputar campos de origen. |
| Dato no registrado | Un campo de serie ausente o nulo queda sin valor. `start: null` indica que no hay una hora de inicio válida. Un registro sin fecha válida no entra en un rango por fecha y se contabiliza en `undatedRecords`, cuya pertenencia al rango se desconoce. |
| Dato no compartido | `coverage.status: "not-shared"`, `records: null` y ausencia de `workouts` cuando la ficha sigue autorizada para otras categorías. Las notas siguen su propio grant. |
| Dato parcial | La marca explícita `partial: true` se conserva en la sesión. La cobertura del rango es `partial` si hay sesiones parciales en el rango o registros sin fecha válida. `missingStart` cuantifica la falta de hora sin excluir las sesiones fechadas. |
| Historial sin registros | `status: "empty"` con `records: 0` en un perfil sincronizado sin registros fechados en el rango. Si todavía no existe un documento sincronizado, el estado es `unavailable` y `records` es nulo. |
| Historial disponible | `status: "available"` significa que el servidor tiene registros fechados y no detecta las condiciones de parcialidad anteriores. La cobertura se limita a los datos sincronizados en el servidor y no certifica cobertura de dispositivos, importaciones o entrenamiento real. |

## Orden, continuidad y permisos

- El orden es fecha descendente, inicio descendente con nulos al final e ID descendente en orden lexicográfico. Un empate completo en datos legados conserva el orden del documento almacenado y recibe un ordinal de presentación. `historyKey` es una clave de fila de esta lectura, no un identificador permanente de ocurrencias.
- El cursor está firmado, vence 30 minutos después de la primera página y queda ligado a la cuenta, el atleta, el rango, la zona, el tamaño de página, los permisos efectivos y las revisiones de los grants. No concede permisos y debe tratarse como opaco.
- El servidor verifica la autorización antes de leer el historial en cada petición, incluidas las continuaciones. Los movimientos de rol, pausa, revocación y las restricciones de gimnasio o de acceso administrado siguen las reglas vigentes. El modo estrecho no lee el documento deportivo si falta el permiso de entrenamientos.
- Cada página compara la huella de la proyección autorizada del rango. Con la misma huella y contexto, recorre exactamente las filas del rango sin omisiones ni duplicados. Un alta tardía, una edición o una eliminación que cambia esa proyección produce `409 stale-history-cursor`. Las altas fechadas fuera de un rango acotado no la invalidan. Los nombres de ejercicios forman parte de la huella. Los comentarios del entrenador se leen al servir cada página.
- `400 invalid-history-query` señala filtros inválidos. `400 invalid-history-cursor` señala un cursor inválido o de otro contexto. `409 stale-history-cursor` requiere comenzar el rango de nuevo y descartar resultados previos. `403` identifica el acceso conocido que terminó o perdió el permiso para continuar. `404` conserva el comportamiento para un perfil desconocido o sin relación visible.
- No se guarda una copia histórica por cursor. Cada petición reconstruye la proyección autorizada del rango leyendo el documento sincronizado actual. El costo crece con el tamaño del rango y los datos de sus sesiones. Con escrituras continuas dentro del rango puede ser necesario reiniciar varias veces. La interfaz ignora respuestas tardías y descarta los datos de la consulta anterior cuando cambia el atleta, el rango o la autorización observada.

## Consumo futuro por VANT Analytics Core

El camino interno es autorizar la categoría con las mismas reglas de la ficha, leer una versión coherente del documento sincronizado y ejecutar `readWorkoutRange(profile, range, { notes })` en `api/trainers/workout-history.js`. Esa función recibe un perfil ya autorizado y entrega todas las filas de la ventana, con cobertura. El cálculo futuro debe ejecutarse sobre ese conjunto en el servidor. Un consumidor de la API puede recorrer todas las páginas y reiniciar al recibir un conflicto. La primera página visible carece de cobertura suficiente para calcular agregados de un rango.

Las métricas, los planes, los datos personales y las notas conservan grants separados. Las actividades externas, la correspondencia definitiva con una ocurrencia y las fórmulas de analítica quedan fuera de 2A.
