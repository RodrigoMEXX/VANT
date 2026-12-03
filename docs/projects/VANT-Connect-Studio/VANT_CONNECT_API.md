# Contrato de VANT Connect

## Subida de HealthySync

`POST /api/apple-health/sync`. En despliegue con subruta, HealthySync recibe la URL base incluyendo esa subruta. Su propio cliente agrega el endpoint.

- `Authorization: Bearer <token emitido por VANT>`, `Content-Type: application/json`, `X-Device-Id` coincidente con `device_id`. HealthySync también envía `X-App-Version`.
- Se reciben `schema_version` 1 o 2, `source` igual a `ios-healthkit`, UUID de exportación y dispositivo, fechas de generación y rango con zona, zona IANA y las matrices `metrics`, `workouts`, `deletions`. **Save and Test** manda un lote vacío v1. Los lotes reales v2 contienen hasta 100 registros en el cliente v1.0.6. VANT limita cada petición a 256 KiB y 500 registros.
- Respuesta compatible `200 {"ok":true,"received":0,"duplicates":0,"deleted":0}`. Se rechazan credenciales revocadas o invalidadas por un cambio de versión de sesión y lotes estructuralmente inválidos con 401 o 422. Exceso de tamaño produce 413 y límites de tráfico 429. Los registros de un tipo fuera de consentimiento, valores de unidad incompatible y campos médicos ajenos se descartan. GPS y metadatos arbitrarios quedan excluidos.
- Los reintentos conservan el UUID de lote. Se aplican actualizaciones posteriores del mismo identificador, y las eliminaciones del dispositivo de origen generan una marca de borrado. La misma identificación autenticada limita todo al propietario.

## PWA

Todos estos endpoints requieren sesión del propietario. El token de solo subida carece de permisos para llamarlos.

| Verbo y ruta | Función |
|---|---|
| `GET /api/healthsync?days=30&page=1&through=YYYY-MM-DD` | Estado, tendencia, fecha de datos, fuentes observadas e historial de 50 entrenamientos por página |
| `GET /api/healthsync?status=1` | Estado ligero, categorías consentidas, recepción/medición más recientes y verificación del código actual. Excluye muestras e historial |
| `GET /api/healthsync/batches` | Recibos de ingestión del atleta, hasta 100 por página. Permite filtrar por hora de recepción y UUID de exportación |
| `GET /api/healthsync/workouts?from=YYYY-MM-DD&through=YYYY-MM-DD&after=cursor` | Hasta 250 entrenamientos por página y su vínculo privado con la sesión registrada. Los filtros y el cursor son opcionales |
| `GET /api/healthsync/samples?type=hrv_sdnn&page=1` | Hasta 100 muestras individuales o agregadas por página y tipo |
| `POST /api/healthsync/connect` | Consentimiento explícito y categorías; genera o rota el token y devuelve URL base |
| `POST /api/healthsync/disconnect` | Revoca el token y conserva datos |
| `POST /api/healthsync/workout-link` | Guarda o quita la relación privada con una rutina propia |
| `POST /api/healthsync/completed-workout-link` | Recibe `{id, workoutId}` y guarda la elección del propietario cuando existen varias coincidencias de fuerza. Responde 409 si otro entrenamiento de Salud ocupa la sesión |
| `DELETE /api/healthsync` | Revoca la conexión y elimina los datos del módulo |

Los entrenamientos y muestras consultables incluyen `integrationProvider`, `platform` y `receivedAt`. El nombre y el identificador de la aplicación de origen se incluyen cuando Apple Health los proporciona.

### Conciliación de lotes

La consulta devuelve `{ through, more, batches }`. Para revisar una exportación, utiliza `from` y `through` en milisegundos Unix de recepción en VANT, o filtra por `exportId`. En la primera página puedes omitir `through` y reutilizar el valor devuelto en las páginas siguientes. Con `more: true`, incrementa `page` a partir de 1.

Cada recibo contiene `exportId`, `receivedAt`, los contadores originales `received` y `duplicates`, y `reconciliation` con tres grupos: `metrics`, `workouts` y `deletions`. En cada grupo, `submitted = accepted + duplicates + discarded`. `reasons` desglosa los descartes por causa, como `scope_disabled`, `invalid_unit`, `invalid_workout`, `outside_retention`, `stale_record` o `different_device`. Una baja aceptada puede crear una marca de borrado antes de recibir el registro. Por compatibilidad, el contador original de duplicados incluye casos que el recibo clasifica como registros anteriores o ya borrados.

Los reenvíos con el mismo UUID de exportación y dispositivo conservan el recibo inicial. Los recibos anteriores a la migración devuelven `reconciliation: null`. La consulta cubre los últimos 45 días. VANT purga los recibos caducados al ingerir lotes y borra los del atleta cuando este elimina sus datos de Salud. El recibo omite valores, identificadores de muestras, nombres de dispositivos y credenciales.

Compara los recibos con el recuento de cada lote que HealthySync reportó como enviado. El registro empieza al aceptar un lote autenticado y estructuralmente válido. Las pruebas de conexión vacías, los errores HTTP y los envíos que nunca llegaron quedan fuera de ese recuento.

Contrato upstream [Swift y FastAPI v1.0.6](https://github.com/megabyte0x/healthysync/tree/73c7494c6446a12ba3fd9998b0a5b091893bde36).
