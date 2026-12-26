# VDS-005 · Fluidez y latencia al volver

**VANT-009 / QS-06 · 26 de diciembre de 2026, CDMX · Candidato local parcial.** Base QA exacta `d7a68e75` en `codex/vant-design-system-qa`. El código productivo de esa base corresponde a Web Staging `f15b92e5`. Las referencias operativas del bloque son API `54a91ef4` y producción `ca655285`. El Owner reportó a las 01:23 que al volver la pantalla tarda en cargar y que, por momentos, los copos bajan trabados. El video adjunto devolvió HTTP 403 y el análisis toma el reporte escrito como evidencia del síntoma. VDS-002, VDS-003 y VDS-004 aportan la aceptación previa de opacidad y cobertura, con 44 pruebas y smoke en Staging.

## Qué se pudo demostrar

| Superficie | Hallazgo | Corrección o alcance |
| --- | --- | --- |
| Ruta diferida fría | Después de resolver el primer import, un render del padre sustituía el árbol `Suspense → lazy` por la vista directa. Una prueba reprodujo dos montajes y pérdida de estado local con una sola invocación del loader. El patrón puede repetir render y efectos incluso sin red. | Cada montaje conserva el tipo de vista que eligió al inicio. El siguiente montaje puede entrar con el módulo resuelto. Se mantienen el scaffold, la promesa compartida, la carga especulativa y el reintento tras un fallo. |
| Volver a una ruta caliente | `App.jsx` sustituye la página por clave de ruta y vuelve a construir su DOM. El swipe monta una vista previa inerte y la promueve al confirmar. El botón de regreso y el POP restauran el scroll guardado en el siguiente RAF cuando se necesita un montaje nuevo. El módulo caliente permanece resuelto. | Se preservaron las rutas, el contrato del gesto, la restauración de scroll y los setups de cada pantalla. El arreglo de identidad de la vista fría evita un remonte adicional, incluso durante un render del padre. Pendientes las pruebas en WebKit y el rendimiento de la reconstrucción normal. |
| Copos navideños | Cambiar a seis copos al entrar al entrenamiento reasignaba nodos a lugares y velocidades diferentes por usar el índice del subconjunto. También conservaba un contador de doce, por lo que el final podía quedar sin limpiar. Cada animación pedía anticipadamente `will-change` incluso durante su espera. | Se conservan la identidad de los copos comunes, las 12/6 partículas, las figuras, las velocidades, las tres pasadas, `transform`/opacidad y la preferencia de movimiento reducido. Termina con el último copo de ambas densidades. El navegador decide la promoción de capas activas. El fondo del documento pausa el reloj CSS y la escucha se retira al desmontar. La hipótesis de jank por compositor en iOS requiere traza. |
| Mapas de músculo en Plan, Home y Stats | El mapa masculino del fixture traducía 116 etiquetas por mapa. Los distintos fragmentos de un mismo músculo recibían el mismo texto, nivel y selección calculados varias veces. | Se calculan una vez por músculo y orientación. En el fixture, las llamadas a traducción pasan de 116 a 25 por mapa. Se conservan todos los paths, tooltips, estados, colores y objetivos accesibles. Plan con 12 rutinas sigue siendo una vista densa. |
| Fondos y Liquid Glass | Los seis SVG VDS son estáticos, con 12.5 kB brutos en conjunto y filtros en la propia ilustración. Las tarjetas VDS usan relleno y reflejo estáticos. La barra inferior y el índice fijo de Stats todavía usan blur de fondo en las configuraciones correspondientes. | La interacción entre estas superficies y la nieve, el costo de rasterización y el repaint al cambiar de fondo se mantienen como hipótesis. El arte y el material se conservan en el candidato. |
| Inicio / rehidratación | La entrada estática incluye App/Home. El boot decide el contexto, aplica preferencias y espera elegibilidad antes de iniciar la precarga de rutas web. La capa estacional y la geometría del mapa son imports separados. Un log del compilador identifica peso de código, pero no atribuye latencia a rehidratación o descarga. | Se dejó intacto el orden de boot, la persistencia y la precarga de VDS-002. Falta medir apertura fría real, CPU de parseo/ejecución, fechas/cuenta, LCP y resolución del scaffold. |
| Stats, Account y Workout | Stats monta tarjetas y gráficos y su índice ejecuta como máximo un RAF pendiente por scroll. Account conserva la búsqueda por clave de entrada. El editor de rutina cancela sus RAF de arrastre. El entrenamiento activo tiene efectos propios. | El laboratorio sintético usa el selector de Workout, separado de una sesión activa. Quedan por medir los historiales grandes de Stats, la reconstrucción de estado de retorno por historial, edge swipe real y el entrenamiento activo con cronómetro. |

