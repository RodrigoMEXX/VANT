# VDS — Auditoría de parpadeos en interacciones compartidas (26-12-2026)
## Alcance y estado
- Base de código QA: `880da6fd` (Staging Web `da254d30` ya incluye la corrección anterior `viewfade`; no se modifica ni se repite esa aceptación).
- Se utilizaron cuentas sintéticas Premium autorizadas y Chrome móvil emulado 390×844, con animaciones activas salvo prueba explícita reduced-motion. El candidato se sirvió localmente con API de Staging; no se hizo ningún commit, push, merge, despliegue o cambio de producción.
- El video reenviado seguía inaccesible (HTTP 403). No se atribuye a una sola causa todo parpadeo físico de iOS.

## Hallazgos confirmados
1. **Scrim de modales:** `.mback` tenía opacidad 1, fondo negro al 40% y blur(2px) de toda la pantalla desde el primer frame, mientras `.sheet` entraba desde abajo con cero px visibles. Se reprodujo con toques reales CDP en Salud y recuperación, Elegir otro entrenamiento, Opciones de plan, Ranges de Stats y Editar perfil; 2–3 frames tempranos con fondo ya oscurecido/desenfocado y sheet aún fuera de pantalla. La página y tema detrás seguían normales. Esto prueba un salto visual transversal en ventanas, no en todos los controles.
2. **Push/pop jerárquico de rutinas:** abrir segunda vez la rutina sintética montó de inmediato los 342 caracteres, pero `viewpush` mostró solo 16/358px (4.5% del ancho) en tres primeros frames; volver a Plan dejó visible solo el 76.5% y opacity .7 por varios frames. La primera visita fría mostraba scaffold estable. Como la ruta anterior ya se retiró del DOM, la animación de página completa revela el fondo.
3. **Reemplazo de hojas:** MenuSheet cierra y abre una nueva hoja en una misma acción. El root del stack permanece, pero su backdrop hijo cambia de identidad. La animación de scrim por hoja podría producir doble flash; el root debe conservar el dim sin animación nueva. Se confirmó identidad persistente del root en navegador y prueba React.

## Controles inspeccionados sin problema global reproducido
- Calendario (semana anterior), subtab Routines, subtab Body en Stats y Account→Training: minOpacity de página 1, tema estable, no overlay inesperado. Selección de día específico no se ejecutó en ese conjunto porque tras semana anterior cambió la etiqueta; no afirmamos validación de ese día.
- Start navegó a workout con opacidad 1; no se guardó entrenamiento en la prueba. La cuenta sintética se usó solo para interacción.
- Estado de presión de botones/filas, reducción de escala y cambios de color son feedback intencional, sin desaparición general observada. El reset ya establece `-webkit-tap-highlight-color:transparent`. No se altera globalmente.
- Fondo VDS fijo y tema: mismo color base y data-theme estable durante las pruebas no relacionadas con tema. No se encontró cambio de tema al tocar botones. `TimerFlash` sí cambia intencionalmente el tema al terminar cronómetro según ajuste del usuario, no al tocar las opciones auditadas; no se modifica.
- El lápiz específico de Morning Assessment no estaba presente en la cuenta Premium según elegibilidad/estado en ese momento; inspección de CSS indica transición de 7% sin opacidad, sin prueba física nueva. Sí se auditó acceso a Salud y recuperación.
- Safari/WebKit de iPhone real sigue pendiente. WebKit Playwright no instalado; tentativa local Swift/WKWebView fuera de pantalla no devolvió una medición y se terminó sin cambiar ajustes del navegador. No se reclama validación WebKit física.

## Corrección aislada
Único archivo productivo cambiado: `frontend/src/index.css`. 
- Push/pop y RTL mantienen dirección y duraciones, ahora ±12px (dentro del padding horizontal de 16px), sin opacidad parcial. No se modifica navegación, promoción del swipe-back, focus, rutas o permisos.
- El scrim vive en `#modal-root.open`, animando únicamente background-color de 0→.4 durante .34s en sincronía con sheetup y sin blur de pantalla completa. `.mback` hijo transparente sigue interceptando todos los toques y gestes, sin cambio en handlers; hojas realmente anidadas mantienen dim .4 sobre la hoja inferior. El root fijo inset:0/z-index:100 no cambia; tabbar sigue z50 y timer z60. No se añaden reglas de cierre asíncrono ni ventana de tap-through. `prefers-reduced-motion` existente anula ambas animaciones.
- Se mantiene opacidad final, forma/posición de hojas, focus/aria-modal y comportamiento de cierre/gesto; se elimina el desenfoque de pantalla completa del scrim (cambio visual deliberado, no de las superficies Liquid Glass).

