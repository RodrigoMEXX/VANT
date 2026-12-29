# VANT · checklist para el piloto privado en Railway

**Este procedimiento no autoriza un despliegue.** No activar el modo administrado ni arrancar una copia de producción hasta disponer de un candidato identificado por SHA y de un ensayo de restauración aprobado. La copia de trabajo parte de `d8644afa` (VANT pilot) y conserva su identidad visual; los cambios de acceso están sin publicar.

## Arranque local

El candidato se guarda en `~/.vant-local-test/candidato-vant`. Detén los procesos de prueba que ya estén en los puertos 3000 y 5175 desde sus terminales; el lanzador nunca mata procesos preexistentes.

```sh
cd "$HOME/.vant-local-test/candidato-vant" && bash scripts/vant-local.sh
```

Abre http://localhost:5175. API: 127.0.0.1:3000. API y frontend solo escuchan en loopback. Conserva `~/.vant-local-test/data`. Se mantiene el RP ID `localhost`, pero el origen esperado del nuevo lanzador es http://localhost:5175; confirma que las passkeys preexistentes funcionan antes de usar alguna cuenta de prueba irremplazable. No se importan variables de Railway ni claves de integraciones. Para una prueba adicional independiente con puertos 33007 y 35175 y almacenamiento desechable: `bash scripts/vant-local.sh --smoke`. No use esa modalidad con información real.

Para preparar dependencias si se ha movido el candidato, conserva los lockfiles y usa `npm --prefix api ci` y `npm --prefix frontend ci`. La activación de Owner para pruebas, solo si todavía no existe uno, utiliza `TMPDIR=/tmp DATA_DIR="$HOME/.vant-local-test/data" node api/bootstrap-owner.js --uid ID_LOCAL_CONFIRMADO`. No reutilizar ese comando apuntando a producción.

## Antes de la ventana

- [ ] Identificar el entorno y los servicios Railway correctos, SHA e imagen actual del API y web, variables efectivas **por nombre**, volumen, ruta de montaje, espacio y compatibilidad de Node. Mantener `DATA_DIR`, `ORIGIN` HTTPS, `RP_ID`, secretos de sesión, clave de cifrado de HealthSync y credenciales de proveedores tal como están. Confirmar el puerto que inyecta Railway y un único escritor para el volumen. No poner `BIND_HOST=127.0.0.1` en Railway.
- [ ] Identificar el ID de la cuenta de Rodrigo desde un registro de administración autorizado y comprobar su autenticación. Si existe un Owner distinto, detener; no reasignar ni crear una cuenta competidora.
- [ ] Tener lista la lista autorizada de coaches y los atletas por coach. Separar cuentas sin email único o con varias vinculaciones. Conservar IDs y estados; no editar JSON en vivo ni elevar permisos con variables.
- [ ] En la ventana aprobada, congelar escrituras y envíos entrantes. Crear snapshot del **volumen API completo**, no solo de una base eventual: perfiles, grants/consentimientos, estados, adjuntos, configuración de sesión y base SQLite de Apple Salud. Guardar de forma privada referencia, fecha UTC, servicio, volumen, versión y comprobaciones de tamaño/integridad. No copiar datos reales a la Mac ni a ChatGPT.
- [ ] Ensayar restauración en un entorno aislado/autorizado de Railway, sin acceso público ni OAuth/push/webhooks productivos. Los snapshots nativos de Railway solo se restauran en el mismo proyecto y entorno: en staging, ensaya primero con un snapshot propio de datos sintéticos. Si se necesita comprobar los datos históricos reales, usa una copia cifrada y un procedimiento de transferencia expresamente autorizado; no restaures el volumen de producción para ensayar. Comprobar apertura de DB, legibilidad de consentimientos y estados, permisos del volumen, número de cuentas y grants, y al menos una restauración usable. Un snapshot existente sin una prueba de restauración no es suficiente.
- [ ] Compilar ambas imágenes Linux, con el SHA candidato y los Dockerfiles reales. Confirmar que `/app/bootstrap-owner.js` se incluye. Obtener batería final verde o resolver cualquier fallo sin debilitar pruebas. Ejecutar el smoke de VANT Connect sobre HTTPS de staging con fixture/no datos reales.

## Activar solo después de aprobación

