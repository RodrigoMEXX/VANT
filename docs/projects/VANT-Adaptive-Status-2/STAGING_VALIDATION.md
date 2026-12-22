# Validación de Staging — 21-dic-2026 (CDMX)

Candidato combinado: `f17dc24d378c65376278a4d818f3da1bc471acc0`.
Rama publicada con autorización expresa del Owner: `codex/vant-pwa-login-signout-qa`.
Dictamen independiente GPT-6.2 Sol Medium: APTO para Web + API Staging, OIDC desactivado y allowlist sintética; 25 pruebas FE, 19 API, build y comprobación visual. Hotfix de acceso: 135 pruebas dirigidas previamente aprobadas.

Railway Staging: web y API SUCCESS, SHA exacto en ambos servicios. Web HTTPS, home, /api/health y /api/config correctos; configuración anónima sin Adaptive Status, contraseña habilitada, OIDC deshabilitado. Free, Premium y EDA sintéticos autorizados tienen flag y HTTP 200 en readiness; Owner, Coach y EDA sintético excluido no tienen flag y reciben HTTP 403. Derechos comerciales sin cambios. Sin solicitudes de apertura ni envíos de evaluación en la prueba remota. Producción pilot conserva ca655285382e810a1927c6b48067e5d96e88cc28 y los mismos IDs de despliegue. Rollback verificado en los dos servicios de Staging. Sin cambios de flags, infraestructura, facturación ni fusiones.

Rollback: volver a ambos despliegues de Staging anteriores c8762ff99be42318a85948eb8a6c421890ca1814, revisar sus SHA, health/config y aislamiento. No tocar producción.

Validación física pendiente: PWA instalada, cerrar sesión y verificar contraseña sin reiniciar; iniciar sesión sintética. Evaluación automática en primera apertura elegible desde las 06:00 local, sin otros modales ni entrenamiento activo. Si ya se concedió hoy, abrir manualmente; verificar 6 h sugeridas (si no existe dato), deslizador, ausencia de controles +/- y barra decorativa, iconos grandes, opciones alineadas y tema claro/oscuro. Saltar/cerrar y volver a Home: no se repite automáticamente ese día. El registro definitivo continúa pendiente de aceptación del Owner.
