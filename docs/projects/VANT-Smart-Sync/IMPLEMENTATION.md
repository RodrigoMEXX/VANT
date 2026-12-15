# VANT Smart Sync v1.2

La rama `codex/vant-smart-sync-v1-2` parte de `8546c01f`, la revisión que ejecutaban la API y la web en Railway al empezar. El despliegue mantiene apagados los avisos de Smart Sync hasta la validación física. La habilitación requiere `VANT_SMART_SYNC=1` y `VANT_SMART_SYNC_OWNERS` con las cuentas de prueba autorizadas.

- VANT Status muestra el aviso dentro del módulo desde las 09:00 en la zona de Readiness, con cobertura íntegra, permiso de recuperación, historial previo y ausencia de sueño del día. Respeta el sueño manual y conserva las estimaciones del motor.
- La pantalla de finalización puede ofrecer AutoSync dentro del resumen guardado tras 10 segundos. El registro y las acciones de cierre y compartir siguen disponibles durante la espera. Los vínculos explícitos registrados por HealthSync y el emparejador de fuerza determinan si se recibió esa sesión. Las coincidencias ambiguas se revisan desde Historial.
- Esta revisión de producción carece del asociador de ocurrencias Smart Merge publicado anteriormente en una rama separada. Para otros deportes se conserva la confirmación por vínculo explícito cuando exista y se ofrece importación opcional cuando falta confirmación. Una actividad próxima o una recepción de pasos no confirman el objetivo.
- Las comprobaciones se agrupan en una ventana por cuenta y servidor. Un retorno a primer plano consulta datos sin ejecutar Atajos. El gesto abre VANT AutoSync y el resultado depende de la presencia del objetivo. El instalador de iCloud queda separado del enlace de ejecución. El asistente explica la primera importación de HealthySync y cómo configurar AutoSync de forma manual.

## Validación en iPhone pendiente

Pasaron 125 pruebas de frontend en 20 suites y 11 pruebas de API en las suites de HealthSync, Readiness y OpenAPI. La compilación de producción de Vite completó. El service worker omite la caché de las rutas de API y HealthSync responde con `Cache-Control: no-store`.

Instalar AutoSync con el enlace del asistente en una cuenta piloto y verificar el nombre y los disparadores reales. Abrir VANT con y sin sueño después de las 09:00, ejecutar el atajo y volver manualmente. Completar una sesión con Apple Watch. Probar actividad ya recibida, tardía, ambigua, ausente, dos sesiones del mismo día y pérdida de red. Verificar el guardado único, compartir, cerrar y el retorno a Status. Probar en Safari y en la PWA instalada, con temas claro y oscuro.

## Reversión

Desactivar mediante `VANT_SMART_SYNC=0`. Los despliegues anteriores a esta entrega fueron API `3c0defb1-e0df-4e42-8dd9-46b9fbd28369` y web `0d987529-670f-4193-9104-a099e9e241e4`, ambos en `8546c01f326f8dbd98cab88d95e6865ba0a3211d`. Restaurar ambos desde Railway o reconstruir ese commit si la imagen anterior ya expiró. El cambio es de interfaz y configuración y carece de migraciones de datos.