1. Con las escrituras todavía congeladas, mantener coordinadas las versiones del API y web. En el API del piloto configurar `VANT_MANAGED_ACCESS=1`, `TRAINERS=on`, `PASSWORD_LOGIN=1` si se mantiene el acceso por contraseña, `ALLOW_GUEST=0`, `FIRST_USER_ADMIN=0`, `ADMIN_DATA_VIEW=0` e `INVITE_ONLY=0` si se conserva un solo código de vinculación posterior al registro. `RP_NAME=VANT` y `VANT_SUPPORT_EMAIL` son presentación/soporte, no conceden permisos. No enviar secretos por chat.
2. Arrancar el API con el volumen previsto y usar, **desde el contenedor del API y con el mismo usuario y entorno del servidor**, `node /app/bootstrap-owner.js --uid ID_OWNER_VERIFICADO`. Si falla o ya existe otro Owner, detener. Confirma que el Owner puede reautenticarse y que el panel no muestra contenido privado de atletas sin un consentimiento válido.
3. Autorizar coaches verificados desde el panel. Para cada vínculo previo, emitir código dirigido a la identidad correcta y esperar nuevo consentimiento. No convertir automáticamente grants históricos ni reactivar permisos al reautorizar a un coach. Para los atletas sin coach o sin correo, prever acceso a rutas de privacidad y canal de soporte.
4. Antes de abrir tráfico normal, confirmar build, HTTPS, salud del API, login, guardas en API, vinculación, privacidad, acciones Owner y aislamiento entre dos coaches con perfiles sintéticos. Revisar que se conservan los datos previos y que un envío nuevo de HealthySync viaja, aparece solo donde corresponde y no se acepta si la cuenta deja de estar habilitada. Validar fecha del dato además del último envío.
5. Observar 4xx/5xx inesperados, errores de arranque y bloqueo de atletas existentes. Si falla una condición de acceso o de datos, no abrir el piloto.

## Rollback

1. Congelar escrituras, mantener el acceso de atletas cerrado y registrar SHAs/horas de corte. Preservar también el volumen posterior a la migración; conciliar entrenamientos, consentimientos o cambios de roles nuevos antes de cualquier restauración.
2. **No asumir que bajar web y API juntos es seguro.** A partir del candidato de lanzamiento auditado (Staging `ec485a2a`, piloto `ca655285`), se reprodujo con datos sintéticos que el API piloto puede dejar datos derivados de HealthSync tras borrar registros, recuperar permisos de Coach Status obsoletos desde `org.json.bak` y rechazar entrenamientos personales EDA nuevos en cola. Tras cualquier escritura con el API nuevo, conservar el API y el volumen nuevos y revertir únicamente a una versión web explícitamente compatible; si no pasa las pruebas de compatibilidad, mantener el servicio bajo mantenimiento. No usar el rollback automático de una pareja que pueda violar privacidad o perder escrituras. Incluso antes de nuevas escrituras, comprobar las variables que Railway restablece y las condiciones de permisos.
   - Puerta de compatibilidad: revocar consentimiento y borrar HealthSync (todas las generaciones de datos derivados), verificar que no resucita autorización desde copia antigua, confirmar sesión EDA pendiente y reenvío idempotente. No reabrir tráfico hasta que las tres pruebas sean verdes sobre los SHAs concretos.
   - Respaldos: proteger ambas generaciones del volumen y exportar cifrado fuera del volumen antes de tocar datos. Nunca restaurar por encima del original ni copiar un respaldo completo dentro de un volumen sin comprobar capacidad.
3. Restaurar volumen solo si se necesita y con autorización, confirmando servicio, volumen y fecha. Railway crea un volumen restaurado y conserva el anterior desmontado. Repetir las comprobaciones de identidad, grants y datos antes de quitar mantenimiento. Evitar perder escrituras posteriores y conservar una vía de recuperación privada.
4. Fuentes: [Backups de volúmenes](https://docs.railway.com/volumes/backups), [acciones de despliegue y rollback](https://docs.railway.com/deployments/deployment-actions), [referencia de volúmenes](https://docs.railway.com/volumes/reference).

## Riesgo de privacidad que no debe quedar implícito

La exportación de cuenta del modo administrado incluye datos de la cuenta, estado y registro de compartición, no es un paquete integral de archivos binarios ni de la base de Apple Salud. Confirma el proceso privado para la entrega de datos incluidos y excluidos, y ensaya exportación y eliminación de una cuenta sintética en staging. El envío con el token anterior no debe funcionar mientras la cuenta está en espera. Eso no equivale a borrar registros previamente importados.
