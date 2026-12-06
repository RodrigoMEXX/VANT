# VANT Staging

Esta guía corresponde a la rama `staging`. La versión pública en Ajustes es **VANT 1.4.0**. El actualizador conserva la versión técnica de la compilación.

## Arranque local

Desde el checkout de `staging`:

```sh
npm ci --prefix api
npm ci --prefix frontend
VITE_VANT_STAGING=1 npm run build --prefix frontend
node scripts/staging/local.mjs
```

Abre [VANT Staging en la Mac](http://127.0.0.1:4174/). El servidor de pruebas escucha únicamente en el equipo local y usa una API real con `.staging-local/` como almacenamiento persistente independiente. Puedes pasar un directorio nuevo como argumento si quieres empezar otra prueba. Mantén los datos ficticios. Para parar los dos procesos, pulsa Ctrl+C en la terminal.

## Lista de pruebas

1. Entra como **Coach Staging** con la contraseña de prueba `Vant-Staging-Coach-4174`. En el panel del coach, genera un código de entrenador independiente. Usa una ventana privada distinta para el atleta.
2. Crea una cuenta con nombre, correo ficticio y contraseña. La app rechaza un correo ausente, inválido o ya registrado. Después del alta comprueba que aparece **Conecta con tu coach**. Abre `/#/history` directamente y recarga. Debe aparecer la misma pantalla.
3. Prueba un código incorrecto. Después introduce el válido. Revisa el nombre del coach y las categorías. Desmarca fotos de progreso o métricas si deseas verificar los permisos. Pulsa **Autorizar y conectar**. La relación queda activa en el acto.
4. Pulsa **Ahora no** en la pantalla de foto. Verifica el acceso con tus iniciales. Con otra cuenta ficticia, elige una imagen, ajusta el recorte y guárdala. Puedes permitir expresamente que tu coach vea esa foto. Reconecta la cuenta en otra ventana y verifica que la decisión la sigue. En Ajustes puedes quitar la foto.
5. En el panel del coach, comprueba que solo están disponibles las categorías que aceptó el atleta. Prueba editar un plan con el permiso correspondiente. Termina el vínculo y vuelve a la pestaña del atleta. Debe regresar a la pantalla de acceso. Un código nuevo del mismo coach no reactiva un vínculo terminado por el coach.
6. Repite la revocación desde **Retirar consentimiento** en la cuenta del atleta. En la pantalla de acceso usa **Privacidad y ayuda** para exportar el registro y localizar la eliminación de cuenta.
7. Cambia entre tema claro y oscuro. Comprueba el acento teal y la versión en **Ajustes → Acerca de**. Abre la PWA sin conexión: la pantalla de acceso debe pedir reconectar. En una pestaña abierta, también se comprueba el permiso cada 30 segundos y al volver al primer plano.

## Despliegue aislado

Usa una web y una API conectadas únicamente a `staging`. Los Dockerfiles son `web/Dockerfile` y `api/Dockerfile`. La web debe compilar con `VITE_VANT_STAGING=1` y apuntar al servicio privado de la API usando `BACKEND` y `PORT`. Antes de abrir el dominio HTTPS, coloca una barrera para testers y revisa que la API carezca de dominio público.

Crea un volumen independiente montado en `/data` y usa un origen HTTPS y RP ID propios. Prepara un administrador y un coach de prueba en ese volumen antes de activar `VANT_PILOT_COACH_REQUIRED=1`. El propietario aprueba y retira coaches desde Administración en la ficha de cada cuenta. La API crea su secreto de sesión en su propio volumen. Utiliza cuentas y credenciales de prueba, sin restaurar datos de producción ni configurar integraciones o notificaciones reales.

El estado de foto y el consentimiento para compartirla se guardan en la cuenta y el vínculo se guarda con los permisos en el almacenamiento existente. No hay una migración obligatoria. Haz una copia del volumen de staging antes de cambiar su configuración. Para revertir un despliegue, vuelve al último despliegue de staging desde su historial y conserva ese volumen. La promoción a `pilot` requiere aprobación explícita.
