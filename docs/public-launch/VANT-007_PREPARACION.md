# VANT-007 · Respaldo, restauración y capacidad operativa

**Estado:** protocolo preparado; QS-07 y B-07 aún no están aprobados. Base de preparación: `ea9363eb`. Referencias: [AUD-07](01_FULL_AUDIT.md), [Backlog](03_BACKLOG.md), [estándar QS-07](04_QUALITY_STANDARD.md), [prueba B-07](05_BETA_TESTING.md), [presupuesto](06_BUDGET_CONTROL.md) y [operación Railway](../VANT_RAILWAY_CHECKLIST.md).

**Objetivo:** demostrar que VANT puede volver a operar con una pareja web/API compatible y recuperar datos comprometidos sin perder sesiones posteriores al respaldo ni reactivar accesos revocados. Medir capacidad y costo antes de ampliar el piloto.

**Límites:** cero gasto incremental; producción y `pilot` se observan en solo lectura. Nada de datos reales en sandboxes, repositorio o evidencias. No cambiar variables, crear recursos, restaurar volúmenes de Railway ni desplegar sin autorización específica. No usar cuentas de usuarios como fixtures.

## 1. Inventario y plan de recuperación

- [ ] Identificar por entorno los servicios, SHAs e imágenes actuales y anteriores, parámetros por nombre, volumen asociado, ruta efectiva de `DATA_DIR`, escritor único, y destinos de web → API. Reutilizar la evidencia de rollback de VANT-006; revalidar por lectura si cambió alguno de los despliegues o si la opción ya no está disponible. Distinguir rollback de código/configuración de restauración de datos.
- [ ] Registrar cobertura, último éxito, antigüedad, retención, tamaño, integridad y costo de respaldos existentes. Un volumen persistente, un ZIP de Ajustes y un rollback de imagen no equivalen a un respaldo del servidor.
- [ ] Inventariar `db.json`, `org.json`, `state-*.json`, `watch-*.json`, `share/`, `audit.log`, `uploads/`, `shared/`, `healthsync.sqlite` y los archivos de sesión/notificación según el entorno. Registrar la disponibilidad de `VANT_HEALTHSYNC_KEY` por referencia autorizada, nunca su valor. Para SQLite, usar una copia coherente (API de backup de SQLite o captura con escritor detenido y archivos auxiliares según corresponda), no copiar solo el archivo principal con escrituras activas.
- [ ] Antes de fijar metas, proponer RPO (pérdida máxima aceptable) y RTO (tiempo máximo de recuperación) al Owner. Registrar por separado tiempos medidos, metas aprobadas y limitaciones.

## 2. Simulacro sintético en copia aislada

**Primera opción:** Docker Compose local, imágenes construidas desde el mismo SHA y volumen temporal nuevo. Reutilizar la evidencia local anterior para no repetir pruebas que no han cambiado. **Segunda opción:** Staging existente solo si el margen y el costo cero se confirman y se autoriza la operación que haga falta. No publicar la API privada para probarla. Usar credenciales y claves de prueba y desactivar envíos externos.

1. Crear dos parejas sintéticas coach/atleta. Antes del corte guardar un entrenamiento, un adjunto comprobable y una muestra de HealthSync; registrar IDs ficticios, la revisión y conteos. Hacer respaldo consistente. Después del corte crear otra sesión, revocar el vínculo de A y conservar el de B; registrar un manifiesto acotado de cambios y preservar una segunda copia. No introducir registros a mano en producción.
2. Restaurar el primer respaldo en un volumen distinto. Cronometrar desde el inicio de la recuperación hasta lectura y escritura funcional; validar integridad de SQLite, lectura con la clave sintética correcta, organización, acceso, historial, adjunto íntegro y sesión nueva. Si la clave no está disponible, el simulacro no pasa.
3. Demostrar conciliación de cambios posteriores en aislamiento antes de aprobar cualquier reapertura. El atleta A mantiene sus sesiones y aparecen una sola vez; su revocación prevalece y no se reactivan grants ni sesiones revocadas. B sigue intacto. No presuponer un replay automático: si no hay procedimiento fiable, registrar el bloqueo y mantener cerrado. Verificar también que una versión anterior compatible abre la copia sin degradar permisos ni alterar los datos.
4. Verificar desde los puntos autorizados web, `/api/health` (escritura) y `/api/config`. Registrar el protocolo real en navegador → web y web → API, no inferir el segundo a partir de un encabezado del proxy. Si el segundo salto no usa TLS o no se puede probar, registrar la brecha sin abrir la API ni declarar QS-07 completo. No ensayar rollback sobre producción.

## 3. Capacidad y costo

- [ ] Leer métricas del ciclo vigente de Railway: plan, moneda, consumo acumulado, cargos base, presupuesto restante, CPU, RAM, disco/espacio libre, transferencia y 5xx por servicio. Confirmar cuánto costaría el próximo respaldo o ensayo antes de crearlo. Registrar fuente y fecha; si no hay comprobación, solo prueba local y capacidad Railway pendiente.
- [ ] En local, hacer una rampa corta y reproducible con datos sintéticos que combine lecturas normales del calendario e historial, guardados de sesiones y adjuntos pequeños. Registrar concurrencia, duración, latencia p50/p95, 5xx, recursos, reinicios y conciliación de las escrituras. Aprobar el perfil de piloto y los umbrales antes de extrapolar o probar en Railway. Parar si hay pérdidas, errores reproducibles, reinicios, falta de espacio o riesgo de cargo adicional.
- [ ] Entregar el mayor tramo observado que cumple umbrales con margen, la hipótesis que lo vincula con el piloto y su costo. No convertir un resultado de Mac en una cifra certificada para Railway. No aprobar 100 usuarios por proyección.

## Salida y evidencia

Guardar entorno, hora UTC, versiones, IDs no sensibles de restauración, resultados, tiempos y responsables. QS-07/B-07 requieren restauración utilizable, conciliación sin duplicados ni reactivación de accesos, posibilidad de rollback compatible, evidencia de transporte real y capacidad dentro del gasto aprobado. No marcar ninguno como aprobado por este documento. B-05 operativo y el correo oficial siguen siendo una puerta separada de VANT-011.
