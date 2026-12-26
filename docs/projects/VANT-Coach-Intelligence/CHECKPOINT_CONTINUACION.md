# Coach Intelligence P1, continuación del 26 de diciembre de 2026

Base `880da6fd`, rama `codex/vant-coach-intelligence-p1`. Se continuó el diff local inicial de 12 archivos. El alcance del código comprende Equipo, directorio, perfil y navegación de Coach en 13 archivos de frontend. La preferencia local del sidebar es la única escritura nueva de estado de interfaz. Se preservan backend, autenticación, permisos, service worker, persistencia de producto, Staging Coach, Railway, VDS QA y Public Launch.

## Verificación

- En `/tmp/vant-coach-p1-codex.log:5148` la corrida original quedó en 35/36 porque la prueba de rutas esperaba `Overview` en `/trainer/home`. La ruta utiliza `Team`. La prueba ahora mira el contenido de la ruta y simula la respuesta de miembros localmente.
- Las dos pruebas dirigidas del checkpoint anterior pasaron juntas (2/2, 18 omitidas). Cubren restauración de filtros con Atrás del navegador y Salud/VANT Status sin acceso, con enlaces a planificación y adherencia según el contrato existente. Las dos aparecen en rojo en `/tmp/vant-p1-profile-red.log` y verdes en `/tmp/vant-p1-profile-green.log`. Los dos resúmenes del log principal en 6118 y 6185 muestran el mismo archivo de resultados.
- La prueba nueva del sidebar falló primero porque el botón estaba fuera de la cabecera. Ahora verifica una sola instancia visible según el estado, posición estructural, foco, atributo de expansión, preferencia local y la ruta aún montada.
- La prueba de Equipo falló primero por la ausencia de finalizaciones verificadas en la gráfica. En verde cubre agenda diaria, selección de fecha, resultado no verificado, deduplicación y exclusión de propuestas y excusas del conteo.
- Vitest pasó 49/49 en ocho archivos que cubren rutas, shell, Equipo, directorio, perfil, calendario, selectores y rendimiento. Los tests de contrato de `trainer-agenda` y `trainer-occurrences` pasaron 10/10. Vite compiló a un directorio temporal con las dependencias existentes. Evidencia en `/tmp/vant-coach-p1-qa/{frontend-tests,contract-tests,build}.log`.

## Revisión v4 y QA sintética

La referencia es `~/Downloads/VANT_COACH_INTELLIGENCE/design/Coach_Intelligence_Propuesta.html` y su captura actual `equipo-dark-1440.png`. Se comprobó la jerarquía de cuatro tarjetas, las dos series por fecha, la navegación directorio → perfil y el control de sidebar. La tira de indicadores, los anillos de preparación, las series de sueño y el porcentaje de adherencia de la propuesta contienen cifras de demostración. En producto se usan el contador de vínculos activos, la agenda real, los resultados verificados y los estados de disponibilidad. El detalle de sesiones está en la tarjeta de agenda con la fecha seleccionada.

Se exportó el DOM de las rutas reales con datos sintéticos y CSS compilado en ocho archivos HTML locales, para Equipo expandido y colapsado, Atletas y Perfil en ambos temas. Los HTML en `/tmp/vant-coach-p1-qa/` son instantáneas estáticas. Las interacciones se comprobaron en Vitest. Chrome headless terminó con código 134, el navegador de Codex cerró su conexión, Quick Look rechazó iniciar su sandbox y WebKit agotó el tiempo. Un servidor de loopback devolvió `EPERM`. Quedan pendientes las capturas PNG, la revisión rasterizada a 1440/390, la comprobación en tamaños intermedios y teclado en navegador real.

## Dictamen

Frontend dentro del alcance, verificado localmente. P1 completo queda pendiente de QA visual, rendimiento con 100 atletas y las extensiones de datos detalladas en el plan. Cualquier cambio sensible de salud, roles o autorización requiere revisión independiente de Nivel 2. Staging, integración y publicación requieren instrucción separada.

Git rechazó `git add` después de las pruebas porque `index.lock` está en los metadatos de solo lectura del worktree. El diff queda en la rama de trabajo con HEAD en `880da6fd`. El respaldo completo está en `/tmp/vant-coach-p1-qa/checkpoint.patch`.

## Reorientación a v4, revisión del Owner 01:50

Inventario inicial completo en [PARIDAD_V4.md](PARIDAD_V4.md), guardado antes de modificar frontend. Se conserva el diff de entrada en `/tmp/vant-coach-p1-qa/pre-paridad.patch`. La nueva franja de Equipo muestra vínculos activos, señales autorizadas y sesiones de hoy. Las donas mantienen el espacio de preparación sin valor y muestran los estados comprobables de la agenda. El enlace de cobertura filtra atletas sin permisos de contenido. El perfil monta los tres anillos con el componente VANT Status del atleta, sin lecturas de salud, y reserva sueño, HRV y FC en reposo. La tarjeta individual de Plan y adherencia usa una petición de Performance para los siete días completos anteriores a hoy, comparte la validación y política de actualización de Performance y cuenta solo ocurrencias cerradas no excusadas. Los contratos del backend son los actuales.

Los dos primeros casos de TDD dieron rojo por controles ausentes y luego 25/25. La serie individual dio rojo por tarjeta ausente y luego 32/32 en Equipo, perfil y Performance. El contrato de agenda y ocurrencias pasó 10/10. Compilación de esta primera parte verificada en `/tmp/vant-coach-p1-qa/paridad-build.log`. Orden de continuación en la matriz. La paridad completa y la revisión visual en navegador siguen pendientes.
