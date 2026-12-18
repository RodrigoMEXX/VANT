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

El ensayo usa directorios temporales. Guarda un punto anterior a la sesión extra y a la revocación. Reabre el candidato compatible con los archivos posteriores de cuentas, grants y entrenamiento, aplicando la pausa de altas. Verifica que la sesión sigue disponible para el atleta y el coach revocado sigue recibiendo 403. El ensayo copia los archivos completos más recientes sobre la base del respaldo. La recuperación real exige reconciliar escrituras posteriores y coordinar cuentas, grants, perfiles, SQLite de HealthSync, su clave y los adjuntos. Esos pasos, los fallos durante la recuperación y la ejecución en Railway quedan como aceptación de VANT-007 antes del alta pública. En una recuperación real, preservar el conjunto posterior de archivos y la copia coherente de HealthSync, su clave y adjuntos antes de mover la pareja web/API. Un respaldo que antecede una revocación requiere reconciliar esa revocación antes de restablecer acceso.

### Evidencia de remediación

- Node 22.23.1. Ejecutadas 62 pruebas dirigidas de API. Todas pasaron. Incluyen los casos del PR #2, HealthSync, Watch Relay, OpenAPI, integridad de sesiones y rendimiento del entrenador.
- Ejecutadas 107 pruebas de frontend en diez suites. Todas pasaron. Tras retirar la última referencia de la vista previa, el build volvió a pasar, las dos suites de ficha y fotos del coach pasaron 21 pruebas y OpenAPI pasó cuatro comprobaciones. La referencia web se verificó con `node scripts/build-api-docs.mjs --check`.
- La prueba de fallo sustituye temporalmente por un directorio la ruta de cada almacén, de uno en uno. Verifica que una escritura fallida en organización conserva el estado previo y que una escritura fallida en cuentas después de revocar el grant deja la operación reintentable. El perfil final conserva el mismo ID y sus registros.
- Riesgos residuales. Los proveedores sin identidad o enlace común pueden traer copias que requieren reconciliación posterior. El export de HealthSync contiene lo que la retención aún conserva. Los PDF ya descargados y las pantallas ajenas a la sesión activa no se pueden revocar. El control de impresión local aplica a la PWA candidata y requiere actualizar clientes antiguos. Falta validar en PWA instalada en iOS y Android, reloj real, escritorio, mala red, accesibilidad y tiempo hasta el primer guardado.


### Remediación final de los tres P1

| Hallazgo | Evidencia y criterio de cierre local |
|---|---|
| Guardado | La API coteja cada entrenamiento y las bajas explícitas con el documento serializado antes de escribir. Devuelve 422 sin cambiar el servidor si se perdería contenido solicitado. ID o clave histórica de fecha e inicio en API, marcas y recuperación. Las pruebas cubren creación, edición, adición de series, copias sin ID, reintentos, rechazo de sobrescritura y conflictos de revisión y marcas. Si una edición local pierde una conciliación 409, se guarda en la copia local existente antes de reintentar. La conciliación conserva una sola sesión activa por identidad. |
| Transporte HealthSync | El origen configurado por sí solo es insuficiente. Las rutas de HealthSync y la exportación gestionada con ese almacén exigen HTTPS acreditado. El panel del coach omite las importaciones de HealthSync e indica indisponibilidad si el transporte no se acredita. Historial y exportación del titular siguen disponibles con Free o Premium vencido bajo HTTPS. Las conexiones e importaciones nuevas conservan su control Premium. |
| Relay de relojes | Revisión de los eventos de Zepp, Apple Watch, Wear OS y Garmin en sus emisores y en el consumidor. Se filtran `hr` y `restHr` en los eventos mixtos y los `setHr` de solo sensores se acusan sin aplicarlos. Se conservan la ejecución propia, el histórico y los eventos que el relay aceptó cuando el derecho estaba vigente. La regresión de Zepp usa su forma `setDone` con pulso, carga y repeticiones. |