## Evidencia anterior/posterior
- Baseline: `/tmp/vds-flash2-probe.log` y `/tmp/vds-flash2-routine-warm.log`. Por escenario se guardaron frames JSON `/tmp/vds-flash2-*-frames.json`. 
- Candidato: `/tmp/vds-flash2-candidate-final.log` y `/tmp/vds-flash2-final-*.json`; push/pop frío/caliente 4/4 con minVisibleRatio=1 y minOpacity=1, incluyendo push caliente 31 frames desde 13ms y pop caliente 33 desde 30ms. 
- Plan options al montar: root rgba(0,0,0,0), sheet fuera de pantalla (0px visibles), no blur, el hit-test de (5,5) sigue siendo .mback. En reemplazo Plan→Routine from past cada frame mantuvo mismo root, sin frame sin root. El cierre externo cambió root a ausente, ruta /plan intacta, clicks bajo la hoja = 0.
- Dark + reduced-motion: root rgba(0,0,0,.4), rootAnimation none, hoja ya visible (576px), sheet anim none, elemento exterior .mback, cierre sin clicks bajo hoja.
- La tasa de frames/latencia de algunas mediciones se vio afectada por procesos en Mac. No se usan tiempos de render como benchmark de rendimiento, solo opacidad, cobertura y estabilidad de DOM.

## Tests y compilación
- RED pruebas dirigidas scrim y route (fallaron antes de corrección); GREEN 12/12 en page-motion, modal-motion y App.swipe-preview; `/tmp/vds-flash2-root-green.log`. 
- Modals/focus/back 32/32 ejecución serial limpia `/tmp/vds-flash2-modal-behavior-serial.log`. Incluye prueba nueva de root persistente, capas anidadas y cierre por hit surface. Primera corrida paralela 32 assertions pasaron pero tuvo excepción de teardown asíncrono en Modals.focus.test.jsx (window is not defined, no código JS modificado); serial final pasó sin error. Baseline focus solo 6/6.
- Build final `/tmp/vds-flash2-root-build.log` ✓ (33.05s); `git diff --check` y `git apply --check` limpio.
- Worktree separado `/tmp/vant-vds-flash2-qa`, patch `/tmp/vds-flash2-fix.patch`, SHA256 b039bba9c8b808683adfe3fb3b12b40bf5b91d5164c8e5601c7e8d9b40776bc2. Cuatro archivos (CSS + tres tests). Sin commit.

## Pendientes / decisión
Revisión independiente y aprobación antes de incorporar/desplegar. Prueba física iPhone tras actualizar PWA: Plan→rutina existente→volver (frío y segunda visita), opciones de Plan→Rutina desde entrenamiento anterior→cerrar fuera, Salud y recuperación, Stats Ranges, perfil y navegación normal. Evaluar si persiste parpadeo de algún control específico, incluyendo el Status que no estaba elegible en la cuenta durante prueba, registrar ruta/acción exacta. La corrección no pretende ocultar alertas intencionales ni animaciones de feedback de cada control. No se afirma causa única ni corrección física hasta verificar dispositivo.

### Verificación adicional de reemplazo asentado
`/tmp/vds-flash2-settled.log`: se esperó a animación root terminada (currentTime 340ms, alpha .4), antes de elegir Routine from a past workout. En todas las muestras de ~1s el root y objeto Animation siguieron siendo idénticos, sin reinicio (currentTime 340ms y alpha .4), .mback interceptó el punto externo. El root mantuvo position:fixed, z-index:100, opacity:1 y transform:none frente a tabbar z50. Cierre con toque CDP real (no click sintético) en (5,5) confirmó hit=true, closed=true, underClicks=0 y #/plan intacto.

## Revisión de integración
Revisión del diff por responsable técnico: únicamente CSS visual; conserva la pila modal, hit surfaces e interacción existente, posición/z-index; fondo del root no afecta opacidad de los hijos. La prueba settled demuestra persistencia sin reinicio y click real sin atravesar. El scope no toca backend, SW, autenticación, permisos, almacenamiento o gestos. Apto para candidato Staging dentro del trabajo nocturno autorizado, sin aceptación física ni cierre de QS-06. Rollback: Web Staging a da254d30; API y producción se conservan.

## Despliegue y verificación 01:21 CDMX
Railway Web Staging SUCCESS: f15b92e50d757e2d9a3c57de384f6a6523fe8e9a, deployment 7cadd2c5-cf7a-4bbc-a4ea-0f0248ae546d, rollback Web da254d30 disponible. API 54a91ef4, producción web/API ca655285 intactas. Crédito incluido antes: USD 4.37522; sin nuevo servicio. HTTP /api/health ok, /api/config exact SHA API. CSS servido index-CtsCvM2-.css contiene modal-scrim-in y viewpush/pop minificados translate(12px)/translate(-12px); el chequeo literal inicial translateX fue falso negativo y se corrigió por read-only, sin redesplegar.
Smoke HTTPS Chrome móvil sintético (390×844): cuatro transiciones rutinarias frío/caliente minVisibleRatio=1 y minOpacity=1; primer modal scrim alpha0→.4 sin blur, hit surface activa; reemplazo mantuvo identidad root y alpha .4; cierre exterior underClicks=0. Dark/reduced-motion scrim .4 sin animación, sin tap-through. Evidencia /tmp/vds-flash4-staging.log. Apertura del segundo sheet con scrim persistente permite fondo oscuro mientras entra; eso no es segunda animación de scrim. No se afirma inspección física iOS ni resolución universal de todo parpadeo. Revalidar físicos tras recarga desde PWA.
