# VANT Performance Reports · Informe de pruebas 4A

| Verificación | Resultado |
| --- | --- |
| Frontend, workspace de entrenador e informes del atleta | 158 pruebas en 27 archivos, sin fallos. |
| Backend, permisos de entrenador, Analytics Core y carga interna | 19 pruebas sin fallos. |
| Backend, dashboard, acceso directo a Rendimiento y ocurrencias | 19 pruebas sin fallos. Valida rango completo, revocación de permisos y separación de planes, historial y métricas. |
| Compilación frontend | Correcta. Vite informa avisos de imports mixtos del proyecto. |
| Chrome local, configurador y vista previa | Verificado a 320, 390, 768 y 1440 px. Capturas a 390 y 1440 px, en temas claro y oscuro. |
| Documento A4 de Chromium | Ejecutivo de 1 página y rendimiento de 9. Confirmados tamaño A4, numeración en cada página y encabezados de tabla repetidos. |

Las pruebas del generador ejercitan la selección de secciones, vista previa y exportación, rango personalizado, cambios de atleta con respuestas pendientes, revocación antes de imprimir, ausencia de datos, cero, datos parciales, planes no compartidos y comparación insuficiente. Se verificó el escapado del texto y el nombre sugerido del PDF. Las muestras usan registros generados localmente y procesados por Analytics Core. No se accedió a atletas reales.

## Repetición local

Desde `frontend`, ejecuta `npm run build` y `npx vitest run src/trainer src/components/ReportSheet.test.jsx src/lib/report.test.js`. Para las capturas y PDF, inicia Vite con `npm run dev -- --host 127.0.0.1 --port 4184 --strictPort`. Ejecuta `CHROME=/ruta/a/chrome node scripts/pdf/render-coach-report-samples.mjs /ruta/a/review`.

Desde `api`, ejecuta `node --test test/server-trainers.test.js test/trainer-analytics-core.test.js test/trainer-training-load.test.js test/server-trainer-dashboard.test.js test/trainer-occurrences.test.js`. Las pruebas HTTP requieren un puerto temporal local.

Pendiente de prueba en dispositivos y servicios de impresión físicos, incluido Safari/iOS. En Chromium, el motor se verificó con exportación local automatizada. No hubo despliegue.
