# Acceso privado de VANT

## Prueba local aislada

Ejecuta los comandos desde la raíz del repositorio con las dependencias de `api` y `frontend` instaladas. Reserva una terminal para la API y guarda la ruta temporal que imprime.

```sh
VANT_TEST_DATA="$(mktemp -d)"
printf '%s\n' "$VANT_TEST_DATA"
DATA_DIR="$VANT_TEST_DATA" PORT=3107 ORIGIN=http://localhost:5175 RP_ID=localhost \
  VANT_MANAGED_ACCESS=1 TRAINERS=on PASSWORD_LOGIN=1 FIRST_USER_ADMIN=0 \
  ADMIN_DATA_VIEW=0 ALLOW_GUEST=0 INVITE_ONLY=0 node api/server.js
```

En una segunda terminal, inicia la interfaz.

```sh
cd frontend
API_TARGET=http://127.0.0.1:3107 API_ORIGIN=http://localhost:5175 \
  npm run dev -- --host localhost --port 5175 --strictPort
```

1. Abre [VANT local](http://localhost:5175). Crea una cuenta Owner con correo sintético y contraseña de prueba. La sección **Ayuda, privacidad y baja** muestra su ID.
2. Desde la raíz del repo y con la API encendida, ejecuta `DATA_DIR="/ruta/temporal" node api/bootstrap-owner.js --uid ID_DEL_OWNER_LOCAL`. Las dos terminales deben compartir el mismo directorio temporal del sistema para encontrar el socket. Pulsa **Actualizar acceso** y abre [Admin](http://localhost:5175/#/admin).
3. En otro perfil de navegador crea un coach candidato. En Admin, búscalo por ID y autorízalo con reautenticación. El candidato pulsa **Actualizar acceso**. En [el espacio de coach](http://localhost:5175/#/trainer) puede emitir códigos propios.
4. En un tercer perfil, registra un atleta. Visita [Estadísticas](http://localhost:5175/#/stats) directamente y recarga. Debe seguir en la pantalla de código. Consulta el código, confirma el consentimiento y comprueba que el coach ya ve al atleta.
5. En Ajustes → Cuenta → Entrenador y gimnasio, retira el consentimiento. Confirma que el atleta vuelve a la pantalla de espera y puede exportar sus datos, cerrar sesión o eliminar la cuenta tras confirmar su identidad.
6. En Admin, emite un código de reasignación para el ID del atleta y el coach de destino. Comprueba que el nuevo coach solo ve al atleta después de que este confirme el código. Revocar un coach deja sus perfiles asignados en espera. Volver a autorizar al coach requiere un nuevo consentimiento de cada atleta que deba volver a vincularse.

Detén ambos procesos con Ctrl+C. Conserva el directorio temporal si quieres repetir las pruebas con los mismos perfiles.

```sh
node --test api/test/{server-trainers,server-trainer-dashboard,trainers-core,permissions,server-oidc}.test.js
cd frontend
npx --no-install vitest run src/components/ManagedAccess.test.jsx src/views/{Login.password,Admin,MyTrainer,Trainer}.test.jsx
npm run build
```

## Variables para una futura activación

| Variable | Valor del piloto |
|---|---|
| `VANT_MANAGED_ACCESS` | `1` |
| `TRAINERS` | `on` |
| `ALLOW_GUEST` | `0`; la política también lo impone |
| `FIRST_USER_ADMIN` | `0`; la política impide la autopromoción |
| `ADMIN_DATA_VIEW` | `0`; la política limita Admin a metadatos |
| `INVITE_ONLY` | `0` para usar un solo código después del registro. Con `1`, el registro requiere otra invitación |
| `VANT_SUPPORT_EMAIL` | Opcional. Dirección pública del canal de ayuda y privacidad |
| `PASSWORD_LOGIN` | Conserva el valor de la instancia. `1` habilita contraseñas; el alta con passkey también funciona |
| `ADMIN_UIDS` | Conserva según el plan de recuperación anterior. En modo gestionado la autoridad la da el Owner persistido por UID |

Conserva `DATA_DIR`, `ORIGIN`, `RP_ID`, el secreto de sesión y la configuración de integraciones de la instancia. El checkout actual utiliza el nivel `suggest` para planes, tal como lo define `TRAINER_DEFAULTS`. El atleta mantiene el control de su plan. Los códigos duran siete días y son de un uso por defecto. El correo local se valida por formato y unicidad. El alta por OIDC exige un correo verificado por el proveedor; sus grupos no conceden roles en el piloto.

## Migración y reversión

1. En una copia aislada, confirma el commit y volumen efectivos de la instancia, el ID del Owner, que pueda reautenticarse, el inventario de roles y asignaciones y que existe **una sola réplica escritora**. Con tráfico detenido, respalda el volumen completo, incluidos `db.json`, `org.json`, sus copias, el secreto, estados, archivos y registros.
2. Arranca con la política activa y ejecuta `DATA_DIR=… node api/bootstrap-owner.js --uid ID_CONFIRMADO` como el usuario que ejecuta la API. El comando usa el socket local, conserva el UID y se puede repetir. Si encuentra otro Owner marcado, aborta. En ese caso verifica la identidad y resuelve el traspaso con el mecanismo existente antes de activar el piloto. La recuperación operativa de cuenta sigue disponible con `api/recover.js`.
3. Los grants anteriores y sus consentimientos se conservan en el volumen. Para activarlos en el piloto, autoriza primero a los coaches verificados. Una cuenta con un vínculo activo previo necesita un código dirigido a su ID y confirmar al coach antes de reabrir acceso. Revisa manualmente casos con varios vínculos, candidatos con grants vigentes y cuentas sin correo. Al confirmar, se conservan los planes y registros y se cierran los grants anteriores; solo el nuevo grant aplica los permisos mostrados.
4. Prueba el Owner, dos coaches, atletas y rutas de privacidad en staging. Los archivos JSON de perfil y consentimiento se pueden exportar desde el gate. Para recuperar adjuntos binarios durante una suspensión, coordina su entrega por el canal de privacidad. Conserva el respaldo hasta verificar accesos, sincronización e integraciones.
5. Para revertir, detén escrituras, conserva una copia del estado posterior y concilia los registros nuevos antes de restaurar desde el respaldo. Verifica los roles y grants de la versión de vuelta antes de abrir tráfico. Apagar solo el flag reabre las reglas anteriores de acceso, por lo que una reversión requiere preservar las restricciones hasta completar la conciliación.

Railway requiere autorización explícita y confirmación de rama, volumen y escritor único antes de aplicar este procedimiento.
