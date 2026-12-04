# Protocolo VANT en Reserva

Cuando el propietario solicite aplicar el Protocolo VANT en Reserva:

1. Actualiza la referencia remota de `codex/vant-cambios-pendientes` y crea una rama de trabajo a partir de ella.
2. Implementa el cambio solicitado en esa rama y ejecuta las pruebas pertinentes.
3. Integra el resultado verificado en `codex/vant-cambios-pendientes`, preservando los cambios que hayan llegado mientras trabajabas.
4. Mantén `pilot` y el despliegue de Railway sin cambios. La publicación requiere una instrucción distinta del propietario.
5. Cuando el propietario pida probar desde iOS fuera de la red de la Mac, prepara un acceso HTTPS temporal con datos de prueba y comunica su duración o dependencia del equipo anfitrión. No expongas datos reales ni credenciales.
6. Para una demo web de reserva, compila con `VITE_DEMO=1` y sirve `frontend/dist` mediante `python3 frontend/scripts/vant-reserva-preview.py --dir frontend/dist --port 4888`. El servidor admite solicitudes concurrentes y mantiene la entrada HTML sin caché. Antes de entregar el enlace, ejecuta `node --test frontend/scripts/vant-reserva-preview.test.mjs` y comprueba el HTTPS público.
