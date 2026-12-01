# Pruebas y aceptación

1. En `api`, ejecutar `node --test test/healthsync.test.js`. Los fixtures reproducen los modelos de HealthySync 1.0.6 y prueban autenticación, lote vacío, acceso por cuenta, cifrado, muestras de HRV/RHR/sueño, actividad, reimportación, corrección, eliminación, zona horaria y sueño nocturno con fuentes solapadas.
2. Ejecutar las pruebas existentes de permisos, sellos de estado y persistencia. Compilar la PWA y ejecutar pruebas de Integraciones, Historia y componentes de gráficas/compartir.
3. Verificar sobre HTTPS que un lote válido se refleja en la API autenticada y en la pantalla, y que un replay conserva un solo entrenamiento. Los datos de esta prueba deben ser sintéticos y quedar fuera del perfil físico.
4. En iPhone real, elegir servidor propio, probar últimos 24 h y luego Historical Sync de 7 días. Comparar tres métricas y un entrenamiento conocido con Salud/Fitness. Probar segundo envío, revocar y verificar 401 con el token anterior.
5. Con datos reales ya confirmados, probar actividad en segundo plano con pantalla bloqueada. Registrar si la entrega ocurre, cuánto tarda y si funciona después de pérdida de red o de reiniciar la app.

Se considera validación física únicamente la observación de datos importados desde HealthySync en un iPhone real.
