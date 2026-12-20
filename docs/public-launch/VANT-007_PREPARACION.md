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

## Evidencia de ejecución · 20 dic 2026 UTC

**Candidato ensayado:** `40727ce5` (PR #14). **Dictamen:** restauración sintética local demostrada; **no apto para abrir el registro público por QS-07/B-07**. No se modificaron volúmenes, variables ni despliegues Railway; no se repitieron las suites aprobadas de VANT-001–006.

### Railway · solo lectura

| Entorno | Inventario observado | Recuperación disponible |
|---|---|---|
| Production | Web y API en línea; el único volumen visible de la arquitectura pertenece a API (`api-volume`). La pestaña **Backups** del API mostró «No Backups». | Sin punto de restauración de volumen visible y sin retención efectiva de copias que se pueda acreditar. Reutilizar como evidencia separada el rollback de despliegues documentado en VANT-006; no restituye datos. |
| Staging | Web y API en reposo; `vant-stg-api-volume`, separado, montado en `/data`, límite visible de 500 MB. La pestaña **Backups** mostró «No Backups». | Tampoco hay punto ni retención de copias verificable. No se despertaron ni se probaron con carga los servicios. |

En ambos entornos Railway permite consultar/restaurar copias existentes, pero en esta cuenta el panel pide Pro para crear copias nuevas, automatizar su agenda o habilitar recuperación a un punto en el tiempo. **No se contrató nada.** El aviso del panel mostraba «9 days or $4.06 left»: indicador de saldo, no factura ni presupuesto de capacidad. No se confirmó gasto desglosado, ocupación del volumen de producción, máximos reales de Railway, la disponibilidad de custodia de la clave de producción ni el transporte efectivo del segundo salto. El template de web usa `http://` hacia el backend; cabeceras reenviadas no acreditan TLS interno.

### Simulacro sintético · API real en loopback

Node 22.23.1, Mac de 4 hilos lógicos y 8 GiB; Docker no tenía el daemon disponible. Usé tres directorios de datos separados y copias con API detenida; no dependí de clientes o proveedores reales. 29 cuentas de laboratorio (dos pares coach/atleta, Owner y cuentas de carga). Sin cambios al código de VANT.

1. **Copia inicial:** la API levantó y respondió a salud; una contraseña sintética permitió iniciar sesión nueva. La copia recuperó entrenamientos previos, un adjunto de 1.000 bytes idéntico byte a byte y un entrenamiento de HealthSync (1.500 m) legible por la API con la clave sintética original. SQLite pasó `PRAGMA integrity_check` y conservó la misma fila. De copia a comprobaciones incluidas: **2,21 s** en el laboratorio.
2. **Cambios posteriores:** en el original de prueba se guardó otro entrenamiento de A, A retiró el consentimiento al coach y cerró todas sus sesiones. La copia inicial no contenía ese nuevo entrenamiento; se detectaron cambios en `db.json`, `org.json` y el estado de A. No se habilitó acceso para comprobar permisos sobre el estado viejo.
3. **Conciliación conservadora:** con el escritor detenido, restauré por separado la copia postcorte íntegra que conservaba los registros posteriores. A recuperó exactamente sus dos sesiones, la sesión posterior apareció una sola vez, el coach A quedó sin atleta, la cookie revocada devolvió 401 y el par B conservó su vínculo e historial. El adjunto y HealthSync siguieron recuperables. La comprobación de copia postcorte tomó **1,96 s**. Esto demuestra el caso **con una copia posterior disponible**; no demuestra replay automático ni recuperación tras perder el volumen y esa segunda copia. No se ensayó autenticación WebAuthn en un dispositivo ni un rollback real de ambos servicios, y los tiempos no son un RTO de producción.

### Capacidad local · diagnóstico, no dimensionamiento de Railway

Cinco ciclos por cliente: historial, consulta de fecha, guardado y PUT de un adjunto pequeño. La subida repite el mismo contenido por cuenta, por lo que incluye deduplicación y **no** mide el peor caso de medios. Latencia de acciones por loopback, incluido el guardado de dos solicitudes; se excluyó el inicio de sesión y la comprobación final. Ventanas cortas (0,78 a 2,61 s), datos mínimos, sin PWA ni carga sostenida.

| Clientes concurrentes | Acciones OK | Errores | p50 / p95 | RSS máx. muestreado | CPU máx. muestreada | Escrituras verificadas |
|---:|---:|---:|---:|---:|---:|---:|
| 1 | 20 | 0 | 12,5 / 25,0 ms | 158,5 MiB | 15,8 % | 5/5 |
| 4 | 80 | 0 | 15,6 / 68,0 ms | 159,4 MiB | 19,2 % | 20/20 |
| 8 | 160 | 0 | 37,1 / 105,3 ms | 167,8 MiB | 28,8 % | 40/40 |
| 16 | 320 | 0 | 81,8 / 223,0 ms | 174,1 MiB | 32,6 % | 80/80 |

No se observó reinicio del proceso durante la rampa. No inferir número seguro de usuarios, margen de Railway ni costos a partir de esta muestra.

### Decisiones del Owner antes de cerrar

- **Respaldo real:** autorizar un procedimiento separado de copia cifrada en almacenamiento privado existente, con destino, acceso y retención definidos, sin subir de plan. No usar GitHub para datos, ni copiar claves por el chat. Confirmar custodia recuperable separada de la clave de HealthSync. Si no hay destino aprobado o no se prueba recuperar el contenido, mantener el bloqueo.
- **Pérdida y recuperación:** fijar ventana tolerable (propuesta inicial para discutir: RPO de 24 h y RTO de 2 h; **no aprobados ni medidos en producción**). El requisito adicional de preservar revocaciones y entrenamientos posteriores exige una copia reciente íntegra o una fuente de cambios reconciliable; un respaldo antiguo por sí solo no basta. Ante evidencia incompleta, no reabrir accesos.
- **Capacidad Railway:** completar el desglose del ciclo vigente, uso/límites, transporte interno y umbrales antes de otra prueba en Staging. Solo pedir nueva autorización si se requiere una operación que escriba, genere costo, cambie infraestructura o restaure Railway; no asumirla. B-05 operativo permanece bajo VANT-011.

Continuación: [prototipo y evidencia de recuperación en Drive](VANT-007_RESPALDO_DRIVE.md).