En Railway, web y API requieren el mismo `VANT_HTTPS_PROXY_TOKEN` de 32 bytes aleatorios en hexadecimal minúsculo, distinto de la clave de almacenamiento. Solo web recibe `VANT_TRUST_EDGE_HTTPS=1` cuando su acceso externo llega exclusivamente por el edge HTTPS. Nginx sobrescribe la prueba y el esquema que recibe la API. El API y el tráfico hacia él deben quedar en la red privada. La validación local usa el formato de encabezados documentado y el entorno Railway candidato queda pendiente. [Edge y HTTPS de Railway](https://docs.railway.com/networking/public-networking/specs-and-limits) · [Red privada de Railway](https://docs.railway.com/networking/private-networking/how-it-works)

Evidencia final local con Node 22.23.1. Pasaron 76 pruebas relacionadas de API, 297 de PWA y 35 del código de Zepp con dependencias de la caché local. Tras revisar el diferencial, pasaron 5 comprobaciones de API y 58 de PWA sobre la salida final. El build de PWA y el contrato OpenAPI se verificaron. Un proxy TLS sintético con certificado local verificó el rechazo de la cadena no confiable y de HTTP directo, y la lectura por HTTPS autenticado. El simulacro de empaquetado usa los archivos declarados en ambos Dockerfile. La validación en contenedores Railway y con relojes físicos sigue pendiente.

### Pruebas físicas con Rodrigo

1. En dos PWA con cuentas sintéticas, crear una sesión complementaria offline, editar una histórica sin ID y añadir series. Repetir el envío y provocar una edición concurrente. Verificar contenido, una sola sesión por identidad y recuperación local de la edición desplazada. Confirmar que la sesión prescrita sigue primero, sin cambios en plan ni cumplimiento.
2. Con HealthSync en el entorno aislado, verificar historial, muestras y exportación en Free tras retirar Premium. Comprobar que un intento HTTP directo se rechaza, que el edge HTTPS permite leer y que la cuenta Free pierde las conexiones e importaciones nuevas.
3. Con Zepp ya vinculado, registrar una serie con Premium y otra tras retirarlo. Comprobar que ambas conservan repeticiones y carga y que el histórico conserva su pulso. La serie nueva debe quedar sin pulso. Repetir en el reloj nativo disponible.
4. Con el coach en la ficha consentida, revocar desde el atleta. Verificar que la ficha se vacía al detectar la revocación, la API corta lecturas nuevas y el atleta conserva el histórico.


### Remediación de la primera validación física

- Los atletas que ya habían autenticado su cuenta pueden continuar con su copia local cuando falla la red. La copia debe pertenecer a la cuenta actualmente autenticada en el dispositivo. La API conserva el control de acceso cuando responde y el rechazo de una sesión vuelve a bloquear las vistas. Owner y coach requieren verificación para abrir sus paneles.
- La ficha Owner presenta el estado efectivo, las fechas, el coach acreditado y el historial. Cada alta y retirada usa el endpoint existente con confirmación y prueba de identidad. La acreditación y el consentimiento siguen siendo pasos separados.
- El botón **Corregir** lleva el foco al campo anómalo de la serie. Las rutinas personales se gestionan desde una entrada secundaria. La selección de ejercicios y la aplicación del borrador son explícitas. La eliminación de una rutina conserva sus entrenamientos y el plan prescrito.

#### Reprueba física en el staging existente

1. Con un atleta ya autenticado en la PWA, inicia una sesión y activa modo avión. Añade series y cierra la PWA. Reabre sin red, termina la sesión y confirma que sigue en el historial local. Reconecta y compara las series y el identificador en un segundo dispositivo. Repite con una edición concurrente y verifica la recuperación local. Comprueba que una sesión expresamente revocada pierde el acceso al reconectar.
2. En el panel Owner, asigna Premium a Free con fecha de inicio y vencimiento. Revisa el historial, cancela una retirada y luego confírmala con reautenticación. Acredita EDA para un coach autorizado y verifica que el atleta todavía debe consentir. Comprueba que coach y atleta no tienen acceso al panel Owner.
3. Provoca la advertencia de peso y pulsa **Corregir**. Corrige el campo enfocado y confirma la serie. Desde el programa EDA entra en **Rutinas personales**, elige varios ejercicios, confirma, aplica, vuelve al programa y repite la rutina desde su menú. Elimínala y confirma que su ejecución permanece en el historial y la prescripción sigue al frente.

Pasaron 39 pruebas de API y 83 de PWA, además de 14 comprobaciones finales de acceso y guardado offline. El build de PWA y OpenAPI se comprobaron localmente.

La reprueba física sigue pendiente. El entorno conserva su volumen anterior y el alcance de VANT-007 sigue vigente.


#### Ajuste posterior a la reprueba

- La alerta de peso alto en kg ofrece cambiar a libras. Cuando el valor en lb parece haber sido tecleado en kg, ofrece cambiar a kilogramos. El cambio conserva el número tecleado en la nueva unidad del ejercicio, corrige solo la serie y deja el registro pendiente de confirmación.
- El editor personal permite modificar en línea las series, repeticiones, carga y RPE objetivo. El editor completo sigue disponible para opciones avanzadas, como pirámides y circuitos. Las rutinas prescritas quedan fuera de estos recorridos.

#### Editor rápido adaptable y confirmación flotante

- Fuerza permite editar series, repeticiones, carga y un objetivo RIR o RPE. Carrera permite editar series, repeticiones, distancia en metros o duración en segundos y un objetivo RPE o ritmo en min/km. El catálogo orienta el formato inicial y el atleta puede corregirlo para ejercicios personalizados.
- La dosis de carrera se conserva al abrir la sesión y al guardar ajustes compatibles desde el editor completo. Las rutinas previas conservan su configuración hasta que se edita la dosis. Los bloques avanzados siguen usando el editor completo.
- El selector permite desplazar el contenido detrás de un botón circular de confirmación con contador, contraste por tema y alternativa sólida. Las comprobaciones locales cubrieron 101 pruebas dirigidas, el build y la posición en Chrome al inicio, durante el desplazamiento y al final de la lista.
- Reprueba física dirigida. Guarda fuerza con RIR 0 y después RPE 8. Abre una carrera de 4 series con 3 repeticiones de 500 m a 4:30 min/km y otra configurada por tiempo y RPE. Reabre el editor para comprobar las dosis. Selecciona varios ejercicios en ambas vistas, desplaza la lista y confirma en tema claro y oscuro desde las PWA de iOS y Android.

#### Pulido de cardio, técnica y editor completo

- El formato Cardio usa las mismas dosis de duración, RPE y descanso que el workspace de coach y añade una zona objetivo opcional de 1 a 5 según la escala de VANT. La zona es un objetivo de la rutina y no una muestra biométrica. Carrera conserva la dosis por distancia o tiempo y permite cambiar de formato desde el editor rápido.
- La vista previa de las rutinas personales y las filas del editor rápido abren la animación y los pasos de técnica disponibles al tocar la miniatura. La confirmación flotante usa el teal de VANT. Aplicar y abrir lleva al editor completo tras guardar el borrador en el dispositivo.
- Reprueba física dirigida. Alternar Carrera y Cardio, guardar 25 min en zona 2 y abrir la vista previa y el entrenamiento. Tocar la miniatura y cerrar la técnica para volver a la vista previa. Comprobar el paso directo al editor completo desde una rutina nueva y otra editada, y revisar el contraste del botón de selección en ambos temas.

#### Formatos del entrenador en el editor rápido

- Cada ejercicio admite fuerza, pliométricos, balísticos, isométricos, sprint, running, por distancia y cardio. Los campos siguen la dosis de cada formato del workspace, con RIR o RPE para fuerza, tiempo o distancia y ritmo para running y zona objetivo para cardio. Sprint permite intensidad, pérdida de velocidad y registro opcional del tiempo por repetición.
- Las miniaturas del editor conservan 44 px de área táctil. Cada título puede ocupar varias líneas con 12 px de separación, sin marcador visual de lista. Chrome verificó el diseño en claro y oscuro a 280, 320 y 390 px.
- La reprueba física cubre un nombre largo, un isométrico con tiempo y carga, y un sprint con repeticiones, distancia y cronometraje. Los ejercicios del programa EDA siguen su propio editor de prescripción.
