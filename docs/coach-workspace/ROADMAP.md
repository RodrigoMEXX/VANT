# VANT · Roadmap de Coach Workspace y Performance Analytics

Propuesta para implementación en tareas separadas. Parte del [piloto reproducido y el checkout actual](./AUDIT.md#alcance-y-evidencia). Antes de implementar, fijar la rama objetivo y el conjunto de funciones disponibles en esa base. Las fases 1 y 2 usan la infraestructura actual. P0 indica bloqueo operativo o riesgo de lectura importante; P1 aporta capacidad principal; P2 depende de cobertura y adopción.

**Complejidad** baja para cambios locales con un contrato conocido, media para varias superficies o una política de datos, alta para cambios históricos, permisos o validación deportiva. Cada prueba se ejecuta con perfiles sintéticos.

## Fase 1 · Interfaz con datos existentes

**Estado del paquete 1A · 11 de diciembre de 2026.** Validado sobre el checkout de Fase 1, con base `4a679ebe` y sus cambios locales preexistentes.

- **1.1 · Verificada.** La búsqueda por nombre filtra en Atletas y Gimnasio. Ambos consumen el evento de `SearchField` mediante `event.target.value`.
- **1.2 · Completa.** Sesiones registradas y días previstos se leen por separado. El resumen indica la semana de cada atleta y explica el guion cuando falta un valor compartido. Las etiquetas de peso en kg y lb están cubiertas por pruebas.
- **1.4 · Completa para 1A.** El buscador precede a las solicitudes y al panel de personal. Los estados de carga, error con reintento, lista vacía y filtro sin resultados quedan diferenciados. Los enlaces de Inicio conservan la tinta teal de VANT, medida en 5.12:1 sobre el fondo claro del resumen.
- **Fuera de 1A.** La navegación y el constructor móvil de 1.3 ya existen en ese checkout. En 1.5 existe el enlace al plan con fecha. La identificación exacta de la sesión instalada y la adherencia verificable quedan pendientes en sus tareas respectivas.

**Estado del paquete 1B · 11 de diciembre de 2026.** Implementado en el checkout de Fase 1 y listo para revisión visual.

- **1.3 · Completa para 1B.** El shell existente conserva la navegación lateral, la barra inferior, Más y el cambio de espacio. El constructor mantiene accesibles el título, el estado de guardado y las acciones. En móvil permite editar por ejercicio y alternar con la hoja de cálculo conservando los valores. Se verificaron 320, 390, 768 y 1440 px en tema claro y oscuro.
- **1.4 · Normalización visual completada para 1B.** Inicio, Calendario, Programas y Ajustes comparten encabezados. Inicio y la ficha organizan los datos actuales en módulos. Se conserva el tratamiento de estados y permisos de 1A.
- **Pendiente.** La resolución exacta de la sesión desde la agenda (1.5) queda para 1C. La adherencia verificable y las métricas nuevas siguen en Fase 2.

**Estado del paquete 1C · 11 de diciembre de 2026.** La tarea **1.5** queda implementada para el plan instalado actual y lista para revisión visual.

- Inicio y Calendario usan la agenda proyectada desde el plan autorizado. El calendario tiene vista semanal, agenda móvil y filtros que se conservan junto a la fecha al volver. Las sugerencias abiertas aparecen con su propio estado y quedan fuera del total de sesiones confirmadas.
- El detalle abre la prescripción del turno instalado y vuelve a verificar los permisos. Si cambió la revisión o la identidad es ambigua, abre el plan del atleta con la fecha. El registro se presenta cuando existe una sola coincidencia supervisada con fecha prevista explícita, rutina y revisión compatibles.
- La agenda usa las fechas vigentes del plan. Sólo etiqueta la reprogramación cuando la respalda una solicitud aprobada que coincide con el calendario actual. La reconstrucción histórica, la identificación permanente de ocurrencias, las sesiones excusadas o vencidas y la adherencia verificable quedan en **2.3**.

| Tarea y prioridad | Problema → beneficio | Archivos y dependencias | Complejidad, riesgos y aceptación |
|---|---|---|---|
| 1.1 Reparar búsqueda · P0 | H1. Buscar por nombre funciona en directorio y gimnasio. | `frontend/src/views/Trainer.jsx`, `components/ui.jsx`, `lib/trainer-api.js`. Depende del contrato actual de `SearchField`. | **Baja.** Riesgo de afectar consumidores si se modifica la primitiva compartida. Aceptación: escribir y pegar filtra al atleta correcto, limpiar repone filas y se verifican ambos directorios. |
| 1.2 Corregir resumen y contexto de unidades · P0 | H3, H5. Ver actividad y plan semanal con una etiqueta fiel al dato; interpretar una alerta de peso en la unidad correcta. | `trainer/TrainerHome.jsx`, `trainer/dashboard/selectors.js`, `TrainerMember.jsx`, `lib/trainer-api.js`. Depende de los conteos y unidad ya proyectados. | **Baja.** Riesgo de presentar libres como previstos o días como sesiones. Aceptación: hechos y días previstos aparecen separados y con fecha; no se muestra 0 % sin base; un perfil en libras ve la unidad correcta; quedan visibles alertas que describen su propia ventana. |
| 1.3 Hacer operable el shell y constructor móvil · P0 | H2, H7, H9. Alcanzar todas las rutas, leer estado y asignar desde móvil. | `trainer/TrainerShell.jsx`, `trainer/trainer.css`, `ProgramEditor.jsx`, `ExerciseGrid.jsx`, `index.css`. Depende de la arquitectura UX y los tokens compartidos. | **Media.** Riesgo de perder atajos o romper layout del atleta. Aceptación: 320, 390, 768, 1440 px; sin acciones recortadas; foco visible y retorno; asignación y guardar visibles; tabla con scroll propio; links actuales operables. |
| 1.4 Estados, jerarquía y contraste · P1 | H7–H9. Distinguir carga, vacío y error; llegar a invitar, reintentar o limpiar filtros. | `Trainer.jsx`, `TrainerMember.jsx`, `TrainerHome.jsx`, `TrainerCalendar.jsx`, `CoachScheduleRequests.jsx`, `trainer.css`, locales. Depende de 1.1; coordinar tokens con 1.3. | **Baja/media.** Evitar falsa ausencia y no duplicar controles. Aceptación: render diferido, error y respuesta vacía se distinguen; reintento mantiene filtros; colores medidos en temas claro/oscuro, nombres y anuncios operables por teclado. |
| 1.5 Enlazar contexto desde la agenda · P1 | H4. Ir directamente a una sesión cuando su identidad ya es resoluble. | `TrainerHome.jsx`, `TrainerCalendar.jsx`, `dashboard/selectors.js`, `AthleteProgramSheet.jsx`, `AssignedPlanEditor.jsx`, `api/trainers/assigned-plan.js`. Depende del contrato vigente de consulta y variantes de plan. | **Media.** Riesgo de abrir una semana o sesión distinta tras una edición. Aceptación: abre el detalle correcto con identidad estable y permiso, conserva regreso y fecha; ante ambigüedad abre el plan con acción contextual; las sugerencias sin aceptar tienen estado explícito y quedan fuera del conteo de agenda confirmada. La reconciliación histórica entra en 2.3. |

Salida de fase: el flujo buscar → revisar → volver y el flujo programar → asignar son operables con los datos corrientes. El dashboard describe conteos existentes con sus límites.

## Fase 2 · Analítica deportiva fundamental

**Estado del paquete 2A · 11 de diciembre de 2026.** La tarea **2.1** está implementada y verificada en el checkout de Fase 1.

- El historial usa el contrato v1 con rango inclusivo, un cursor firmado y orden determinista por fecha, inicio e ID. La API mantiene la consulta antigua por fecha. Los permisos se comprueban en cada página y los cambios dentro del rango obligan a reiniciar la consulta.
- La ficha conserva los filtros al paginar, distingue la carga adicional y permite reintentar. El [contrato de datos](./ANALYTICS_DATA_CONTRACT.md) documenta cobertura, datos faltantes, límites y el acceso interno al rango completo para Analytics Core.
- Al cierre de 2A las tareas 2.2, 2.3 y 2.4 quedaban pendientes.

**Estado del paquete 2B · 11 de diciembre de 2026.** La tarea **2.2** está implementada y validada para revisión.

- Analytics Core v1 calcula sobre el historial completo autorizado. Publica definiciones, cobertura por indicador y series de fuerza con cargas normalizadas y variantes separadas. La ruta de Rendimiento exige los grants de métricas y entrenamientos.
- La ficha incluye períodos de 7, 28 y 90 días, rango personalizado, comparaciones válidas y evolución semanal y por ejercicio. Cada fecha del detalle puede abrir el historial del mismo rango.
- Al cierre de 2B las tareas **2.3** y **2.4** quedaban pendientes.

**Estado del paquete 2C · 11 de diciembre de 2026.** La tarea **2.3** está implementada, probada en local y lista para revisión.

- Las nuevas ocurrencias supervisadas conservan su identidad al reprogramarse y guardan las revisiones de la prescripción. El cierre y la sincronización validan el vínculo explícito con la ejecución.
- Rendimiento y Calendario muestran estados verificables, cobertura y detalle autorizado. El porcentaje se publica si el rango alcanzó el cierre, existe cobertura suficiente y cada ocurrencia del denominador está resuelta. La dosis se muestra en unidades comparables.
- El [modelo de ocurrencias](./OCCURRENCE_MODEL_SPEC.md), las [definiciones de adherencia](./ADHERENCE_METRIC_DEFINITIONS.md) y el [contrato de dosis](./PLANNED_VS_EXECUTED_CONTRACT.md) documentan las garantías. Los registros históricos sin referencia conservan su vinculación desconocida.
- Al cierre de 2C la tarea **2.4** quedaba pendiente.

**Estado del paquete 2D · 11 de diciembre de 2026.** La tarea **2.4** está implementada y lista para revisión local.

- El atleta puede registrar o corregir el esfuerzo global al terminar o en Historial, con omisión y sincronización compatibles con el historial anterior.
- Rendimiento muestra carga interna en UA con cobertura, promedio, evolución diaria o semanal y procedencia por sesión. Las comparaciones requieren períodos cerrados con cobertura completa. Consulta la [especificación de RPE](./SESSION_RPE_SPEC.md) y las [definiciones de carga interna](./TRAINING_LOAD_METRIC_DEFINITIONS.md).
- Al cierre de 2D quedó implementada la tarea 2.4.

**Estado del paquete 2E · 12 de diciembre de 2026.** Consolidación de 1A–2D y preparación local del piloto.

- El RPE de sesión comparte con QuickRIR el gesto y la presentación. Rendimiento muestra cambios absolutos junto a los porcentajes y diferencia los valores nulos de los ceros.
- La [evaluación del piloto](./PILOT_READINESS.md) y la [lista de despliegue y rollback](./DEPLOYMENT_ROLLBACK_CHECKLIST.md) documentan las comprobaciones realizadas y las que se deben ejecutar en Railway antes de desplegar.
- Las tareas de Fase 3, informes, dashboard colectivo y VANT AI conservan sus entregas correspondientes.

| Tarea y prioridad | Problema → beneficio | Archivos y dependencias | Complejidad, riesgos y aceptación |
|---|---|---|---|
| 2.1 Paginación estable y contrato autorizado · P0 | H6. Recuperar todas las sesiones y evitar resultados de otro atleta o categoría. | `api/trainers/dashboard-routes.js`, `projections.js`, `permissions.js`, `trainer-api.js`, `TrainerMember.jsx`. Depende de la política de grants y del orden de entrenos. | **Media.** Riesgo de saltos con datos nuevos o clientes antiguos. Aceptación: cursor compuesto de fecha/inicio/ID o snapshot equivalente, sin omitir ni repetir cuando se corta un día; clientes anteriores admitidos durante transición; 404/403 y revocación cubiertos; filtros y límites coherentes al paginar. |
| 2.2 Núcleo determinista y ficha base · P0 | H5, H10. Una definición y unidad auditable para la misma métrica en entrenador, atleta e informes. | Módulo común de analítica propuesto, `api/trainers/projections.js`, `history.js`, `onerm.js`, `counted-log.js`, `units.js`, `report.js`, `Stats.jsx`. Depende de 2.1 y del contrato del inventario. | **Media/alta.** Cambios numéricos por redondeo, calentamiento, manos y legado. Aceptación: sesiones, duración, series, volumen y e1RM reproducibles con fixtures; permiso por métrica; diferencia con cifras anteriores explicada; nulos y cobertura distinguidos. |
| 2.3 Ocurrencia, adherencia y dosis comprobable · P1 · Implementada | H3–H4. Distinguir lo ejecutado del plan, lo libre, lo reprogramado y lo pendiente. | `program-compile.js`, `program-update.js`, `assigned-plan.js`, `schedule-requests.js`, estado de sesión en `Workout.jsx`/store, núcleo analítico. Depende de 1.5, 2.1 y 2.2; definir zona, unidad de conteo y política de plazo. | **Alta.** Riesgo de reescribir prescripciones o asignar historial al bloque equivocado. Aceptación: pruebas con dos turnos un día, cambio de turno y versión, reanudación, parcial, excusa, sin vínculo y sync offline. Un pasado indeterminado se presenta con cobertura explícita. |
| 2.4 RPE global opcional · P1 · Implementada | Falta carga interna reportada por sesión; permite revisar esfuerzo longitudinal y cobertura. | Cierre de sesión en `sheets.jsx`/store, `api/server.js`, proyección y núcleo. Depende de 2.2 y de definir escritura y autorización de ese campo. | **Media.** Riesgos de mezclar con RPE por serie y reducir tasa de finalización. Aceptación: registrar 0 a 10, poder saltar, conservar y sincronizar el dato, carga de una sesión de 30 min y RPE 6 = 180 UA; dato faltante no genera carga. |

Salida de fase: la ficha y el resumen colectivo muestran métricas base con procedencia, reglas reproducibles y pruebas de permisos por categoría.

## Fase 3 · Métricas específicas por disciplina

| Tarea y prioridad | Problema → beneficio | Archivos y dependencias | Complejidad, riesgos y aceptación |
|---|---|---|---|
| 3.1 Fuerza y evolución por ejercicio · P1 | H5, H10. Interpretar PR, series y e1RM con variantes y esfuerzo comparables. | Núcleo, `set-records.js`, `effort.js`, `workout-model.js`, `Stats.jsx`, ficha. Depende de 2.2 y política de lados y calentamiento. | **Media.** Cambios de catálogo, fórmula, equipo y carga por mano. Aceptación: PR por tipo y baseline, evolución por variante; RIR 0 y dato nulo se muestran de forma distinta; explicar cómo se obtuvo cada punto. |
| 3.2 Running, atletismo y sprint · P1 | H10. Ver dosis, distancia, ritmo e intervalos sin perder precisión de fuente. | `history.js`, `activities.js`, `health-sync.js`, `fit-import.js`, proyección, `program-schema.js`, núcleo y ficha. Depende de 2.1–2.3 y del alcance autorizado para actividades. | **Media/alta.** Riesgos de duplicación, lap sin distancia y confundir velocidad media con pico. Aceptación: validar conversiones y tiempos de tramos; movimiento versus transcurrido etiquetados; laps desiguales y nulos preservados; no inferir pico. |
| 3.3 Híbrido, HYROX y ATHX · P2 | H10. Entender la distribución semanal y comparar esfuerzos del mismo formato. | Núcleo, esquema de benchmark propuesto, modelos de programa y módulo de Rendimiento. Depende de 2.4, 3.1 y 3.2. Para resultados oficiales, definir fuente, división y protocolo con entrenadores. | **Alta.** Formatos y pruebas distintas. Aceptación: modalidad, protocolo, tiempos de estación/transición/carrera y penalizaciones separados; tipos de carga conservan unidades; sin protocolo solo hay datos de entrenamiento descriptivos. |

Salida de fase: mostrar módulos por disciplina con seguimiento de muestras y sin extrapolación entre actividades incompatibles.

## Fase 4 · Informes, alertas y comparación avanzada

| Tarea y prioridad | Problema → beneficio | Archivos y dependencias | Complejidad, riesgos y aceptación |
|---|---|---|---|
| 4.1 Informes con contexto · P1 · Implementado (4A) | Exportar seguimiento sin reconstruir a mano los resultados de cada atleta. | `ReportSheet.jsx`, `report.js`, `report-print.js`, proyecciones del entrenador y vista Rendimiento. Usa los contratos 2.1–2.4. Los módulos de fase 3 quedan pospuestos por decisión del producto. | **Media.** Riesgo de exportar datos revocados o confidenciales; las copias exportadas requieren manejo explícito. Aceptación: autorizar al generar, ruta por atleta, fórmulas y período visibles, ausencia y cobertura conservadas, pruebas de impresión y campos excluidos por permiso. |
| 4.2 Comparar bloques y tendencias · P1 | Leer cambios frente a líneas base comparables, con contexto del programa. | `program-update.js`, modelo de ocurrencia, núcleo, nuevo panel Analítica. Depende de 2.3 y coberturas verificadas de fase 3. | **Alta.** Sesgo por rangos, pausas y cambios de fuente o protocolo. Aceptación: comparar misma unidad y protocolo; base ≤0 o incompleta no emite %; títulos, fechas, muestras y lista de registros disponibles. |
| 4.3 Alertas accionables · P1 | Reducir ruido de señales descontextualizadas. | `dashboard/selectors.js`, `api/nudge.js`, `trainers/notify.js`, API de consulta y preferencias. Depende de 2.3 y métricas de fase 3 confiables. | **Media.** Riesgo de duplicar avisos, omitir solicitudes o alertar por falta de cobertura. Aceptación: agrupar alertas por motivo y atleta, caducidad y criterio visibles, acción directa, deduplicación y prueba con cobertura insuficiente. |

Paquete 4A disponible para revisión local. Consulta [la especificación de informes](./REPORTS_SPEC.md). Los paquetes 4B–4D quedan pendientes.

Salida de fase: informes y alertas sobreviven cambios de permisos y las comparaciones permiten rastrear sus datos originales.

## Fase 5 · VANT AI y wearables

| Tarea y prioridad | Problema → beneficio | Archivos y dependencias | Complejidad, riesgos y aceptación |
|---|---|---|---|
| 5.1 Integrar VANT AI con datos calculados · P2 | Dar contexto y lenguaje natural sobre números verificables. | `api/coach/routes.js`, `coach/core/context.js`, `payload.js`, capas de consentimiento y núcleo. Depende de definiciones estables de fases 2–4. | **Media.** Inferencia sin evidencia, fuga entre perfiles y costos si se usa proveedor. Aceptación: el cálculo da los mismos números con IA apagada; consentimiento y payload mínimo; referencias a período y cobertura; IA no cambia registros ni calcula métricas convencionales. Aprovechar las capacidades existentes. |
| 5.2 VANT Status y adaptadores wearables · P2 | Cubrir señales disponibles y explicar vigencia, fuente y falta de datos. | `api/sources/`, `api/integrations/`, `health-sync.js`, adaptador VantStatus de la referencia `5b781e6c`, permisos de captura/lectura. Depende de 3.2, auditoría de fuentes habilitadas y política de revocación. | **Alta.** Solape, lecturas tardías y escalas no equivalentes. Aceptación: importación repetible sin duplicados, fuente y frescura visibles, estado al revocar, datos directos disponibles sin índice, agregados por atleta respetan el grant. |
| 5.3 Validar modelos compuestos · P2 | Evaluar si demanda o readiness aportan una señal reproducible para decisiones deportivas. | Núcleo, `recovery.js`, contratos de observación, Status y simulación con dataset consentido. Depende de 5.2, cobertura longitudinal y evaluación por disciplina. | **Alta.** Riesgos de falsa confianza y de confundir correlación con utilidad. Aceptación: protocolo, datos mínimos, sensibilidad y estabilidad documentados, validación por disciplina y degradación explícita al faltar datos. El paso se puede posponer y continuar mostrando observaciones directas. |

## Resumen ejecutivo · Cinco mejoras de mayor impacto con menor esfuerzo

1. **Restaurar el buscador de atletas.** La causa está localizada en cómo el directorio consume el evento del campo. Es la corrección más directa para recuperar navegación en planteles grandes.
2. **Cambiar «Adherencia semanal» por actividad registrada y días previstos.** Mejora decisiones con los datos de hoy mientras se construye el vínculo verificable entre sesión y plan.
3. **Hacer visibles Asignar y el estado de guardado en móvil.** Resolver primero el encabezado reduce la fricción del flujo principal antes de reorganizar toda la tabla.
4. **Distinguir carga, error y ausencia de atletas.** Un estado de carga real, un reintento local y el acceso a invitar reducen salidas innecesarias desde Inicio y Atletas.
5. **Corregir la tinta de los enlaces de Inicio con los tokens existentes.** La muestra clara midió 2.22:1. Una variante de acento legible mejora el acceso a Atletas y Calendario sin cambiar la identidad de VANT.
