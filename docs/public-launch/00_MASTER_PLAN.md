# VANT — Public Launch Master Plan

**Versión:** 1.0 · 17 de diciembre de 2026\
**Responsable de aprobación:** Rodrigo, Product Owner\
**Estado:** auditoría de repositorio realizada y fases 02–07 documentadas. Ejecución del backlog y lanzamiento pendientes de autorizaciones separadas.

## Decisiones vigentes del propietario

- El alta independiente sin entrenador es obligatoria para el lanzamiento público.
- Los cobros automatizados quedan fuera del alcance inicial. VANT es exclusivamente una PWA y las integraciones externas son complementarias.
- El límite de gasto adicional autorizado es cero, incluidos Railway y herramientas de IA. Las excepciones contempladas en la propuesta original quedan inactivas bajo esta autorización.
- Seguridad, privacidad y persistencia de entrenamientos son requisitos de salida.
- Rodrigo confirma de forma definitiva que cuenta con la autorización de uso de los recursos de VisualGym en VANT. Se cierra ese componente de AUD-06. La verificación técnica de la oferta de código fuente correspondiente (VANT-006 / QS-08) quedó cerrada para la revisión de producción `ca655285`. Véase la [verificación en producción](VANT-006_VALIDACION.md#7-cierre-de-qs-08-en-producción).

## Progreso

| Fase | Estado |
|---|---|
| [01. Auditoría integral](01_FULL_AUDIT.md) | Revisión y pruebas locales realizadas; evidencia operativa y física pendiente |
| [02. Inventario](02_FEATURE_INVENTORY.md) | Documentado con evidencia y límites de validación |
| [03. Backlog](03_BACKLOG.md) | VANT-002 y VANT-003 integrados. Rodrigo aprobó la validación física completa de VANT-004 en Staging. P0 cerrado en producción tras la aceptación funcional de Rodrigo. VANT-004 cerrado con la fusión de PR05 en 089ab6c7. [Evidencia de VANT-004](VANT-004_P0_AUDITORIA.md#revisión-final). VANT-006 / QS-08 cerrado en producción (`ca655285`); [verificación en producción](VANT-006_VALIDACION.md#7-cierre-de-qs-08-en-producción). Apertura pública pendiente. |
| [04. Estándar de calidad](04_QUALITY_STANDARD.md) | Criterios y medición definidos; aceptación pendiente |
| [05. Pruebas con atletas](05_BETA_TESTING.md) | Plan preparado; reclutamiento y pruebas pendientes |
| [06. Control presupuestario](06_BUDGET_CONTROL.md) | Límite establecido; consumo, cargos y capacidad pendientes |
| [07. Autorización del lanzamiento](07_LAUNCH_CHECKLIST.md) | Checklist preparada; puertas operativas y aprobación pendientes |

VANT-001 estableció la rama protegida. VANT-002 se integró en esa rama mediante el [PR #2](https://github.com/RodrigoMEXX/VANT/pull/2). El [backlog](03_BACKLOG.md#cierre-de-integración-de-vant-002) conserva la evidencia de cierre y las puertas pendientes de apertura.

## Objetivo y restricciones

Lanzar VANT al público general como una PWA premium, estable, confiable y competitiva, aprovechando los recursos existentes. Priorizar la experiencia del atleta y del entrenador por encima de la cantidad de funcionalidades.

- Mantener VANT como PWA; no desarrollar una aplicación nativa.
- Cero gasto adicional en funcionalidades, APIs, integraciones, licencias o publicidad.
- La propuesta inicial contemplaba infraestructura indispensable de Railway y una posible suscripción de Google AI como excepciones sujetas a aprobación. El límite vigente es cero gasto adicional.
- Congelar funcionalidades nuevas que no sean indispensables para el lanzamiento.
- Priorizar estabilidad, seguridad, integridad de datos, rendimiento y experiencia de usuario.
- Las integraciones externas serán complementarias, nunca indispensables.
- No modificar ni desplegar código durante la auditoría inicial.

## 01. Auditoría integral

Evaluar el estado real de todas las funcionalidades, componentes e infraestructura existentes.

| Área | Alcance |
|---|---|
| Arquitectura | Frontend, backend, base de datos, dependencias y despliegues |
| Funcional | Registro, onboarding, cuentas, programación y registro de entrenamientos |
| Roles | Atleta independiente, atleta vinculado, entrenador y administrador |
| UX/UI | Navegación, consistencia visual, accesibilidad, mensajes y fricción |
| Rendimiento | Carga, interacciones, consultas, memoria y conexiones deficientes |
| Datos | Persistencia, cálculos, estadísticas, Readiness, VANT Status y Merge Stats |
| Integraciones | Wearables, sincronización, duplicados, permisos y limitaciones de iOS |
| PWA | Instalación, actualizaciones, caché, recuperación y compatibilidad iOS/Android/escritorio |
| Seguridad y legal | Autorización, aislamiento de cuentas, privacidad, datos de salud y licencias |
| Infraestructura | Capacidad, costos, respaldos, restauración y observabilidad |
| Comercial | Registro público, acceso independiente, planes y gestión de pagos existente |

### Procedimiento

1. Identificar rama, commit y versión efectivamente desplegada.
2. Inventariar rutas, pantallas, componentes, endpoints, modelos de datos y feature flags.
3. Revisar pruebas existentes y ejecutar comprobaciones no destructivas.
4. Validar recorridos reales por rol y dispositivo, usando cuentas y datos de prueba autorizados.
5. Documentar hallazgos con evidencia, pasos de reproducción, impacto y prioridad.
6. Diferenciar lo comprobado en código, pruebas automatizadas, producción y dispositivos reales.

**Entregable:** informe de auditoría con hallazgos identificados, evidencias y limitaciones. No considerar una funcionalidad terminada únicamente porque exista en el código. No exponer secretos ni datos personales en los informes.

## 02. Inventario de funcionalidades

Crear un catálogo exhaustivo de las funcionalidades existentes y planificadas.

| Estado | Definición |
|---|---|
| Terminada | Implementada y validada contra criterios de aceptación |
| Incompleta | Implementación parcial o validación pendiente |
| Defectuosa | Error reproducible o incumplimiento de criterios |
| No implementada | Planificada pero no disponible |
| Limitada | Sujeta a restricciones técnicas o económicas documentadas |

### Campos obligatorios

| ID | Funcionalidad | Rol | Estado | Evidencia | Dependencias | Esencial para lanzamiento | Tarea asociada |
|---|---|---|---|---|---|---|---|
| F-001 | Por determinar | — | Pendiente de auditoría | — | — | — | — |

No asignar estados definitivos sin evidencia. Registrar las limitaciones por plataforma y los mecanismos alternativos existentes.

## 03. Backlog único y priorizado

VANT-005 quedó técnicamente aceptado para el candidato `31809c52` e integrado solo en `codex/vant-public-launch` mediante el [PR #8](https://github.com/RodrigoMEXX/VANT/pull/8), commit [`8a9ea6a6`](https://github.com/RodrigoMEXX/VANT/commit/8a9ea6a627004f36ce4362ddd2ee10c801159a02). La validación cubrió B-02 (aislamiento y revocación) y la parte técnica de B-05 (exportación, adjuntos, ZIP de cuenta restringida y baja). **B-05 operativo sigue abierto**: VANT-011 bloquea el lanzamiento público hasta configurar `VANT_SUPPORT_EMAIL` con el correo oficial de privacidad y verificar el canal. Sin despliegue a `pilot` ni producción.

Toda mejora o corrección deberá estar registrada en una única fuente de verdad.

| Prioridad | Criterio | Política |
|---|---|---|
| P0 | Seguridad, pérdida de datos o aplicación inutilizable | Resolución inmediata |
| P1 | Flujo esencial defectuoso | Resolver antes del lanzamiento |
| P2 | Fricción, rendimiento o usabilidad | Priorizar según impacto |
| P3 | Refinamiento visual y detalles | Ejecutar según impacto y esfuerzo |
| P4 | Funcionalidades nuevas no indispensables | Congelar |

### Plantilla de tarea

- **ID:** VANT-XXX
- **Título y descripción:**
- **Hallazgo y funcionalidad relacionados:**
- **Evidencia y pasos de reproducción:**
- **Impacto y prioridad:**
- **Dependencias y esfuerzo estimado:**
- **Criterios de aceptación:**
- **Pruebas requeridas:**
- **Responsable y estado:**
- **Riesgo y mecanismo de rollback:**
- **Commit y evidencia de cierre:**

Estados: pendiente, lista, en progreso, en revisión, en validación, bloqueada, cerrada.

No implementar cambios fuera del backlog sin autorización. Evitar modificaciones simultáneas de los mismos archivos y cerrar tareas únicamente con evidencia de validación.

## 04. VANT Quality Standard

Metas iniciales propuestas; deberán validarse contra la línea base y los dispositivos reales.

| Indicador | Objetivo | Validación |
|---|---|---|
| Incidencias P0/P1 abiertas | 0 | Backlog y revisión final |
| Entrenamientos perdidos | 0 observados | Pruebas de guardado, interrupción y recuperación |
| LCP | ≤ 2.5 s, percentil 75 | Mediciones web; Lighthouse como diagnóstico de laboratorio |
| INP | ≤ 200 ms, percentil 75 | Mediciones de interacciones reales |
| Flujos críticos aprobados | 100% | Pruebas automatizadas y manuales |
| Sesiones libres de errores | ≥ 99.5% | Telemetría disponible; documentar muestra y periodo |
| Tiempo hasta primer entrenamiento | ≤ 3 min | Pruebas de onboarding con usuarios nuevos |

### Criterios de aceptación transversales

- La funcionalidad cumple su propósito en los roles autorizados.
- Los datos se guardan correctamente y no se duplican.
- Se gestionan estados de carga, vacío, error y recuperación.
- Las interfaces son consistentes, accesibles y no presentan información redundante.
- Los permisos se validan en el servidor; ningún usuario accede a datos ajenos sin autorización.
- Las estimaciones se distinguen de mediciones reales.
- Las integraciones externas no bloquean los flujos esenciales.
- Se verifica compatibilidad con las plataformas soportadas y conexiones deficientes.
- No existen regresiones conocidas; las pruebas y el rollback están documentados.

Si no existe instrumentación suficiente para medir un indicador, registrar la limitación y no declarar que se ha cumplido.

## 05. Plan de pruebas con atletas reales

| Fase | Participantes propuestos | Objetivo |
|---|---|---|
| Alpha | Rodrigo | Validación funcional y flujos críticos |
| Beta interna | 10–20 atletas EDA | Uso cotidiano y confiabilidad |
| Beta entrenadores | 3–5 entrenadores externos | Programación, asignación y seguimiento |
| Beta externa | 50 usuarios | Registro y uso independiente sin asistencia |
| Lanzamiento inicial | Primeros 100 usuarios | Estabilidad, capacidad y retención |

Los tamaños de muestra son propuestas, no participantes confirmados.

### Escenarios mínimos

- Crear una cuenta, iniciar sesión y recuperar acceso.
- Instalar y actualizar la PWA.
- Crear una rutina o recibir una sesión asignada.
- Registrar, interrumpir, recuperar y finalizar un entrenamiento.
- Consultar historial, estadísticas y estado de recuperación.
- Utilizar VANT sin wearable y con una integración existente.
- Probar conectividad deficiente y sincronización diferida.
- Validar permisos entre cuentas y roles.

### Seguimiento y avance

Medir activación, entrenamientos completados, frecuencia de uso, retención a 7 y 14 días, errores, satisfacción y necesidad de asistencia. Registrar dispositivo, versión, escenario, resultado y evidencia sin incluir datos sensibles innecesarios.

Solicitar participación voluntaria y consentimiento adecuado. Cada fase requiere flujos críticos aprobados, cero incidencias P0/P1 abiertas y revisión de resultados antes de ampliar el acceso. La duración debe permitir medir los indicadores de retención previstos.

## 06. Control presupuestario

| Concepto | Política |
|---|---|
| Railway | Usar recursos existentes sin gasto adicional |
| ChatGPT actual | Mantener |
| Google AI adicional | Fuera de la autorización vigente |
| Aplicación nativa | No desarrollar |
| APIs, integraciones y licencias nuevas de pago | $0 adicional |
| Publicidad pagada | $0 |
| Otros servicios adicionales | $0 |

### Registro de costos

| Recurso | Costo actual | Límite aprobado | Consumo | Riesgo de sobrecosto | Acción |
|---|---|---|---|---|---|
| Railway | Por verificar | Por aprobar | Por medir | Por evaluar | Revisar facturación y métricas |
| Herramientas IA | Por verificar | Por aprobar | Por medir | Por evaluar | Optimizar uso y contexto |

Controlar CPU, memoria, almacenamiento, transferencia, base de datos, límites de servicios gratuitos y costo operativo por usuario activo. Configurar alertas o límites de gasto cuando estén disponibles sin costo adicional. Evaluar capacidad mediante pruebas controladas antes de ampliar el registro público.

No contratar servicios automáticamente. Optimizar antes de ampliar infraestructura. Si una funcionalidad requiere un gasto no autorizado, documentar la limitación y buscar una alternativa existente o aplazarla.

## 07. Checklist de autorización del lanzamiento

- [ ] Auditoría integral completada y evidencias registradas.
- [ ] Inventario de funcionalidades validado.
- [ ] Cero incidencias P0 y P1 abiertas.
- [ ] Flujos esenciales aprobados en plataformas soportadas.
- [ ] Estándar de calidad cumplido y métricas verificadas.
- [ ] Diseño visual y experiencia consistentes.
- [ ] Pruebas con atletas y usuarios externos completadas.
- [ ] Registro público independiente del entrenador validado.
- [ ] Seguridad, permisos y aislamiento de cuentas verificados.
- [ ] Privacidad, tratamiento de datos de salud y licencias verificados.
- [ ] Respaldos y restauración comprobados.
- [ ] Presupuesto operativo aprobado.
- [ ] Capacidad de infraestructura comprobada.
- [ ] Procedimiento de rollback validado.
- [ ] Aprobación final explícita de Rodrigo.

**Decisión de lanzamiento:** pendiente. No autorizar el lanzamiento automáticamente por completar una lista; Rodrigo debe revisar las evidencias y aprobarlo.

## Organización documental

Ruta propuesta: `docs/public-launch/`.

```text
00_MASTER_PLAN.md
01_FULL_AUDIT.md
02_FEATURE_INVENTORY.md
03_BACKLOG.md
04_QUALITY_STANDARD.md
05_BETA_TESTING.md
06_BUDGET_CONTROL.md
07_LAUNCH_CHECKLIST.md
```

El Master Plan define las reglas; los siete documentos asociados conservan los resultados y el seguimiento. Evitar duplicar información. Referenciar identificadores de hallazgos, funcionalidades y tareas.

## Deuda operativa diferida

- **VANT-007:** QA aprobado de forma definitiva para los ensayos realizados; fase documental cerrada en el PR #14 en borrador. El [registro de cierre y deuda](VANT-007_CIERRE_FASE.md) conserva métricas, commits y las pruebas OP-01 a OP-06 con procedimiento, criterios y costos. RPO de 24 h y RTO de 4 h no están demostrados. Retomar en fase avanzada con autorización separada, antes de abrir registro público (VANT-011, QS-07/B-07).
- **Siguiente ticket:** [VANT-008 · PWA física y compatibilidad](VANT-008_PREPARACION.md), preparado, no iniciado. No requiere completar VANT-007 para preparar la matriz; no autoriza despliegues ni pruebas automáticamente.

## Orden de ejecución

1. Auditar el estado real de VANT.
2. Construir el inventario de funcionalidades.
3. Generar y priorizar el backlog.
4. Validar el estándar de calidad y los criterios de aceptación.
5. Ejecutar mejoras, pruebas y revisiones.
6. Validar con atletas y usuarios externos.
7. Verificar presupuesto e infraestructura.
8. Revisar la checklist y solicitar autorización del lanzamiento.

No iniciar cambios de código hasta completar los primeros cuatro pasos y obtener aprobación. El control de presupuesto y riesgos se mantiene durante todo el proceso.

## Estado inicial del plan y limitaciones históricas

La versión inicial se redactó antes de auditar el repositorio. El informe vinculado arriba registra la evidencia posterior. La versión efectiva de producción, los costos actuales y el cumplimiento de las métricas siguen pendientes de validación. Las metas y tamaños de beta se mantienen como propuestas.

La aceptación operativa de recuperación queda en VANT-007 y es requisito de apertura pública. El ensayo local de VANT-002 comprobó compatibilidad al arrancar con archivos posteriores al corte. VANT-007 debe verificar la conciliación efectiva de esas escrituras y revocaciones en todos los almacenes y validar HTTPS en la pareja web/API.