## Alcance de red y NIVEL2

- El recorrido sintético usa guest y un stub de API. Un cero en el stub identifica ese tramo y ese contexto. Stats sí puede volver a solicitar HealthSync al montar y al recuperar visibilidad en una cuenta elegible. El servicio worker también puede recargar la PWA instalada bajo su política de actualización. Ambas vías podrían percibirse como una carga al volver y requieren corroborar qué pasó en el dispositivo.
- **NIVEL2, propuesta de diagnóstico.** Si la reproducción sintética elegible muestra una recarga o solicitudes de HealthSync dominantes, capturar primero el motivo de navegación, la visibilidad, las transiciones SW y la duración de listado sin persistir cuerpos ni credenciales. Cualquier intervención en SW, offline, caché privada, persistencia, permisos, backend o fetch focal se propone en un cambio separado con revisión independiente antes de desplegar.

## Laboratorio y límites

El entorno rechazó `bind` de loopback con `EPERM`. Chrome no llegó a exponer CDP y Chromium headless existente terminó con `SIGTRAP` usando CDP por pipe. El laboratorio alternativo usa Vitest, React Profiler y Happy DOM con datos del generador demo y 12 rutinas sintéticas. El tiempo cubre evento a confirmación de DOM en `act`, y el profiler suma renders confirmados por transición. Happy DOM no rasteriza, no ejecuta el compositor y ensaya la API con un stub. La latencia de pantalla real, solicitudes de navegador, tiempos bajo red normal/limitada y CPU×2, long tasks, intervalos de frame, LCP y cambio de scroll visible siguen sin medir. Los percentiles aquí son descriptivos de laboratorio local, con muestra pequeña y procesos compartidos.

### Rutas calientes en Happy DOM

Cada celda de tiempo muestra `p50 / p95` para base → candidato, con ocho muestras por recorrido y versión (72 por versión). Con el método de rango más próximo, p95 coincide con el máximo de cada serie. Las mediciones se hicieron con la decoración navideña apagada. La CPU suma tiempo de usuario y sistema de todo el proceso Node. El tiempo React suma las duraciones de render notificadas por el Profiler.

| Recorrido caliente | Evento a DOM (ms) | CPU del proceso (ms) | Render React (ms) | Nodos / mapas |
| --- | ---: | ---: | ---: | ---: |
| Rutina → Plan, botón de regreso | 328.9 / 387.0 → 328.2 / 495.6 | 473.7 / 549.8 → 438.9 / 545.0 | 287.0 / 335.7 → 282.7 / 415.8 | 3806 / 12 |
| Historial → Stats, botón de regreso | 171.5 / 220.7 → 181.6 / 406.1 | 226.3 / 414.8 → 257.4 / 464.9 | 155.3 / 201.4 → 153.2 / 369.2 | 1446 / 0 |
| Unidades → Account, botón de regreso | 29.7 / 34.3 → 23.7 / 35.9 | 29.2 / 56.4 → 30.9 / 61.8 | 18.1 / 27.2 → 18.2 / 20.1 | 172 / 0 |
| Pestaña Home | 96.0 / 182.1 → 65.5 / 161.3 | 96.8 / 130.2 → 81.8 / 231.1 | 56.1 / 140.0 → 44.4 / 109.4 | 260 / 0 |
| Pestaña Plan | 316.6 / 518.3 → 283.9 / 327.8 | 424.3 / 533.1 → 374.8 / 507.4 | 289.9 / 471.5 → 250.8 / 295.1 | 3806 / 12 |
| Pestaña Stats | 185.4 / 217.7 → 170.5 / 254.7 | 241.2 / 298.9 → 239.0 / 296.9 | 164.4 / 191.2 → 152.1 / 231.6 | 1446 / 0 |
| Pestaña Account | 25.2 / 36.8 → 26.4 / 32.0 | 24.2 / 43.9 → 27.4 / 44.8 | 17.9 / 26.7 → 19.4 / 22.6 | 172 / 0 |
| Ruta → Rutina | 91.8 / 114.4 → 121.6 / 187.2 | 130.3 / 232.5 → 143.9 / 163.8 | 51.3 / 73.6 → 56.9 / 129.1 | 582 / 0 |
| Ruta → Selector de Workout | 15.9 / 18.0 → 15.6 / 22.7 | 16.3 / 18.9 → 14.8 / 19.9 | 11.0 / 13.2 → 11.4 / 17.3 | 126 / 0 |

