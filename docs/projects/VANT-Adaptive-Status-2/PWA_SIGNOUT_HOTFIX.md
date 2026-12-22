# Incidencia PWA — métodos de inicio tras cerrar sesión
Reportada el 21-dic-2026 durante la validación física de Staging del candidato `c8762ff99be42318a85948eb8a6c421890ca1814`. El botón de contraseña desaparece tras cerrar sesión y solo regresa al cerrar/reabrir la PWA.

**Causa reproducida:** Login muestra contraseña únicamente si `config.password_login` está presente. `setUser(null)` borraba toda la configuración y solo refrescaba para un usuario no nulo. Login no vuelve a ejecutar boot cuando cambia la sesión en memoria. Al reiniciar, boot consulta /api/config y se recupera el botón.

**Corrección local exclusiva de frontend:** al salir de la sesión web, mantener únicamente las capacidades públicas verificadas de inicio (allowlist), no los datos ni permisos del atleta. Consultar la configuración pública actualizada, incluso con una petición anterior en vuelo, y descartar respuestas obsoletas por la identidad de la sesión. Si responde el servidor todavía autenticado o se debe un logout, no conservar derechos, Coach, HealthSync, Status ni tokens. No se cambia API, contraseña, autenticación, revocaciones, ni la app móvil nativa. Una política actual que desactive contraseña se respeta en cuanto confirme el servidor. Navegar a Login no necesita reiniciar la PWA.

**Pruebas:** RED 3 reproducciones de configuración, GREEN 8/8. Regresión dirigida de 8 suites (configuración, idioma, cierre de sesión y Login password/OIDC/lost access) 34/34; prueba integrada real signOut→Login con respuesta de configuración diferida 1/1; build Vite correcto 10.38 s. Las tres pruebas nuevas cubren caché pública inmediata, carrera de respuesta anterior y política/offline. La integrada comprueba el botón visible sin recarga y que se retira cuando la política pública cambia.

## Revisión independiente pendiente (nivel 2)
Revisor GPT-6.2 Sol Medium, solo lectura, máximo 5 minutos. Comparar exclusivamente `git diff c8762ff9..HEAD` en `codex/vant-pwa-login-signout-qa`. Revisar la allowlist contra /api/config y la transición uid→null, promesas en vuelo, logout owed y nueva sesión, que no se almacenen derechos ni datos privados; no repitas suites aprobadas. Dictamen apto/no apto para Web Staging exclusivamente. No modifiques código/flags/despliegues.

## Despliegue (no ejecutado)
Nueva rama local separada del candidato publicado; una vez aprobado el dictamen y autorizado, desplegar solo Web Staging con el SHA exacto revisado; API c8762ff9 y flags sintéticas intactas. Verificar crédito, rollback y ambos SHA/producción previa intacta. Prueba física: abre la PWA instalada, inicia sesión sintética, Cerrar sesión, sin cerrar la app verifica botón contraseña, inicia otra vez. Comprobar que no aparece otro perfil ni se desbloquea un derecho.
