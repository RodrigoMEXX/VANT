# Functional Cleanup: lote exclusivo de Staging

- Base web: `24ff0b7a`; base API: `4cf9a084`, ancestro sin cambios posteriores de API en la rama visual.
- Lote: A1, A2, B visual, B permisos y corrección del índice `9c00ab05`.
- La integración conserva Cuenta, edición de perfil, Inicio y splash de Staging. No modifica migraciones, configuración de Railway, flags o volúmenes.
- Primera revisión independiente de Codex (GPT-6.2 Sol, Medium): controles de Owner, revocación, Calendar y Webhooks conservados. Detectó que Cuenta filtraba el resultado de revocación de tokens históricos en EDA supervisado y mostraba un resumen de módulos distinto de la pantalla Módulos.
- Seguimiento: prueba de ambos fallos antes del cambio. Cuenta ya no descarta el resultado de revocación cuando la ruta existente lo admite; utiliza el mismo filtro de módulos que la pantalla Módulos. Codex revisó solo esas dos correcciones y dio APTO sujeto a pruebas.
- Antes de desplegar: verificar los dos servicios existentes en Staging, el proxy hacia su propia API, su volumen separado, créditos incluidos y disponibilidad de volver a ambos despliegues anteriores. Publicar solo una rama de QA; no actualizar pilot ni lanzamiento.
- Después: confirmar los dos SHA de Railway, Inicio, `/api/health` y `/api/config`. Si hay regresión, restaurar los despliegues previos de ambos servicios Staging, sin tocar volúmenes.