Las 144 muestras registraron dos commits de React por transición, el mismo número de nodos y mapas para cada pareja de recorridos y cero llamadas al stub de API durante el tramo medido. La pestaña Plan bajó en p50 de 316.6 a 283.9 ms y en p95 de 518.3 a 327.8 ms. Al volver a Plan, el p50 quedó cerca de 329 ms y el p95 pasó de 387.0 a 495.6 ms. Historial → Stats subió de 220.7 a 406.1 ms en p95 y la apertura de rutina subió de 91.8 a 121.6 ms en p50. Las series cortas y secuenciales dejan abierta la causa de esas diferencias.

El JSONL del candidato es de las 01:40:18 y la última edición registrada de `lazy-screen.jsx` es de las 01:40:57. Las medidas describen el candidato intermedio. El último build y las 46 pruebas dirigidas se registraron después. Los JSONL y el código del probe están en `/tmp/vds005-round2-evidence/`.

### Tamaño de compilación

| Artefacto | Base, kB / gzip | Candidato final, kB / gzip |
| --- | ---: | ---: |
| Entrada JS | 673.78 / 212.26 | 677.69 / 213.15 |
| CSS de entrada | 323.61 / 60.19 | 323.61 / 60.19 |
| Christmas JS | 45.88 / 15.02 | 46.17 / 15.15 |
| Christmas CSS | 31.70 / 7.50 | 31.75 / 7.53 |

Los tamaños proceden de los builds guardados. El incremento de 0.89 kB gzip en la entrada JS representa tamaño de artefacto, sin medición de red o CPU de arranque.

## Verificación y seguimiento

- Primera ronda, según los logs guardados. 46/46 pruebas dirigidas en tres archivos para vista diferida, mapa y Navidad. Build de producción con manifiesto completado. `startup-bundle.test.mjs` pasó 1/1 y los chequeos del artefacto registraron compatibilidad de sintaxis con Safari 15.5 y ausencia del gancho de fecha de QA. La regresión amplia quedó en 135/137, con 15 de 17 archivos en verde.
- Segunda ronda. Ejecuté en `/tmp/vds005-baseline-src/frontend` el mismo comando de la repetición del candidato, con Node 22.23.1, Vitest 4.1.12, Happy DOM y las dependencias compartidas. Verifiqué que ambos archivos de prueba y `lazy-screen.jsx` de la copia base coinciden byte por byte con los blobs de `d7a68e75`.

```sh
./node_modules/.bin/vitest run src/App.back-button.test.jsx src/App.workout-tabbar.test.jsx --testTimeout=20000 --maxWorkers=1
```

| Caso | Base `d7a68e75` | Candidato | Punto de fallo |
| --- | --- | --- | --- |
| `App.back-button.test.jsx` | 2/3 | 2/3 | Línea 77, `row('Fine-tuning')` devuelve `undefined` antes de `.click()`. |
| `App.workout-tabbar.test.jsx` | 2/3 | 2/3 | Línea 51, `.whdr button[aria-label="Minimize"]` devuelve `null` antes de `.click()`. |

La repetición termina 4/6 en ambas versiones y reproduce los dos fallos de selector dentro del plazo de 20 s. Los fallos ya ocurren en la base bajo este entorno. Ambos clics consultan directamente una vista diferida después del cambio de ruta o render inicial. Los logs dejan pendiente confirmar si el selector aparece después y verificar el flujo en navegador. Esta ronda conserva intactos los dos tests. Evidencia en `/tmp/vds005-round2-evidence/baseline-root-regression.log` y `/tmp/vds005-round2-evidence/candidate-root-regression.log`.

El candidato se limita al frontend. El caso NIVEL2 queda como diagnóstico condicional para los síntomas vinculados a SW, offline, caché, auth o API. El probe local ya existía al entrar en esta ronda. Se conservó en el worktree por falta de confirmación de autoría. El parche de frontend contiene los siete archivos rastreados.

Siguiente bloque, con el mismo SHA de base y el candidato en orígenes locales separados y datos sintéticos. Medir en Chromium móvil 390×844 con CPU×2 y redes normal y 1.6 Mbps/150 ms. Repetir al menos 30 veces por condición donde sea viable, inicializando contexto frío y reutilizando el caliente. Capturar con CDP `Network`, `Tracing` y `PerformanceObserver` la apertura, scaffold, contenido estable, scroll objetivo, solicitudes/bytes, tareas de más de 50 ms, intervalos rAF y composición. A/B de nieve activa/terminada y del material con alteraciones temporales de diagnóstico, manteniendo el estilo del candidato. Prioridad de recorridos Plan→rutina→volver por botón, historial y swipe; después Home, Plan, Stats, Account y sesión activa. Validar en iPhone físico PWA tras cierre/reapertura, regreso con scroll, nieve al volver del fondo, preferencias de movimiento y temporizador durante sesión. QS-06 sigue abierto hasta esa validación.

