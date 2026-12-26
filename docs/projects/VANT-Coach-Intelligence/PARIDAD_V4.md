# Paridad con Coach Intelligence v4

Referencia aprobada: `~/Downloads/VANT_COACH_INTELLIGENCE/design/Coach_Intelligence_Propuesta.html`, con actualización de sidebar 01:08. Comparación inicial contra el worktree de `880da6fd` y su diff previo. La maqueta usa cifras sintéticas. Los estados siguientes distinguen permisos, cobertura y ceros observados.

## Equipo

| Pieza aprobada | UI antes de este bloque | Fuente y decisión |
|---|---|---|
| Cabecera, fecha y tema | Existe cabecera de Equipo y fecha. Tema del shell. | `GET /api/trainer/members.today` y preferencias existentes. Mantener sidebar y móvil. |
| KPI atletas vinculados / con datos compartidos | Conteo en card de preparación. | IDs únicos activos sin `paused`. Cobertura general: al menos un permiso efectivo de contenido, sin incluir avatar ni nutrición. Esta cobertura describe permisos, no mediciones. |
| KPI requieren revisión | Conteo dentro de Prioridades. | Atletas activos únicos con alerta de `summary.flags`, filtrada por `visibleAttentionFlags`. El origen es `summarize` en `api/trainers/projections.js`. |
| KPI sesiones de hoy / completadas | Hay agenda por fecha, sin KPI. | Filtrar agenda por fecha del tablero y permiso de plan. Dedupe por atleta y ocurrencia, o por ID de entrada cuando no hay ocurrencia. Excluir propuestas y excusas. Finalización verificada requiere ocurrencia, permiso de entrenamientos y estado completado. Reportar conteo verificado como tal. |
| KPI adherencia 7 días / vencidas | Texto no disponible. | `GET /api/trainer/member/performance.adherence.summary.adherence`. La agenda carece de vencimiento, cobertura del registro y ocurrencias históricas fuera del programa actual. Proyección por lote NIVEL2. |
| Dona preparación / con evaluación | Solo texto. | Resultado autorizado del mismo motor que usa `ReadinessCard` → `VantStatus`; sin proyección coach. Mostrar geometría sin valor. |
| Leyenda favorable, moderada, sin dato y sus tres filtros | Ausentes. | Requieren señal de clasificación y cobertura autorizadas. Sin clasificar registros como «sin dato» mientras falta la proyección. |
| Barras prescritas y realizadas, periodo, %, leyenda | Dos series de agenda y finalizaciones verificadas. % ausente. | `members.agenda` soporta agenda, no vencidas. Conservar etiquetas veraces y porcentaje no disponible. |
| Tooltip por fecha y drill-down | Hover, foco y selección filtran filas reales; enlace a calendario. | `agenda`, `agendaEntryOrder`, calendario y detalle de sesión. |
| Dona de sesiones de hoy, leyenda realizadas/pendientes | Solo lista de agenda. | Tomar la fecha de hoy, independiente de la selección semanal. Pendientes son estados programado, reprogramado o en curso; lo demás se mantiene diferenciado. Mostrar cobertura parcial; no calcular pendientes restando lo verificado de lo programado. |
| Prioridades con señal, motivo y enlace | Existe. | Flags autorizados, `flagText`, `attentionLink` y directorio filtrado. La prioridad por mala preparación requiere la misma proyección NIVEL2. |
| Cobertura y enlace sin datos | Solo cobertura de agenda. | Usar permisos efectivos para «sin datos compartidos» con el mismo criterio en el directorio. Cobertura de mediciones de preparación aparte. |

## Directorio

| Pieza aprobada | UI antes de este bloque | Fuente y decisión |
|---|---|---|
| Ruta, contador, búsqueda y orden | Ruta propia, orden y búsqueda existentes; filas compactas. | `GET /api/trainer/members`, `sortMembers`, estado URL. Avatar e identidad de `member` bajo su permiso. |
| Filtros Todos, Revisar y Sin datos | Todos y atención, además PR y actividad. | Usar las mismas señales autorizadas que en Equipo; para sin datos compartidos, usar permisos efectivos. Mantener filtros existentes. |
| Disciplina en fila y selector | Ausente. | `member` no expone disciplina verificable. El nombre del programa o rutina no representa disciplina. Mantener un estado no disponible. |
| Preparación, última evaluación y fecha | Ausentes. | Resultado del motor del atleta, fecha y cobertura bajo consentimiento específico. Campo reservado, sin derivarlo de flags. |
| Seguimiento y motivo | Flags, actividad y estado pausado. | `summary.flags`, `summary.lastWorkout`; las fechas de evaluación no están disponibles. |
| Adherencia 7d en columna | Muestra conteos semanales de días, con otra semántica. | Proyección NIVEL2 del modelo de vencidas en una petición de roster. No usar `summary.week.done/planned` como sustituto. |
| Próxima sesión | Acción de abrir programa existente. | `members.agenda` puede suministrar la primera sesión válida de una ventana explícita de hasta siete días. No inferir descanso ni ausencia más allá de la ventana. |
| Tabla escritorio, lista móvil y enlaces | Lista con navegación funcional. | Reorganizar presentación preservando acciones, selección masiva, móviles, teclado y restauración de filtros. |

