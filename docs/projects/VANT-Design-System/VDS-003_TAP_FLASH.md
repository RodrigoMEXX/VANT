# VDS-003 — Parpadeo al navegar

Base Web Staging 57bf6ca6; API 54a91ef4; rama QA 39932945. El Owner reportó parpadeo al tocar una opción en iPhone. Las dos grabaciones recibidas devuelven HTTP 403 al intentar acceder; no se afirma haberlas inspeccionado ni que el mismo gesto esté confirmado.

Reproducción con cuenta Premium sintética, Chromium móvil 390×844, animaciones habilitadas (no reduced-motion). En Home, Plan, Stats y Account el contenido está montado pero la animación `viewfade` en `#app > .page.vfade` inicia con opacidad 0, dejando mostrar el fondo. Este problema es independiente de la carga diferida corregida en VDS-002.

Cambio exclusivamente visual: conservar desplazamiento sutil de 4 px y eliminar la interpolación de opacidad de viewfade. No tocar push/pop, swipe, almacenamiento, roles, API o servicio worker. Prueba de regresión RED 1 fallo, GREEN 4/4; compilación aislada aprobada. Comparación de navegador móvil en Staging base frente a build local con API Staging y misma sesión sintética: muestra mínima de opacidad 0 en las cuatro rutas antes y 1 después; sin skeleton. Pendiente correlación y verificación física en iPhone. El usuario puede cerrar y reabrir la PWA, cambiar cada pestaña varias veces y confirmar la desaparición del parpadeo.

Rollback: volver Web Staging a 57bf6ca6 tras confirmar Railway. No modificar API, producción, Public Launch ni piloto.

## Staging
26 dic 00:56 CDMX: Web da254d3027dac3eece958eb0b93ef0e27a696276, deployment 57b92d4a-b29e-465a-9176-3f9c37f8bf6b, exacto SUCCESS. Health y config verificados; API y producción sin cambio; rollback disponible. Saldo incluido antes de desplegar USD 4.376964, sin compra ni cambio de plan. Prueba real post-deploy en sesión Premium sintética Chromium móvil: Plan/Stats/Account/Home opacidad mínima 1 en 4/4. Persisten prueba física de iPhone y confirmación de gesto exacto de las grabaciones inaccesibles.
