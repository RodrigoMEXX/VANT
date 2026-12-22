# VANT Adaptive Status 2.0 — plan de implementación

> Ejecutar secuencialmente con superpowers:executing-plans y TDD; no agentes paralelos. Cada fase termina en un commit y evidencia verificable.

**Goal:** añadir Demand residual, Sleep manual y Readiness adaptativo al Status actual de todos los atletas, sin ampliar otras funciones Premium.
**Architecture:** mismos módulos de readiness, mismo almacén privado y claim diario. Contrato aditivo versionado y flag reversible apagado por defecto. UI reutiliza los anillos.
**Tech Stack:** Node ESM + node:test, React/Vitest/Vite.
**Spec:** SPEC.md y PREFLIGHT.md. Aprobación de Rodrigo 21-dic 21:24 CDMX: incluir Free solo en Adaptive Status, plan A–E.

## Restricciones
- Sin despliegue ni fusión hasta aprobación posterior; no modificar otros proyectos o flags existentes; cero gasto adicional; mismo modelo/esfuerzo.
- A–E secuenciales, bloques ≤20 min, máximo dos ciclos de corrección, registrar checkpoints. Revisión independiente de cambios críticos antes de la aceptación; no ejecutar suites irrelevantes.

## Fase A — Demand
- [x] RED: api/test/adaptive-demand.test.js: vector exacto, frontera now/336h, medianoche/DST, K congelado lunes 00–06, RPE 0/null, descanso confirmado y cobertura parcial, duplicados/importaciones/tombstones, edición y borrado; verificar demanda anterior/corte de Readiness.
- [x] GREEN: lite.js residualFatigue opción inclusiva y demandIndex; training.js añade residualDemand sobre la carga normalizada sin cambiar evaluate/recentDemand legacy; store.js congela K con helper común, devuelve demand_v2 con unidades/fuentes/timestamp bajo flag; server.js flag independiente por cuenta o all, no derechos advance; OpenAPI aditivo. Sin frontend hasta D.
- [x] Correr pruebas dirigidas de motor/readiness/API y registrar SHA.
- [x] Commit de fase. Revisión independiente del backend pendiente con fase C.

**Evidencia A:** RED 6 fallos por contrato ausente, RED API por flag ausente, RED zona/fecha. GREEN final: 19/19 pruebas de motor/readiness; 1/1 prueba API local con modos off, scope y all. Nuevo índice bajo flag VANT_ADAPTIVE_STATUS_2, sin cambio de renderer. K comparte referencia legacy congelada; deduplicación adicional del índice no recalcula K histórico. Sin despliegue ni datos reales.


## Fase B — Sleep
- [x] RED: manualSleep/INPUTS con 0 explícito vs null, límites, regularidad, persistencia y prioridad wearable, corrección posterior al mediodía sin falsificar timestamps.
- [x] GREEN: physiology.js y apple-health.js datos aditivos; mismo store top-level de entradas por fecha/versión, exportación propia y eliminación; endpoint autorizado con validación/CAS. No tocar scoring wearable legado.
- [x] Pruebas dirigidas, commit.

**Evidencia B:** RED contrato ausente; GREEN 23/23 pruebas dirigidas y 1/1 API real local (scope, off/on, escritura y reinicio). Duración manual 0–720 en 15 min, regularidad 7 noches/4 válidas, prioridad wearable sin alterar score v1, CAS, exportación privada y borrado en el mismo archivo. Objetivo fijo 480 min (no ajuste compatible existente). Revisar canal ZIP y retención en integración si rama base diverge. Sin despliegue.

## Fase C — Readiness
- [x] RED: fusión sin fisiología, parcial, sueño solo, percepción sola, wearable tardío, sin doble ajuste, v1/history/rollback, claim concurrente y privacidad.
- [x] GREEN: fusion.js/store.js/routes.js mismo núcleo y snapshots efectivos versionados; revisión de entradas y claim únicos por fecha; flag off no modifica comportamiento legacy; política CSRF/session propia.
- [x] Pruebas dirigidas, commit, paquete para auditoría independiente backend.

**Evidencia C:** RED contrato ausente; GREEN 26/26 motor y rutas, 8/8 API/HealthySync locales. Reutiliza fusión wearable; adaptación 50/25/25, subjetiva provisional, solo sueño no produce Readiness; revisión CAS y claim durable compartido. Snapshots 2.0 en el mismo documento, cerrados sin recálculo; consentimiento HealthSync por generación privada, historial condicionado a consentimiento, borrado explícito quita derivados sin borrar respuestas manuales. Exportación y borrado de cuenta conservan ámbito propio. Revisión independiente pendiente, no integración ni despliegue.

## Fase D — frontend
- [x] RED: renderer 0–21 sin /10, flujo pregunta pendiente, omitir/parcial/confirmación, no modal duplicado, privacidad, Free sin ampliar derechos, teclado/accesibilidad y ES/EN.
- [x] GREEN: ReadinessCard + MorningCheckin y VantStatus, Home y AssignedToday solo gate Status, configuración y envío bajo flag; conservar Pre-Workout. No rediseño.
- [x] Pruebas dirigidas, build, commit.

**Evidencia D:** RED componente inexistente; GREEN 14/14 pruebas de MorningCheckin y ReadinessCard (incluye legacy, Free gate, cero explícito, omitir, respuesta parcial, reintento, traducción, claim único, escala de anillo 0–21); build Vite 823 módulos, 9.59 s. Pantalla completa, tokens/colores actuales, safe area, controles nativos, no recomendación de intensidad; validación física pendiente de aprobación Staging.

## Fase E — QA
- [ ] Integración sintética y revisión independiente; preservar v1/compatibilidad, pruebas restauración y no regresiones; validar diferencias con Cleanup exclusivamente del candidato combinado.
- [ ] Documentar SHA, riesgos, resultados y solicitar autorización Staging con rollback. No despliegues sin aprobación.