**Rollback local.** Aplicar el parche en reversa desde la raíz sobre el candidato limpio con `git apply -R --check /tmp/vds005-round2-evidence/candidate-frontend.patch` y luego `git apply -R /tmp/vds005-round2-evidence/candidate-frontend.patch`. El alcance es únicamente este bloque. Para verificar tras el rollback, repetir las pruebas de navegación y compilar la base.


## Laboratorio Chromium adicional (01:57 CDMX)

- Ensayo sintético local de compilaciones reales, Chrome con CPU ×2; cuatro muestras por dirección, ocho direcciones, 32 por versión. Se excluye la primera muestra por dirección para comparar las 24 navegaciones calientes.
- Base: 31/32 transiciones concluidas; mediana caliente 432,0 ms, máximo caliente 1085,6 ms. Candidato: 32/32; mediana 128,3 ms, máximo 1000,5 ms. Sin errores de página registrados.
- Hubo fuerte contención por otras tareas en el mismo Mac y variación por ruta; la medición no demuestra p95, ni latencia de red, ni fluidez del compositor iOS. El probe verifica ruta y desaparición del indicador de carga, no toda la renderización del contenido. No declarar ausencia de parpadeo o mejora universal.
- Evidencia local: `/tmp/vds005-browser-lab.log` y `/tmp/vds005-browser-lab.cjs`. Siguiente: confirmar candidato exacto, comprobar regresiones relevantes y conservar prueba física en iPhone como aceptación pendiente.

## Revisión independiente Codex (02:09 CDMX)

**Dictamen técnico independiente: apto solo para Staging Web.** Verifiqué el SHA‑256 exacto de los siete archivos y que `d7a68e75` y `f15b92e5` difieren únicamente en documentación. Sin hallazgos bloqueantes para ese alcance. Producción y aceptación física en iPhone quedan fuera del dictamen.

- **Media · Cobertura de recuperación.** El montaje en frío conserva el árbol y el estado local tras resolver el import. Una nueva entrada puede reintentar tras un rechazo, como verifica la prueba con un loader simulado. El panel de error conserva la opción preexistente de descartar la sesión activa, incluso ante un fallo de carga. El manifiesto incluye los chunks offline, pero Chromium se ejecutó con el SW desactivado. La recuperación offline real y la continuidad del cronómetro siguen sin validación. [lazy-screen.jsx](frontend/src/lib/lazy-screen.jsx:30) · [lazy-screen.test.jsx](frontend/src/lib/lazy-screen.test.jsx:69) · [ErrorBoundary.jsx](frontend/src/components/ErrorBoundary.jsx:31) · [startup-bundle.test.mjs](frontend/scripts/startup-bundle.test.mjs:25)
- **Baja · Nieve.** Los copos comunes conservan identidad al pasar de 12 a 6. La capa pausa y reanuda con visibilidad y respeta movimiento reducido. Al volver de 6 a 12, los copos reincorporados arrancan tarde y pueden cortarse al terminar el copo que gobierna la limpieza. BodyMap conserva nivel, selección, títulos y objetivos de teclado y lector de pantalla. [christmas.jsx](frontend/src/seasonal/christmas.jsx:336) · [christmas.css](frontend/src/seasonal/christmas.css:490) · [BodyMap.jsx](frontend/src/components/BodyMap.jsx:46)
- **NIVEL2 · Alcance.** El helper compartido sí llega al montaje de rutas sensibles, incluidas Admin, Trainer y Workout. Esta auditoría cubrió ese punto de integración. El diff carece de cambios en API, auth, SW, derechos o persistencia. El diagnóstico operativo NIVEL2 queda pendiente. [App.jsx](frontend/src/App.jsx:95) · [VDS-005](docs/projects/VANT-Design-System/VDS-005_PERFORMANCE.md:17)

La evidencia guardada registra **46/46** dirigidas y **135/137** de regresión, con ambos fallos reproducidos en la base. Chromium registró **32/32 frente a 31/32** y medianas calientes de **128,3 frente a 432,0 ms** bajo fuerte contención. El probe midió llegada a ruta y salida del indicador de carga. [Evidencia de regresión](evidencia local: vds005-regression.log) · [Laboratorio Chromium](laboratorio local: vds005-browser-lab.log)

Rollback de Staging Web si hiciera falta: `f15b92e5`. Revisión de solo lectura, sin cambios ni repetición de pruebas.
