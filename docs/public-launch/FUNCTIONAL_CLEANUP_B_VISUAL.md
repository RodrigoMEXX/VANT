# Tercer bloque · B visual (navegación y acceso)

Base A2: `3df0054f`. Alcance: hacer que menú y búsqueda respeten los
límites que ya aplica la app. No cambiar derechos ni endpoints.

- Historial: ocultar el registro retroactivo cuando la aplicación ya lo
  impide, tanto con historial como sin él. No cambiar el guard de la hoja.
- Ajustes: reutilizar el alcance de rutas EDA para filtrar resultados;
  mostrar el PDF en búsqueda solo cuando la misma cuenta lo ve en Datos.
- Notificaciones web: cuando el navegador ya las bloqueó, explicar cómo
  habilitarlas en el navegador, no ofrecer una activación que no puede
  funcionar; conservar el apagado de una suscripción preexistente.
- Unidades B de permisos pendientes: API Tokens, Calendar Feed, Webhooks
  y cualquier cambio de autorización necesitan candidato separado y
  revisión independiente de Codex. No entrar en ellas en esta unidad.

## Comprobación manual del futuro candidato, con cuentas sintéticas

1. EDA supervisado: abrir Historial con y sin sesiones, comprobar que no
   ofrece «Log a past workout» y que el historial sigue abriendo registros.
   Repetir con atleta independiente, donde la acción debe seguir visible.
2. Buscar «Performance report» en cuentas con y sin el derecho vigente. El
   resultado solo debe verse si Datos muestra esa fila. Comprobar que las
   exportaciones de privacidad no dependen del derecho al informe.
3. En el navegador con notificaciones bloqueadas, Ajustes conserva dónde
   consultar el permiso y cómo quitar la suscripción ya guardada, si
   existe; no ofrece probar envíos ni ajustar los recordatorios web hasta
   que el permiso lo permita. Con permiso concedido, comprobar que los
   controles habituales reaparecen. Las preferencias no se borran.

## Separación de permisos y reversión

No hay cambios en sesiones, API, derechos comerciales, Webhooks, API Tokens
ni Calendar Feed. El guard de la ruta de Ajustes mantiene el mismo criterio;
la búsqueda ahora lo consulta en lugar de inventar un permiso distinto.
B de permisos necesita confirmar cómo se acredita Owner en el servidor,
inventariar credenciales históricas y conservar revocación y Calendar Feed
antes de proponer una restricción de emisión. No inferir Owner de
`user.admin` ni activar denegaciones solo en el frontend.
No abrir PR, publicar ni desplegar esta rama como parte de la verificación
local. La reversión es el commit de B visual, sin migraciones ni datos.

## Evidencia local
Las cinco aserciones nuevas reprodujeron los problemas antes del cambio
(dos estados de Historial, dos pruebas de búsqueda y una de notificaciones).
La validación posterior dio 106/106 pruebas en ocho suites dirigidas;
compilación Vite correcta. No se repitió la auditoría completa. No se ha
probado este candidato en un iPhone físico ni en Railway.