## Perfil

| Pieza aprobada | UI antes de este bloque | Fuente y decisión |
|---|---|---|
| Nombre, avatar, disciplina, contexto, volver y programa | Identidad, volver y programa bajo permisos; sin disciplina. | `GET /api/trainer/member` y contexto de navegación. No inferir disciplina del plan. |
| Pestañas Resumen / Salud / Plan y adherencia / Entrenamientos | Resumen, Performance, Entrenamientos, Plan y módulos existentes según permiso. | Preservar vistas previas y acciones. Dar acceso desde Resumen a las superficies aprobadas. |
| VANT Status, hora, anillo Sueño | Texto agregado en Salud. | El mismo resultado `sleep` de `VantStatus` del atleta. Mostrar anillo vacío sin número hasta contar con una proyección. |
| Anillo central Preparación y aviso | Ausente. | `VantStatus.readiness`, estado, fuente y timestamp del atleta. Sin recálculo ni umbral nuevo. |
| Anillo Exigencia | Ausente. | `VantStatus.demand` y su escala original. No sustituir por duración, volumen o RPE. |
| Agenda semanal, siete días con estados, detalle por fecha | Solo enlace a calendario filtrado. | `members.agenda` por rango con filtro por ID y los mismos permisos directos. Interacciones de teclado y puntero. |
| Próxima y última sesión de agenda | Ausentes. | Próxima desde ventana futura explícita. Última completada verificable desde la agenda autorizada o la proyección `workouts` según la etiqueta y cobertura. |
| Adherencia, dos series, periodo y tooltip | Enlace al módulo Performance. | `performance.adherence`: `summary.adherence`, `coverage`, `rows[].date/closed/state`. Agrupar cerradas no excusadas y completadas para el gráfico. Conservar los estados de cobertura. |
| Salud, duración de hoy, media, gráfica 3/7 días, tooltip y fuente | Solo aviso. | Muestras diarias autorizadas del registro de sueño usado por el atleta. Sin rellenar días sin registro. Control inactivo mientras el contrato no expone la serie. |
| HRV y FC reposo | Ausentes. | Sin proyección específica del coach. Estados separados, sin deducir falta de medición de la falta de acceso. |

## Propuestas NIVEL2

1. Salud y VANT Status. Proyección read-only acotada al atleta y periodo, reutilizando la salida del motor del atleta y registros existentes con procedencia. Exigir consentimiento específico y permiso efectivo por cada campo en cada petición. Si no existe el consentimiento específico aplicable, el campo sigue indisponible. El vínculo EDA, el acceso a entrenamientos y el rol de coach aislado no otorgan acceso. Para Equipo, proyectar únicamente categorías y cobertura autorizadas en una consulta por lote. Probar separación de coach, gimnasio y atleta, revocación y ausencia de filtraciones por conteos, payload y consultas manipuladas.
2. Adherencia de equipo. Proyectar en `members` de forma opt-in y por rango, con los mismos permisos efectivos de plan, entrenamientos y métricas de `occurrenceAccess` y Performance. Reusar el cálculo de `adherenceForRange` en `api/trainers/adherence.js`, extrayendo una proyección sin dosis ni registros crudos cuando corresponda. La suma usa ocurrencias cerradas no excusadas y sus completadas, nunca medias de porcentajes; si cobertura o denominador fallan se conserva el estado correspondiente. Deduplicar por atleta y ocurrencia, y verificar cambios de fecha, anulaciones, casos históricos, revocación, aislamiento y roles. Medir 100 atletas con una petición y lectura reutilizada por atleta. Revisión independiente y autorización antes de aceptar cambios de Nivel 2.

## Orden de trabajo

1. Equipo: franja KPI, distribución de sesiones observada, silueta de preparación y cobertura con filtro.
2. Perfil: tres anillos y tarjeta de sueño sin inventar datos; reutilizar agenda y Performance para gráficas verificables.
3. Directorio: tabla aprobada de escritorio y lista móvil, con columnas disponibles, estados fieles y enlaces reales.
4. QA en navegador en ambos temas y tamaños, 100 atletas y revisión independiente de Nivel 2 donde corresponda.
