# VDS-002 · Experiencia de carga y transiciones

## Incidencia reportada por Rodrigo · 26 dic 2026 00:18 CDMX
En apertura de pantallas la espera resulta visualmente desagradable. La grabación Web en Library no se pudo descargar (403); no se afirma haberla reproducido visualmente. Se reprodujo el síntoma real en Staging Web 58bddedd, Chrome móvil 390×844, enlace limitado (1.6 Mbps, 150 ms, CPU×2), con caché omitida y PWA sin SW durante el ensayo de diagnóstico. Medición por frame desde click de pestaña hasta el primer contenido real:
- Plan: ~491 ms; vacío desde ~40 ms, carga de Plan + 3 chunks.
- Stats: ~1443 ms; vacío desde ~66 ms, varios chunks de código.
- Account: ~1226 ms; vacío desde ~276 ms, Settings ~94 KiB transferidos, más dependencias.
Causa confirmada: deferred route con Suspense fallback=null; precarga global existente solo para nativo. La PWA no caliente queda sin contenido mientras carga módulos. El código de autenticación no se debe adelantar ni omitir.

## Solución acotada
- Helper createLazyScreen reutiliza la misma promesa de importación al precargar y navegar. El contenido no se monta antes de la ruta; solo se descarga/ejecuta código estático. Fallo especulativo no bloquea un nuevo intento.
- Placeholder estático, discreto y accesible, no shimmer y sin controles falsos. Al resolver el módulo desaparece; la vista real conserva ruta, errores, scroll, gesto, estado y navegación.
- Precarga secuencial Plan, Stats, Account y Workout solo tras setupDone en Home del atleta web, online y sin modales, tutorial, sesión activa o acceso de entrenador. No competir con inicio; respeta saveData y enlaces 2G; cancela al dejar la pantalla, cuando página oculta/online=false. No tocar SW, datos, API, acceso, roles o credenciales.
- Mantener splash y animaciones aprobadas. Revisar arranque por separado; no declarar que el cambio acredita p75 en campo.

## Evidencia local
- TDD: suite inicial faltaba helper y falló. Segunda ronda dirigida: 27/28 passed en 6/7 archivos, cuatro pruebas nuevas de helper incluidas. El único fallo de App.back-button.test.jsx línea 77 (fila Workout no encontrada en Account actual) se reproduce idéntico en rama base a91acecc en worktree separado; no introducido por el cambio. Se ajustó preparación de prueba swipe para esperar contenido real, no placeholder, sin debilitar aserciones. Scroll, swipe, retap y no-tabs pasan en ronda serial.
- Ensayo local candidato con API aislada Staging, navegación después de calentamiento de ~3.5s, mismo viewport y red simulada: Plan 527 ms, Stats 1211 ms, Account 525 ms. Los tres abren en el primer frame de ruta con contenido real, SIN frames vacíos; no hubo transferencias de chunks tras click. La CPU del Mac compartía otras tareas, por lo que los tiempos absolutos no son una comparación aislada ni una garantía física. Se requiere smoke sobre SHA efectivo y validación iPhone.
- QS-06 previo en Web 58bddedd: laboratorio, una muestra por condición (no datos de campo). LCP normal frío 6996 ms/caliente 3828 ms; limitada frío 9704 ms/caliente 8004 ms. Eventos de Plan 80/32/384/32 ms, cero errores JS observados. Hubo actividad concurrente de diseño y una apertura descartada, no extrapolar; QS-06 sigue abierto.

## Revisión independiente 1
Codex GPT-6.2 Sol Medium, sesión 01a2b104-3a1f-7e72-a51c-070d82f52a74: NO APTO (P0 ninguno). P1: React.lazy memoriza fallo si el usuario navega durante import especulativo fallido. P2: al retirar scaffold se reinicia fade; comprobar encabezado Account en test swipe. P2: revalidar ahorro de datos entre vistas. Validó que no se alteraron accesos, SW, sincronización, permisos, salud, edge-swipe ni scroll.
Se añadieron 3 regresiones que fallaron en RED; corrección acotada: nueva instancia lazy tras fallo para el siguiente montaje, marcador visual persistente por página que impide reiniciar fade, comprobación de ahorro de datos al iniciar cada import, y prueba swipe espera Account real. Pendiente dictamen independiente final, pruebas y despliegue condicionado.

## Dictamen final
Segunda revisión: los tres hallazgos corregidos, 7/7 pruebas helper; pendiente el primer montaje Account en prueba de swipe porque Vite compilaba en CPU compartida. No se cambió producto: se amplió espera del harness, que exige encabezado Account real. Resultado definitivo 5/5 swipe; Codex confirmó literalmente APTO para Staging en la sesión 01a2b104-3a1f-7e72-a51c-070d82f52a74, con ese registro. Compilación final exitosa. Back-button legado: fallo idéntico en base a91acecc, no regresión de VDS-002. No se omite ni falsea su resultado. Pendiente prueba iPhone del candidato.

### Staging confirmado y medición posterior
Web 57bf6ca6db173e6301eb6e417e037530235bbb97, deployment 0797b4c2-13e9-497e-a94c-dfa78dc289ec SUCCESS. API 54a91ef4 y Web/API producción ca655285 sin cambios. HTTPS, health, config, CSS compilado y rollback previo verificados. En red limitada 1.6 Mbps/150 ms/CPU×2 y warmup, Plan 198 ms, Stats 1226 ms, Account 248 ms; sin frames vacíos y sin transferencias de chunks durante click en los tres. En perfil independiente posterior de Stats (Chrome 390, CPU×2, caché calentada, sin carga paralela intensa), primer contenido 249 ms, 1137 nodos, 145 ms script, 42 ms layout, 41 ms recalcular estilos. No es INP p75 ni garantía iOS; la espera larga previa fue variable bajo concurrencia, no hay evidencia de descarga al navegar tras warmup. Se conserva percepción mejorada, no introducir más cambios de cálculo por una muestra aislada.
Protocolo físico: cerrar/reabrir PWA Staging; tocar Plan, Stats y Cuenta inmediatamente y después de unos segundos; verificar no hay panel vacío ni flash al resolver, atras/scroll/active workout intactos; repetir claro/oscuro y bajo red real. Si falla, adjuntar grabación. El usuario aprobó fondos, pero no se da por aprobada la corrección física de rendimiento hasta su confirmación. QS-06 campo sigue pendiente.
