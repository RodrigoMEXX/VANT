# Coach Intelligence P1 — candidato de diseño para aprobación
Base técnica propuesta: rama QA codex/vant-design-system-qa en 39932945, padre de código web 57bf6ca6. Seleccionar el SHA exacto tras aprobación, sin fusionar Public Launch.
## Criterios
- Equipo: tabla real priorizada, búsqueda, disciplina si ya existe metadata verificable, número de atletas con disponibilidad, última evaluación y fecha, adherencia, próxima sesión. No introducir un dato si no hay contrato fiable.
- Perfil: identidad persistente, anillos Sueño/Preparación/Exigencia iguales al atleta, fuentes y periodos; acceso denegado explícito. No recalcular el motor.
- Plan: reutilizar agenda, ocurrencias y asignaciones; reconciliar vencidas/canceladas/reprogramadas; evitar duplicados.
- Salud: visible únicamente bajo consentimiento específico existente; EDA no implica permiso de salud. No ampliar permisos en P1. Nunca simular una medición en el producto.
- VDS: tokens Ambient, glass estático, Hind solo encabezados, numerales tabulares, 1:1.4:1, semántica de colores, no glow. Responsive.
## Bloques secuenciales
1. Confirmar base y contrato, revisar endpoints/fixtures y volumen esperado (100 atletas); identificar los campos disponibles y los no disponibles.
2. Preparar tests backend, aislamiento/rol/revocación/denominadores, preservar API y proyecciones. Si el contrato requiere campos adicionales, implementar mínimos en rama aislada. Revisión independiente Codex obligatoria de los cambios de Nivel 2.
3. Equipo y perfil P1: componentes y rutas reales, accesibilidad, eventos existentes. Progresive enhancement, sin datos duplicados ni APIs paralelas.
4. Salud y plan/adherencia: estados fiables y fuente visible; campos faltantes claramente indicados. Filtros temporales solo si funcionales.
5. QA: contratos, datos sintéticos, ambos temas y 1440/390 adicionales 1280/1920/360/tablet, no overflow/flicker, navegación y uso de teclado. Comparar capturas reales con propuesta. Medir latencia/payload sin infraestructura nueva.
6. Dictamen y autorización explícita de Staging. No producción ni merge.
P2/P3 (carga, fuerza, análisis de sesión, rendimiento/anual) no bloquean lanzamiento; implementar solo con cobertura y autorización posteriores.

## Revisión visual del Owner 00:57 CDMX, prototipo v2
Equipo ahora es tablero de tarjetas: distribución de preparación (clic hacia directorio filtrado), sesiones de hoy, prescritas/realizadas por fecha, prioridades y cobertura. Atletas es ruta previa independiente de directorio; selección individual abre perfil, se preserva filtros al volver. Calendario de entrenamiento interactivo y gráfico de sueño con intervalos y selección; estado de permisos y datos ausentes visible. Referencias del Owner: vistas de análisis de sesión con series de ritmo/FC/elevación, splits, zonas, anual tipo heatmap y cards de carga/tendencia. P1 incorpora las gráficas soportadas por contrato y cobertura (sin nutrición), P2/P3 amplía análisis de sesión, carga y anual al existir fuentes autorizadas. No copiar diseño ajeno ni fabricar métricas. Toda cifra actual del prototipo es sintética; no se modificó código del repositorio ni Staging de Coach. Esperar aprobación de v2.

## Aceptación de dirección 01:02
Rodrigo: «Me encanta solo agrega un boton para ocultar/mostrar la side bar». Checkbox de diseño: control visible persistente en área de trabajo de escritorio, oculta completamente sidebar para dar ancho al análisis, muestra de nuevo sin perder contexto, preferencia local de UI, aria-expanded/controls/focus. Móvil conserva navegación inferior y no muestra el toggle. No modificar otras superficies. La aprobación visual permite plan y ejecución P1 independiente; no autoriza desplegar ni fusionar.

## Alcance verificado sobre `880da6fd`

- [x] Equipo con cuatro tarjetas, agenda de siete días y alertas autorizadas. Las dos series muestran sesiones de agenda y finalizaciones verificadas. Seleccionar un día actualiza la agenda vinculada al calendario. Hay estados de carga, error con reintento, acceso denegado, vacío y cobertura parcial.
- [x] Directorio separado con búsqueda, filtros y orden existentes. El perfil tiene una ruta propia y se conserva el estado del directorio al volver. Se conservan las rutas y acciones existentes de solicitudes, conexión, asignación y edición.
- [x] Perfil con identidad y módulos compartidos. La agenda abre el calendario filtrado por atleta. La adherencia individual usa el módulo de rendimiento existente bajo sus permisos actuales. Salud y VANT Status indican que los datos no se comparten en esta vista.
- [x] Sidebar del Owner con un botón en la cabecera al expandir y en el borde superior izquierdo del contenido al colapsar. Restituye foco, expone `aria-expanded` y `aria-controls` y guarda la preferencia exclusivamente en el navegador. En móvil se mantiene la navegación inferior.
- [ ] Preparación de equipo, tres anillos, series de salud y porcentaje de adherencia del equipo requieren completar el contrato autorizado. La disciplina y la última evaluación quedan pendientes hasta contar con fuentes verificables. P2/P3 permanecen fuera del alcance.
- [ ] Cerrar QA visual y de interacción en navegador, cobertura de rendimiento con 100 atletas y autorización explícita de Staging.

| Vista | Fuente actual | Cobertura y estado |
|---|---|---|
| Equipo | `GET /api/trainer/members` y `agenda` | Roster de vínculos directos y activos. Agenda de atletas que comparten plan, con deduplicación por atleta y ocurrencia. Excluye propuestas sin aceptar y excusadas del conteo. |
| Finalizaciones | `agenda.status` y `occurrenceId` | Cuenta solo finalizaciones con ocurrencia y acceso vigente a entrenamientos. El agregado de adherencia requiere el conjunto de sesiones vencidas y su cobertura. |
| Directorio | `GET /api/trainer/members`, `/api/trainer` y vista de gimnasio existente | Filtros, solicitudes y estados existentes. Los miembros del gimnasio siguen en su vista específica. |
| Perfil y adherencia individual | `GET /api/trainer/member` y `/api/trainer/member/performance` | Acciones con las proyecciones vigentes. Los anillos y las series de salud requieren permiso específico y datos propios de VANT Status. |

## Extensiones sujetas a aprobación

1. Salud y VANT Status. Acordar una proyección mínima del mismo resultado que ve el atleta, con fuente, fecha, periodo y estados de disponibilidad. Exigir consentimiento específico por atleta y acceso vigente del coach. Validar aislamiento, revocación, EDA y ausencia de muestras privadas. Revisión independiente de Nivel 2 antes de integrar.
2. Adherencia de equipo. Validar un agregado del modelo de ocurrencias bajo el acceso actual a planes y entrenamientos. Reusar el criterio de cierre y cobertura de la adherencia individual, resolver reprogramaciones y excusas y medir el caso de 100 atletas. Cualquier cambio al contrato se autoriza aparte.

Evidencia y diferencias visuales en [CHECKPOINT_CONTINUACION.md](CHECKPOINT_CONTINUACION.md).
