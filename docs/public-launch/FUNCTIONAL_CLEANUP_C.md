# Functional Cleanup C — entrenamientos, compartir e importaciones

Base A/B: `672cbe3e4f4924181524e35215dc5178741840a4` (aceptación en navegador y en iPhone comunicada por Rodrigo el 21-dic-2026). API Staging permanece en `7908b877`. Candidato de código: `8cb51339bb2d2f36bce747ef5de35096920f7018`, rama `codex/vant-cleanup-c`. Sin PR ni fusión; despliegue pendiente de revisión.

## Hallazgos y correcciones

- RoutineShare: el archivo alternativo se reconstruía a partir de la rutina original, ignorando la selección de no compartir pesos. Ahora reutiliza el bundle ya filtrado; conserva los enlaces históricos y el formato de plan; la URL temporal del archivo no se revoca inmediatamente.
- Importaciones: XML con actividades deportivas y sin mediciones o pesajes era interpretado pero rechazado antes de la vista previa. Se acepta la actividad válida, se importa como actividad y al repetir no se ofrece una segunda copia. CSV/JSON conservan sus lectores y mecanismos existentes.
- Estadísticas: el mapa ignoraba las actividades locales/importadas registradas en el historial. Se usa la misma resolución de fuentes y deduplicación de Historial (`healthActivitySources`), sin cambiarla; el tiempo se incluye y el volumen permanece exclusivamente de fuerza. Al pulsar el día se listan las actividades de ese día junto a los entrenamientos.
- Búsqueda: Import backup e Import from another app se ofrecían a EDA supervisado pese a que la pantalla los oculta. El índice refleja la restricción ya existente; no modifica permisos ni explotación de recuperación de sesiones.
- No se modificó API, persistencia, esquema, formato de backup, credenciales, flags, automatizaciones, derechos comerciales, ni sincronización HealthySync.

## Evidencia
- Cuatro regresiones reproducidas (archivo largo conserva pesos, XML sin pesajes, mapa sin actividades, búsqueda supervisada), dos por ejecución. Luego 132 pruebas dirigidas aprobadas (8 archivos) y 67 pruebas adicionales (6 archivos, incluyendo actualización del test de reimportación XML; hay solapamiento). Vite build correcto. `git diff --check` correcto. No se repitió la suite completa aprobada de A/B.
- Ensayos pendientes: navegador e iPhone reales, compartir un enlace/archivo pequeño y grande con datos sintéticos, importar CSV/XML/JSON válidos y repetir sin duplicados, probar mapa con carrera + fuerza y búsqueda Free/Premium/EDA. No abrir enlaces de prueba hacia producción: utilizar el mismo fragmento en Staging.
- Riesgo: privacidad de los pesos y nombres en los archivos, identidad de cuenta cuando cambia de perfil durante preview, deduplicación entre fuentes, conservación de importación/recuperación para perfiles admitidos. Las pruebas de estos comportamientos deben revisarse por Codex antes de la aceptación.

## Auditoría independiente (prompt autocontenido)
Modelo autorizado GPT-6.2 Sol, Medium. Solo lectura, sin subagentes, sin desplegar, sin modificar archivos, sin elevar esfuerzo. Revisa exclusivamente `git diff 672cbe3e4f4924181524e35215dc5178741840a4..8cb51339bb2d2f36bce747ef5de35096920f7018` y las dependencias inmediatas. Verifica que los cuatro cambios anteriores realmente resuelvan su causa, que no filtren pesos/nombres privados, que los formatos y enlaces anteriores sigan funcionando, que XML mantenga deduplicación y no permita trasladar datos entre cuentas al cambiar de sesión, que Stats utilice fuentes reconciliadas sin doble conteo ni volumen ficticio, y que la búsqueda solo refleje la restricción existente. Reutiliza 132+67 ejecuciones y build; no repitas suites ya aprobadas. Dictamen APTO/NO APTO para staging con referencias archivo:línea, gravedad y pruebas imprescindibles, diferenciando regresiones de riesgos preexistentes. No autorices fusiones ni despliegues como Owner.

## Rollback
Antes de desplegar solo Web Staging, confirmar SHA web y API, aislamiento y disponibilidad del despliegue previo, además del margen de recursos incluido. Si falla, recuperar el despliegue web anterior 672cbe3e manteniendo API 7908b877 y volúmenes intactos. No tocar pilot, public-launch ni producción; A/B se conserva en su rama íntegra.
