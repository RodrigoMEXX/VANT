# VANT · Candidato acumulado para validación del Owner
26 de diciembre de 2026 (CDMX). **Solo Staging; no equivale a autorización o aptitud operativa de Public Launch.**

- Web: 57bf6ca6db173e6301eb6e417e037530235bbb97, deployment 0797b4c2-13e9-497e-a94c-dfa78dc289ec.
- API: 54a91ef451f76d14ff911f18ae56c4b0c0b6aed0.
- Rama QA: codex/vant-design-system-qa. Documentación posterior a esos commits no altera el código desplegado.
- Producción continúa en ca655285382e810a1927c6b48067e5d96e88cc28 en ambos servicios. Sin fusión ni edición de infraestructura.
- /api/health OK; /api/config confirma SHA API, typed public signup registration_open=true, managed_access=true en Staging (no implica alta en producción). Rollback Web previo 58bddedd; rollback VDS completo bb0568b3; API intacta.

## Qué incluye
- Functional Cleanup A–E y aceptación física del Owner registrada; VANT AI, checkout y coaches externos no forman parte de salida. No se amplían derechos, ni se ocultan avisos legales obligatorios.
- VANT-009: CTA flotante de Freestyle, branding y navegación de Cuenta; frase personalizada y rachas. VANT Status 2.0 y Profile Setup previamente aceptados en QA, con motor/permiso y persistencia existentes.
- VDS-001: seis fondos oficiales vectoriales y tres intensidades, Hind Bold para títulos, Liquid Glass, anillo central 1.4×, sesiones visibles antes del calendario cuando existen. 71 pruebas dirigidas y smoke real Premium en ambos temas.
- VDS-002: rutas diferidas sin pantalla vacía, warmup estático secuencial posarranque, recuperación de import fallido, ahorro de datos, marcador para evitar reanimar el scaffold. Revisión independiente APTO solo Staging. 7/7 helper, 5/5 swipe final, compilación; la prueba legacy Account/Workout falla igual en base y candidato. Medición real tras warmup: Plan 198 ms, Cuenta 248 ms, Stats 249 ms en perfil aislado (una muestra; no p75). Ver docs/projects/VANT-Design-System.
- VANT-010: 73/73 pruebas locales específicas de deduplicación, permisos y ausencia de datos; no se promete la transferencia HealthySync silenciosa. Ver VANT-010_VALIDACION.md.

## Protocolo físico — sin datos reales
1. Abrir https://vant-stg-web-vant-002-staging.up.railway.app/ con cuenta sintética. Si está instalada, cerrar completamente y reabrir conectado. Confirmar VDS y fondos (claro/oscuro); sin destello ni texto de verificación durante arranque normal. Comprobar títulos, racha, tres anillos sólidos y proporción central 1:1.4:1.
2. Navegar Home → Plan → Stats → Cuenta rápidamente en primera apertura y después de unos segundos. Sin panel vacío ni parpadeos; el último destino debe aparecer, volver y conservar posición. Si la red tarda, se muestra un estado de carga discreto sin datos engañosos. Repetir con datos móviles, iOS y Android cuando disponibles.
3. Home con y sin sesión: todas las sesiones vigentes preceden calendario; descanso conserva la acción; interfaz EDA respeta programa asignado. No alterar ni duplicar sesiones.
4. Freestyle → tocar ejercicio → botón rectangular visible desde apertura, configuración desplazable, teclado y nota accesibles; confirmar una vez. Con sesión activa, pasar a Plan/Stats y regresar; verificar series, repeticiones, pesos, una sesión única y recuperación al reconectar. Reutilizar protocolos anteriores ya aprobados para pasos no afectados.
5. Cuenta: edición directa de nombre (10 caracteres) y foto, acceso/privacidad según rol; VANT Status: evaluación matutina opcional, edición con lápiz y anillo centrado. Sin funciones descartadas visibles.
6. Si hay cuenta y wearable autorizados: B-08 del documento VANT-010 (manual, importar/reimportar, revocar, procedencia). Si no existe, no forzar ni inventar datos.

## Puertas aún no cerradas
- B-05 operativo / VANT-011: Owner no tiene correo oficial de privacidad; no inventar ni configurar provisional. Configurar VANT_SUPPORT_EMAIL exclusivamente cuando se defina y comprobar atención real antes de lanzamiento.
- VANT-007: QA sintético aprobado; cierre operativo diferido por decisión del Owner. No declarar RPO≤24h ni RTO≤4h demostrados. Cron, correos y producción desactivados según acuerdo.
- QS-06: laboratorio de carga disponible y mejora de transiciones, pero p75 LCP/INP, error-free sessions y activación de campo no acreditados por una muestra de navegador. Aceptación física del nuevo candidato y medición externa cuando haya beta.
- VANT-010/B-08: validación física de transferencia/reimportación y fuentes con wearable pendiente; no sustituir por polling.
- VANT-011: evaluación de salida con Owner y participantes autorizados, revisión de diferencias y PR compatible antes de integrar; no activar lanzamiento sin aprobación y resolución de bloqueos obligatorios.
- Coach Intelligence: proyecto independiente P1, nueva rama/gate visual/privacidad después de candidato de lanzamiento; no se añade al alcance público para retrasar estabilidad.

### Actualización VDS-003 (26 dic 00:56)
Web Staging da254d30: se elimina la transición a opacidad cero que provocaba parpadeo al cambiar las cuatro pestañas principales. 4/4 pruebas dirigidas, build y 4/4 capturas de transición post-despliegue (opacidad mínima 1). API 54a91ef4 y producción ca655285 intactas; rollback Web 57bf6ca6 disponible. Pendiente validación física del Owner; no declarar QS-06 de campo satisfecho.

### Actualización VDS-004 (26 dic 01:21)
Web Staging f15b92e5 verificado: 44 tests, build, CSS real minificado, health OK y smoke Chrome móvil 4/4 (contenido totalmente visible/opaco), transición de scrim sin blur global ni tap-through y reduced-motion correcto. API 54a91ef4, producción ca655285 intactas; rollback Web da254d30. Físico iPhone aún pendiente. No supone aceptación QS-06 de campo. [Informe](../projects/VANT-Design-System/VDS-004_INTERACTION_FLASH.md).
