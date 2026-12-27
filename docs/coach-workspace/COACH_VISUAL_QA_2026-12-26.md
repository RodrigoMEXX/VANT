# Coach Intelligence · integración gráfica QA

**Base:** `4e0777dd3de1f30adc57873fd2b41d2229881381` (Web Staging). La dirección visual de Astra fue aprobada por el Owner; la implementación está autorizada exclusivamente en QA, sin despliegue.

## Datos y componentes reutilizados

| Superficie | Fuente existente | Presentación / límites |
|---|---|---|
| Equipo | `useTrainerMembers` → `/api/trainer/members` | Cuatro KPI separados, cobertura compartida, distribución de preparación, agenda 7 días, donut de verificación y lista de atención. Agenda y adherencia no se mezclan. |
| Ficha | `TrainerMember` y `VantStatus` | Tres anillos existentes sin recalcular ni cambiar escala; privacidad y valores nulos conservados. |
| Salud | `coachStatus` proyectado por el backend | Sueño autorizado por fecha, HRV y FC de reposo actuales. No hay series históricas HRV/FC separadas en este contrato; no se simulan. |
| Rendimiento | `ProfileAdherence` → `usePerformanceResult` → `/api/trainer/member/performance` | Resumen, carga interna observada y serie real de carga del mismo resultado que la adherencia. Sin petición adicional. Indicadores de cobertura; no confundir 0 medido con desconocido. Si no hay gate de rendimiento y plan, no se amplían accesos. Pestaña Rendimiento mantiene sus funciones y agrega comparativas gráficas. |
| Evolución | `d.metrics.stats`, `d.metrics.readiness`, `d.bodyweight.entries` | Series interactivas con valores exactos y fechas, 1RM estimado comparable, línea de peso. Se conserva etiqueta de estimación y unidades existentes. |

No incluidas: tendencias HRV/FC, mapa muscular, mapa de carrera, calendario anual de actividad, nuevas estimaciones y cualquier fuente no acreditada. Requieren contrato/evidencia posterior y autorización cuando proceda.

## QA

- Instalación de dependencias lockfile en sandbox (sin modificación de archivos de dependencias).
- Tres pruebas RED independientes antes de las respectivas implementaciones (nuevo renderer y cobertura; métricas de perfil; separación de tarjetas y línea interactiva).
- 77/77 tests focalizados de Coach, navegación, permisos, calendario y rendimiento (10 archivos). Compilación Vite exitosa. `git diff --check` sin errores.
- Chromium real 1440×900 claro/oscuro y 390×844 móvil, con las rutas y los componentes efectivos de la app y respuestas HTTP sintéticas interceptadas. 5 atletas ficticios: se cotejaron sesiones, duración, series, tonelaje, carga y HRV de las respuestas, incluyendo perfil sin datos de salud, navegación directorio→ficha, selección de fecha y línea de peso. Revocación 403 más retirada de proyección eliminó datos de rendimiento y salud. Sin errores JavaScript; sin overflow horizontal en móvil. Las capturas son de esa ejecución, no del prototipo standalone.
- La ejecución de navegador no usa registros de atletas reales ni los cinco usuarios de Railway: se emplean cinco fixtures de contrato en la copia local, para no desplegar ni transferir datos. Pendiente ejecutar sobre el backend QA existente después de autorización de despliegue y comprobar iPhone/Android físicos.

## Riesgos y revisión

Cambios de frontend únicamente. No se han modificado las proyecciones, API, reglas de consentimiento, almacenamiento, sincronización, datos ni infraestructura. Debido a la exposición de métricas en la ficha, revisar independientemente los límites de acceso ya existentes y la limpieza de datos tras revocaciones; no declarar aceptación final mientras esa revisión y la prueba Staging estén pendientes.

Revisión Codex: examinar exclusivamente este diff contra la base; confirmar que la presentación usa únicamente campos reales devueltos por la respuesta ya autorizada; no amplía categorías, no añade llamadas, no conserva datos tras 401/403/404 o cambio de atleta, no infiere históricos, no transforma ausencias en ceros y no afecta flujos no coach. Repasar CSS responsive, contraste, selección/interacción, labels y estados vacíos. Reejecutar pruebas focalizadas solo si hay cambios y documentar problemas con archivo/línea y reproducción. No desplegar ni fusionar. Rollback: no aplicar el parche; si se aplica en rama QA, revertir exclusivamente el commit del cambio antes de publicar, conservando el SHA de Staging original.

## Resultado

Candidato listo para revisión, no para afirmar validación operativa. Staging, Public Launch y producción permanecen sin cambio.

## Revisión independiente y corrección

Revisión independiente sobre `83fa466089abd8a91686d8d5f5dd941af90bc9dd`: 48/48 pruebas focalizadas, sin hallazgos de ampliación de permisos, autenticación, persistencia o exposición adicional. Favorable condicionada a distinguir un intervalo sin sesiones de datos insuficientes, advertir registros excluidos/sin fecha y comprobar regresiones. Se añadieron pruebas RED→GREEN de estos casos, distinción de días vacíos, cero observado y leyenda anterior/actual. Tras la corrección 50/50 pruebas focalizadas pasaron; revisión del delta y validación Staging siguen pendientes.
