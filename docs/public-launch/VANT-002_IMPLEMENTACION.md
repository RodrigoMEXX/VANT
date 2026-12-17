# VANT-002 · Candidato cerrado

Base revisada `40837a58d6f92792ab346ced1ca48d5d398c77af`. El PR requiere revisión independiente y aprobación de Rodrigo.

## Operación del candidato

- `VANT_MANAGED_ACCESS=1` mantiene el modelo de roles y grants. `VANT_ACCOUNT_POLICY=1` habilita las operaciones de transición, acreditación y consentimiento. `VANT_PUBLIC_SIGNUP` vale cero por defecto y se queda en cero fuera de pruebas sintéticas. En la política candidata, OIDC sigue sirviendo cuentas existentes y el alta OIDC permanece cerrada.
- Una cuenta histórica restringida puede iniciar la transición desde su propia sesión y aportar la misma prueba de identidad usada para cambiar sus credenciales. Se preserva el perfil. La transición termina cualquier grant histórico que aún figure activo pero sea inválido. Un nuevo vínculo exige un código vigente y consentimiento para el coach.
- Owner reautenticado registra una acreditación EDA por atleta y coach, o un derecho Premium independiente en `POST /api/admin/account-rights`. Enviar motivo estructurado, vigencia cuando aplique y prueba de identidad. La operación devuelve el ID a usar para una revocación. La precarga de acreditaciones reales se reserva a un proceso operativo separado. Un vínculo preexistente conserva su acceso y alcance anteriores hasta que el titular confirme el nuevo consentimiento.
- El registro de derechos queda en `db.json` y usa su persistencia y respaldo habituales. Los grants y consentimientos versionados quedan en `org.json`. Los derechos se evalúan al leerlos, con hora del servidor. El contenido asignado se conserva sin hacer editable la prescripción. La exposición de ese contenido tras desvincularse sigue pendiente de decisión comercial.
- Sesiones complementarias y rutinas personales se guardan con el flujo existente. Las ocurrencias prescritas conservan su enlace y su propia adherencia. La vista del coach usa las categorías consentidas y no agrega Readiness a través del consentimiento EDA. Smart Merge entre fuentes distintas, programas adquiridos, precios y catálogos siguen pendientes.

## Pausa y reversión

Pausar nuevas altas con `VANT_PUBLIC_SIGNUP=0`. Comprobar que una sesión independiente ya creada pueda iniciar sesión, recuperar acceso y escribir. Conservar el par web/API probado y verificar restauración de respaldos sintéticos. La versión anterior a VANT-002 no reconoce las cuentas independientes, por lo que la recuperación después de admitir altas requiere una versión compatible hacia adelante. No restaurar un respaldo histórico sobre escrituras posteriores.

## Aceptación pendiente

La validación en dispositivos físicos, VANT-003 y la revisión completa de privacidad y revocación de VANT-005 siguen siendo puertas de salida. Medir el primer guardado con usuarios nuevos en un entorno existente autorizado. Verificar la pareja web/API y capacidad dentro del gasto contratado antes de cualquier ampliación. Este candidato no autoriza despliegue ni apertura pública.

## Evidencia local

- API dirigida sobre gestión, sincronización, aislamiento, OpenAPI, ocurrencias, integraciones, Readiness y OIDC. 115 pruebas aprobadas. Tras el ajuste final de protección de ejercicios y rutinas, 7 pruebas dirigidas aprobadas, incluido un atleta sintético que se registra, se vincula, guarda una sesión extra y desvincula su cuenta.
- PWA. `npm run build` aprobado. Cinco suites dirigidas con 24 pruebas aprobadas en acceso, Plan, sesión, supervisión y rendimiento.
- La evidencia local usa volúmenes temporales, dos coaches sintéticos y flags de alta activados solo dentro del escenario de prueba correspondiente. Las cifras de dispositivos y tiempo hasta el primer entrenamiento quedan pendientes.

## Remediación del PR #2

- Un PUT supervisado que perdería sesiones incompatibles en el candidato responde 422 sin cambiar el perfil. El cliente conserva el estado local pendiente. Servidor y sincronización permite convertir las sesiones personales recuperables en sesiones complementarias libres con las mismas series. Después reintenta el guardado. El respaldo local sigue accesible desde Datos.
- El coach ve rutinas, sesiones y resúmenes de importaciones consentidos. Un enlace explícito de HealthSync a una ejecución guardada evita contar dos veces la misma sesión. Un vínculo solo a la rutina prevista sigue siendo insuficiente para deduplicar. El almacén de HealthSync se lee para el titular y se incluye en su exportación gestionada, con los registros que siguen bajo retención. Las muestras y dispositivos no entran en el resumen del coach.
- Nueva conexión e ingreso de HealthSync, recuperación derivada, Smart Sync, Readiness y los informes avanzados requieren Premium. El titular conserva históricos de entrenamientos, muestras y recibos, junto con sus opciones de desconexión, borrado y exportación. Los archivos importados a mano y las escrituras de entrenamientos propios conservan su ruta habitual. Smart Merge queda pendiente.
- El relay de reloj aplica Premium al emitir y canjear un código nuevo y al recibir nuevas muestras `setHr`. Los enlaces existentes siguen aceptando ejecución y registro propios, incluido peso introducido por el atleta. La muestra rechazada se confirma como retirada de la cola de reintento del dispositivo y el servidor devuelve su ID en `rejectedSensorIds`. El evento de entrenamiento sigue su camino. Los datos que ya estaban en el perfil o en la cola se conservan.
- Retirar consentimiento deniega nuevas consultas. Las fichas abiertas, el calendario de sesión y el editor de prescripción revalidan al volver a foco y cada 30 segundos mientras están visibles. Una denegación descarta la información y las peticiones de la ficha. Se retiró la vista previa «Ver lo que ve mi coach». La revocación no alcanza archivos que un entrenador ya exportó.
- La dosis comparable usa solo ocurrencias con ejecución vinculada y la adherencia se calcula sobre las prescritas. La carga observada se etiqueta como subtotal cuando faltan actividades comparables. Se suprime la comparación de carga entre periodos cuando falta esa cobertura.

