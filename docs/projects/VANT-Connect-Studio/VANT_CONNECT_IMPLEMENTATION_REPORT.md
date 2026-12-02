# Informe de implementación

## Entrega

- Backend Node: `api/sources/healthsync.js`, `api/sources/healthsync-model.js` y su registro en `api/server.js`.
- PWA: `frontend/src/components/HealthSync.jsx` y las pantallas de Integraciones, Inicio, Progreso, Historial y las plantillas de compartir existentes. Las cadenas de la conexión y recuperación se incluyen en español.
- Pruebas HTTP y modelo: `api/test/healthsync.test.js`. Se reprodujo primero la ausencia de la feature flag y después se verificó el flujo.
- Migración aditiva: creación automática de las tablas del archivo `DATA_DIR/healthsync.sqlite` al primer uso. La base y el historial canónico anteriores no requieren cambios.

## Resultados

- Pasaron las pruebas del contrato HTTP y del sueño cruzando medianoche. La suite de regresión focalizada de API tuvo 42 comprobaciones. Las pruebas HTTP del módulo verificaron también límite de tamaño, muestras individuales y aislamiento de vínculos.
- Pasaron 63 pruebas focalizadas de PWA, incluyendo Integraciones, actividades, gráficas y compartir. La compilación de producción terminó con avisos de Vite sobre chunks. No se ejecutaron todas las suites del repositorio.
- La copia local por HTTPS se verificó con lote vacío, VFC SDNN, pulso en reposo, etapa de sueño y entrenamiento representativos. Repetir el mismo lote conservó una sola sesión. El perfil físico está separado de los datos de ensayo. El propietario confirmó que una caminata real del Apple Watch apareció en Historial con origen, duración, calorías activas y frecuencia cardiaca media y máxima. Quedan por validar con datos reales la VFC, el pulso en reposo, el sueño, la reimportación y la entrega con iOS bloqueado.

## Activación en Railway, después de la autorización y el piloto físico

1. Verificar rama y revisión del release, Node compatible con `node:sqlite`, `ORIGIN` HTTPS y volumen persistente `DATA_DIR`.
2. Confirmar cifrado, política de respaldos, privacidad y eliminación. Conservar un respaldo verificable.
3. Configurar `VANT_HEALTHSYNC_KEY` como 32 bytes aleatorios en hexadecimal y habilitar `VANT_HEALTHSYNC=1` solo en el entorno piloto. Preservar la clave en el almacén de secretos. No incluirla en los respaldos del volumen.
4. Desplegar en el servicio API existente y publicar la compilación web correspondiente. Verificar configuración, prueba vacía, ingestión, reintento, revocación y borrado antes de activar para todos.
5. Para revertir, deshabilitar la flag. Véase [seguridad y privacidad](VANT_CONNECT_SECURITY.md).

## Costo

$0 MXN de licencias o servicios adicionales contratados. Se utiliza el proceso y volumen existentes. No hay polling del servidor ni coordinador adicional. La estimación de orden de magnitud para 10 000 muestras cifradas es 5–10 MiB por atleta, según tamaños de valores y fuentes, más páginas de SQLite, recibos y respaldos. HealthySync usa lotes de hasta 100 y la retención de series de alta frecuencia reduce su crecimiento. El piloto debe medir tamaño, cantidades y consumo incremental real antes del lanzamiento.
