# Protocolo VANT en Reserva

Cuando el propietario solicite aplicar el Protocolo VANT en Reserva:

1. Actualiza la referencia remota de `codex/vant-cambios-pendientes` y crea una rama de trabajo a partir de ella.
2. Implementa el cambio solicitado en esa rama y ejecuta las pruebas pertinentes.
3. Integra el resultado verificado en `codex/vant-cambios-pendientes`, preservando los cambios que hayan llegado mientras trabajabas.
4. Mantén `pilot` y el despliegue de Railway sin cambios. La publicación requiere una instrucción distinta del propietario.
5. Cuando el propietario pida probar desde iOS fuera de la red de la Mac, prepara un acceso HTTPS temporal con datos de prueba y comunica su duración o dependencia del equipo anfitrión. No expongas datos reales ni credenciales.
