# VANT Coach Intelligence — lectura inicial (26 dic 2026, 00:31 CDMX)

**Alcance de este paso:** contrato leído completo (00, 01, 02, 03 y HTML inspección de estructura). Solo preflight read-only; no crear rama/PR ni implementar durante VDS-002. Base QA actual en revisión: Web Staging 58bddedd, API 54a91ef4, doc a91acecc; producción ca655285 intacta. Elegir SHA base tras cerrar candidato visual/rendimiento; no integrar al Public Launch sin autorización.
 
## Decisiones de producto / riesgos
1. El contrato de Coach enumera Preparación, Demanda y Exigencia, mientras el motor/UI vigente es sleep/readiness/demand y traducción Sueño, Preparación, Exigencia (frontend/src/components/vant-status.js). Propuesta conservar los tres anillos actuales y valores del atleta, no renombrar ni recalcular. Pregunta enviada al Owner.
2. El ZIP visual menciona azul acero, pero la referencia oficial posterior VDS-001 aprobada es oscuro monocromático; aplicar esta última sin cambiar paleta. Hind Bold solo títulos, cifras y cuerpo sistema.
3. Salud EDA: api/trainers/dashboard-routes.js (member, en bloque edaTraining) excluye addReadiness y muestras crudas/privadas deliberadamente. No ampliar scopes por incluir esta pantalla. Mostrar sin acceso si no existe permiso específico; diseñar consentimientos/revocaciones explícitos y auditoría de seguridad como trabajo Nivel 2, no activar por defecto.
4. Dashboard actual hace un read de perfil por grant para miembros, no asumir escalabilidad. Para MVP evaluar payload, latencia y costo representativo de 100 atletas antes de proponer nuevo agregado paginado; si el existente sirve, no duplicarlo.
 
## Matriz provisional de reuso
| Vista | Código/contrato real observado | Estado |
|---|---|---|
| Equipo | frontend/src/trainer/TrainerShell.jsx, TrainerHome.jsx, dashboard/useTrainerMembers.js; GET /api/trainer/members api/trainers/dashboard-routes.js, filtra grants activos, niveles y paused, summarize en projections.js | Reusar lista y permisos; priorización y filtrado específico sujetos a cobertura y rendimiento |
| Perfil | frontend/src/components/TrainerMember.jsx; GET /api/trainer/member y /member/access, frontend/src/lib/trainer-api.js; avatarBlob autorizado por cuenta y coach | Reusar, adaptar jerarquía; mantener revocación y navegación existentes |
| Status/Salud | frontend/src/components/VantStatus.jsx, vant-status.js; api/readiness/store.js coachReadiness, dashboard-routes addReadiness; motor Adaptive Status 2.0 | Reuso técnico parcial; acceso EDA restringido, no reconstruir ni exponer datos sin permiso |
| Plan y adherencia | api/trainers/adherence.js, agenda.js, occurrence-*, assigned-plan.js; frontend/src/trainer/performance/TrainerAdherence.jsx y flujos calendario/programs | Reusar agregados, revisar denominadores/cancelación/reprogramación |
| Carga/Fuerza | api/trainers/training-load.js, session-rpe.js, analytics-core.js, analytics-input.js, metric-rules.js; GET /api/trainer/member/performance; TrainerTrainingLoad/TrainerPerformance | Reuso P2, no inventar sRPE/series efectivas ni completar faltantes |
| Sesión/Historial | workout-history.js, proyección paginada estable por grantRevisions; actividades deduplicadas mediante enlace confirmado | Reuso P2; streams/HR/GPS solo cuando autorizados y existen; diferir si ausentes |
| Rendimiento/anual | proyecciones y reportes existentes, revisar entidades de objetivos/comps, no inventar | P3; no retrasar lanzamiento ni fabricar series |
 
## Gate de diseño
Skills realmente disponibles en el entorno: Product Design audit/ideate/image-to-code (Cloud), impeccable y design-taste-frontend (Codex Mac). NO se ha ejecutado gate de diseño aún; primero obtener referencias audiovisuales (los dos videos no están incluidos en ZIP, links Library; acceso binario previo devuelve 403, solicitar solo cuando se inicie diseño si siguen inaccesibles), reutilizar auditoría de capturas reales VANT y componentes VDS. Preparar Equipo y Perfil 1440×900 y 390×844 claro/oscuro, con objetivo visual aprobable; no implementar antes de aprobación. El prototipo HTML es navegación/ideas, no código productivo ni datos reales.

## Siguiente
Terminar VDS-002, cerrar checkpoint de lanzamiento técnico y después acordar rama independiente Coach Intelligence P1. No incluir P2/P3 como bloqueantes de lanzamiento. Seguridad/backend requiere revisión independiente Codex y autorización de cualquier despliegue. Sin datos reales, sin gastos, sin cambiar modelo/esfuerzo.
Owner confirmó nombres actuales Sueño / Preparación / Exigencia a las 00:33 CDMX.
Owner confirmó a las 00:33:26 que acceso de salud de Coach requiere permiso específico y, si no existe, se muestra sin acceso. No ampliar permisos automáticamente.

### Evidencia posterior (00:47 CDMX)
Web Staging 57bf6ca6; API 54a91ef4; rama de QA 39932945 (documentación). Se inspeccionaron capturas reales de Overview, Athletes y Perfil vinculado sintético QA EDA AB, a 1440×900 y 390×844, ambos temas. Actualmente el resumen presenta contadores y agenda escueta; el listado ocupa cerca de 40% del ancho, con perfil vacío al inicio; el perfil presenta actividad y permisos no compartidos, pero no una jerarquía de prioridades ni mediciones de salud. No inferir salud de la cuenta de QA ni interpretar ausencia como mal estado.
Se recuperaron e inspeccionaron ambos videos originales: sus referencias principales son las vistas amplias con series temporales, agenda, mapa muscular y barra anual, no sus fondos fotográficos ni bento saturado. Reutilizar jerarquía y eficacia analítica; no copiar activos.
Propuesta visual independiente en design/Coach_Intelligence_Propuesta.html. Utiliza los SVG Ambient oficiales, Hind Bold y símbolos de VANT; números/cuerpo con sistema, acento teal y estados semánticos. Es un prototipo aislado que no llama a API, todas las cifras y los atletas son sintéticos. Mantiene navegación existente, una tabla de prioridades para escritorio, lista adaptable móvil y detalle del atleta con paneles funcionales. Ring diameter lateral 98 / central 137 (1:1.4). No hay cambios al repositorio ni despliegue.
El script de contexto de impeccable no pudo ejecutarse (permiso denegado); se leyeron directamente el SKILL y la guía Operate. Gate visual pendiente de aprobación del Owner. Se mantiene el módulo de salud bajo consentimiento específico; no exponer por defecto. 
