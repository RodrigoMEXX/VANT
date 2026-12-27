# Coach Intelligence — motion QA
Base exclusiva Web Staging 0534a822; autorización Owner 22:09 CDMX: candidato QA, sin push ni despliegue.
- Animación únicamente al presentar datos de equipo, perfil y rendimiento: tarjetas 300 ms desplazamiento máximo 4 px, opacidad nunca inferior a .72; sucesión limitada; barras y series 420–520 ms; anillos 550 ms; números 480 ms. Todo dentro de 650 ms. No pantalla intermedia, no cambio de tamaño ni retraso de interacción.
- Usar CSS de compositor para tarjetas/barras; recorrido SVG normalizado y barrido de anillos. Reutilizar VantStatus existente. Contadores decorativos con valor original fijo y accesible, sin cambiar proyecciones ni simular datos ausentes. No nuevos endpoints, librerías, llamadas o timers permanentes. Desactivar si Reduce Motion (sistema o VANT); no repetir para actualización automática del mismo contexto.
- Pruebas: primero hook de revelación y contador (valor real, missing, 0, cancelación, cambio de alcance y movimiento reducido). Después integración Coach existente, build, navegador con cuentas sintéticas, medición de duración, anillos/barras/trazos, navegación, esquema claro/oscuro y 390/768 px, reducido. Guardar evidencia y SHA; rollback retirando únicamente cambios visuales. Solicitar autorización separada para Staging.

## Resultado verificado
- Candidato implementado sobre 0534a822, exclusivamente local. No cambios de API, datos, permisos, infraestructura, dependencias ni rutas de navegación. El proveedor de presentación conserva claves del contexto durante revalidación que desmonta la vista; no guarda información del atleta ni altera las condiciones de autorización. Los contadores no modifican texto final accesible, unidad, ancho de tarjeta ni valor de la API.
- RED: falta del nuevo componente y caso de remount del mismo contexto. GREEN: 74/74 pruebas focalizadas, 8 suites; compilación Vite exitosa; diff check. Sin repetir auditoría integral previa.
- Chromium local con cinco atletas sintéticos y rutas reales (API simulada): equipo, perfil y rendimiento. Detectados efectos de entrada, barras horizontales/verticales, trazos y anillos, valores intermedios y finales correctos; máximo CSS 600 ms, contador 480 ms. No reaparece en focus/revalidación; sin errores JS, sin desbordamiento a 390/768 px; modo reducido del sistema y de VANT sin animaciones ni contadores activos. Verificación física iPhone/Android todavía pendiente. La carga de datos preexistente no se cambia; no hay demoras artificiales añadidas.
- Video silencioso capturado de la implementación real en Chromium con datos sintéticos, no es un render de diseño. Los intervalos estáticos largos de la captura se acortan para facilitar revisión; el log contiene las mediciones de animación.
- Rollback: revertir el único commit visual respecto a 0534a822. No publicar ni fusionar hasta autorización explícita del Owner.

## Iteración 2 — ritmo más suave (Owner, 22:28 CDMX)
- Mantener geometría y contenido inmediatamente disponibles. Tarjetas 500 ms (escalonado 70/140 ms), barras 900 ms, trazos 1050 ms, anillos 1150 ms (+70 ms); contador 1050 ms con aceleración y desaceleración suave, ventana de presentación 1300 ms. Sin modificar navegación, API, datos, permisos ni dependencia.
- RED: ventana terminaba antes de 700 ms y contador ya había acabado al punto medio de 525 ms. GREEN: 5 casos de motion y 164 pruebas en 30 suites del trainer, build Vite correcto.
- Chromium con cinco atletas sintéticos: equipo, perfil y rendimiento, secuencias medidas hasta 1220 ms; no replay en focus, ningún error JS ni overflow 390/768 px; Reduce Motion sistema/app respetado. Video real local, no una grabación en dispositivo físico.
- Sustituye el candidato b9f5bddb; sigue sin push ni despliegue hasta autorización separada. Rollback sobre Web Staging 0534a822.

## Iteración 3 — ambas mejoras aprobadas (Owner, 22:32 CDMX)
- Tarjetas 600 ms, entrada escalonada con 150 ms entre posiciones, máximo 450 ms; barras 1650 ms, trazos y anillos 1750 ms (+70 ms), contador 1800 ms con curva suave; revelación de decoración 2050 ms. No cambia la carga real ni la interacción.
- RED: el tiempo anterior no permitía el punto medio a 900 ms ni la ventana de 1450 ms. GREEN: 164 pruebas/30 suites del trainer, compilación correcta. Playwright local: equipo/perfil/rendimiento, 1820 ms CSS máximo, retrasos observados 0/150/300 ms, valores reales, sin repetición focus, sin errores, no overflow 390/768 px y reducción de movimiento sistema/app comprobada.
- Candidato reemplaza 585c37a1. No push ni deploy. Validación física y autorización Staging pendientes.
