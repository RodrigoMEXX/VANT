# Functional Cleanup: lote exclusivo de Staging

- Base web: `24ff0b7a`; base API: `4cf9a084`, ancestro sin cambios posteriores de API en la rama visual.
- Lote: A1, A2, B visual, B permisos y corrección del índice `9c00ab05`.
- La integración conserva Cuenta, edición de perfil, Inicio y splash de Staging. No modifica migraciones, configuración de Railway, flags o volúmenes.
- Primera revisión independiente de Codex (GPT-6.2 Sol, Medium): controles de Owner, revocación, Calendar y Webhooks conservados. Detectó que Cuenta filtraba el resultado de revocación de tokens históricos en EDA supervisado y mostraba un resumen de módulos distinto de la pantalla Módulos.
- Seguimiento: prueba de ambos fallos antes del cambio. Cuenta ya no descarta el resultado de revocación cuando la ruta existente lo admite; utiliza el mismo filtro de módulos que la pantalla Módulos. Codex revisó solo esas dos correcciones y dio APTO sujeto a pruebas.
- Antes de desplegar: verificar los dos servicios existentes en Staging, el proxy hacia su propia API, su volumen separado, créditos incluidos y disponibilidad de volver a ambos despliegues anteriores. Publicar solo una rama de QA; no actualizar pilot ni lanzamiento.
- Después: confirmar los dos SHA de Railway, Inicio, `/api/health` y `/api/config`. Si hay regresión, restaurar los despliegues previos de ambos servicios Staging, sin tocar volúmenes.

## Revisión de cierre A/B · 21 de diciembre de 2026

- Base verificada en Railway: `7908b877`. En escritorio se revisaron las cuentas sintéticas Free, Premium, Coach y Owner. Owner conservó «Nuevo token» y Webhooks; el informe PDF apareció en Premium y no en Free. CSV quedó en Datos. Las notificaciones bloqueadas mostraron instrucciones del navegador sin ofrecer una activación.
- La cuenta de QA rotulada «EDA» estaba en estado independiente. Sin modificar sus derechos, se creó una cuenta descartable en Staging y se usó el flujo normal de acreditación y consentimiento con el Coach sintético. `/api/me` confirmó `active_athlete` y el vínculo previsto. En Chrome con vista móvil: no aparece el registro retroactivo; se conservan Mi coach, la exportación y HealthySync; la búsqueda no ofrece Calendar Feed, Webhooks, OpenRouter o Comunidad, ni aparecen Calendar Feed y Webhooks en Integraciones. No se probó en un iPhone físico.
- Zepp: la página ya era solo para administrar, pero Cuenta y su búsqueda ofrecían el acceso antes de saber si había reloj vinculado. El seguimiento consulta los vínculos de la cuenta activa antes de mostrar el acceso; conserva la gestión de relojes vinculados y no cambia el relay, los permisos, la API ni HealthySync. Una ruta guardada sin reloj vinculado regresa a Cuenta.
- No se requiere reconstruir la API para este seguimiento visual. Si solo se actualiza Web en Staging, mantener `7908b877` como SHA esperado de la API y verificar por separado el SHA nuevo de Web y su regresión Zepp. Para revertir, restaurar el despliegue anterior de Web sin tocar la API ni su volumen. No fusionar ni tocar producción.
- Seguimiento Zepp: 56 pruebas dirigidas aprobadas y compilación Vite correcta. Las pruebas cubren cuenta sin reloj, cuenta con reloj, cambio de cuenta, búsqueda, ruta guardada y conservación de «Unpair».
