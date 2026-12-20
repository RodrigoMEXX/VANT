# 07. Checklist de autorización del lanzamiento

**Decisión vigente: lanzamiento pendiente.** Las marcas de documentación indican entregables preparados. Toda puerta operativa exige evidencia del mismo candidato y aprobación explícita donde corresponda.

## Decisiones y preparación

- [x] Auditoría de repositorio documentada, con validaciones operativas y físicas pendientes. [Auditoría](01_FULL_AUDIT.md)
- [x] Inventario, backlog, estándar, beta y control presupuestario preparados. [Master Plan](00_MASTER_PLAN.md#progreso)
- [x] Alcance inicial definido: PWA, alta independiente obligatoria, integraciones complementarias, cobros automatizados fuera del alcance y cero gasto adicional. [Decisiones del propietario](00_MASTER_PLAN.md#decisiones-vigentes-del-propietario)
- [x] Derechos de uso de VisualGym cerrados por confirmación definitiva de Rodrigo. [Decisión del propietario](00_MASTER_PLAN.md#decisiones-vigentes-del-propietario)

## Puertas pendientes

| Estado | Evidencia exigida | Seguimiento |
|---|---|---|
| Pendiente | Confirmar web/API activos y candidato por SHA o digest. Reconciliar bajo autorización y comprobar la preservación del trabajo existente | VANT-001 |
| Pendiente | Cero P0/P1 abiertos y 100 % de los recorridos críticos aprobados | QS-01 |
| Pendiente | Cuenta independiente completa alta, acceso, recuperación y primer entrenamiento, con consentimiento aplicable | VANT-002/003 · QS-02 |
| Pendiente | Guardar, retomar y sincronizar una sesión sin pérdida ni duplicados. Historial y totales coherentes | VANT-004 · QS-03 |
| Pendiente | Aislamiento por rol, revocación, exportación, baja, retención y tratamiento de datos de salud verificados | VANT-005 · QS-04 |
| Pendiente | Revisión AGPL del código heredado y evidencia sobre el código fuente correspondiente al artefacto | VANT-006 · QS-08 |
| Pendiente | Restauración y conciliación coordinadas en todos los almacenes. Entrenamientos y revocaciones posteriores al respaldo conservados. Compatibilidad web/API, HTTPS, volumen, capacidad y gasto verificados | VANT-007 · QS-07 |
| Aprobado en Staging | Instalación y recuperación en iOS/Android y uso en escritorio; actualización con evidencia de VANT-004 | VANT-008 · QS-05 · [Evidencia](VANT-008_VALIDACION.md) |
| Pendiente | Calidad visual, accesibilidad y métricas verificadas; CTA flotante de Freestyle validado en iOS y Android | [VANT-009](VANT-009_VALIDACION.md) · QS-06 |
| Pendiente | El entrenamiento manual se mantiene operativo ante ausencia o revocación de una integración | VANT-010 · QS-09 |
| Pendiente | Betas autorizadas completadas, incidencias y resultados de activación, retención y asistencia revisados | VANT-011 · B-01 a B-08 |
| Pendiente | Rodrigo revisa el expediente y autoriza expresamente la salida pública | Decisión del propietario |

**Registro de decisión.** Fecha, responsable, SHA/digest de web y API, evidencia por puerta, incidencias abiertas, preparación del rollback, capacidad y gasto verificados, y decisión expresa. La autorización para ejecutar el backlog y la autorización de lanzamiento se registran por separado.

### VANT-011 · Canal de atención de privacidad (B-05)

- [ ] Antes de abrir el registro público, el Owner designa un correo oficial de privacidad de VANT, lo configura como `VANT_SUPPORT_EMAIL` en la API de producción y verifica que el canal aparece en la app, recibe solicitudes y tiene un responsable y un procedimiento de atención. No usar una dirección provisional.
- La aceptación técnica de VANT-005 no marca esta casilla ni constituye la aprobación completa de B-05. Mantener bloqueado el lanzamiento público hasta verificar el canal.