### Aceptación del candidato cerrado

| Criterio | Estado |
|---|---|
| T01 | API sintética de alta independiente y guardado. Pendiente primer guardado en PWA instalada. |
| T02 | Denegación de Readiness, alta HealthSync y vinculación de reloj en Free. Historial y exportación HealthSync siguen disponibles. Informe PDF bloqueado en punto de entrada y en impresión. |
| T03 | Regresión local sobre acceso y prescripción gestionados. Pendiente continuidad física EDA. |
| T04 | Rutina EDA sin ejecutar, sesión extra, actividad importada y protección de rutina prescrita cubiertas en HTTP. |
| T05 | Dos atletas y dos coaches, lectura y escritura cruzadas denegadas en los recorridos dirigidos. |
| T06 | Alta Free y vínculo EDA con mismo ID, acreditación y consentimiento. |
| T07 | Revocación de consultas, limpieza de la ficha al detectar la denegación y conservación del historial. |
| T08 | Derecho vencido y derecho independiente que sobrevive a la retirada de EDA hasta revocarse. |
| T09 | Pendiente comercial. |
| T10 | Repetición de sesión propia y enlace explícito de HealthSync probados. Deduplicación entre fuentes sin enlace pendiente. |
| T11 | Rechazo 422 sin pérdida del registro local, recuperación de las series, fallo de los dos almacenes y reintento sintético. Pendientes dispositivos y red real. |
| T12 | Regresión local de sincronización y prescripción. Pendiente actualización entre versiones de PWA instaladas. |
| T13 | Autenticación local sintética. Selector de passkey y recuperación física siguen en VANT-003. |
| T14 | Inicio y Plan mantienen el programa prescrito como recorrido principal. Verificación física de accesibilidad y navegación pendiente. |
| T15 | Carga ausente y cobertura parcial explícitas. Sin convertir duración o pulso en carga cuando faltan datos comparables. |
| T16 | Pausa de altas verificada en API con cuenta existente operativa. |

### Ensayo de recuperación compatible

El ensayo usa directorios temporales. Guarda un punto anterior a la sesión extra y a la revocación. Reabre el candidato compatible con los archivos posteriores de cuentas, grants y entrenamiento, aplicando la pausa de altas. Verifica que la sesión sigue disponible para el atleta y el coach revocado sigue recibiendo 403. No se probó restauración operativa en Railway. En una recuperación real, preservar el conjunto posterior de archivos y la copia coherente de HealthSync, su clave y adjuntos antes de mover la pareja web/API. Un respaldo que antecede una revocación requiere reconciliar esa revocación antes de restablecer acceso.

### Evidencia de remediación

- Node 22.23.1. Ejecutadas 62 pruebas dirigidas de API. Todas pasaron. Incluyen los casos del PR #2, HealthSync, Watch Relay, OpenAPI, integridad de sesiones y rendimiento del entrenador.
- Ejecutadas 107 pruebas de frontend en diez suites. Todas pasaron. Tras retirar la última referencia de la vista previa, el build volvió a pasar, las dos suites de ficha y fotos del coach pasaron 21 pruebas y OpenAPI pasó cuatro comprobaciones. La referencia web se verificó con `node scripts/build-api-docs.mjs --check`.
- La prueba de fallo sustituye temporalmente por un directorio la ruta de cada almacén, de uno en uno. Verifica que una escritura fallida en organización conserva el estado previo y que una escritura fallida en cuentas después de revocar el grant deja la operación reintentable. El perfil final conserva el mismo ID y sus registros.
- Riesgos residuales. Los proveedores sin identidad o enlace común pueden traer copias que requieren reconciliación posterior. El export de HealthSync contiene lo que la retención aún conserva. Los PDF ya descargados y las pantallas ajenas a la sesión activa no se pueden revocar. El control de impresión local aplica a la PWA candidata y requiere actualizar clientes antiguos. Falta validar en PWA instalada en iOS y Android, reloj real, escritorio, mala red, accesibilidad y tiempo hasta el primer guardado.
