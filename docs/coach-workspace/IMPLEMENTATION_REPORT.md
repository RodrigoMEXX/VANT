# VANT · Informe de implementación del paquete 2B

**Estado** · Tarea 2.2 completada y lista para revisión en el checkout aislado, sobre `4a679ebe` y el estado final de 2A.

- El núcleo versionado calcula los indicadores sobre `readWorkoutRange` y el historial autorizado completo. El contrato expone cobertura, unidad, estimaciones y comparaciones con el período anterior.
- La API de rendimiento vuelve a verificar los grants en cada petición. La ficha descarta resultados tardíos al cambiar de atleta o rango y revalida al volver a enfocar la ventana.
- La ficha del entrenador ofrece 7, 28 y 90 días completos hasta ayer, más rango personalizado. Cada gráfico dispone de una tabla accesible que enlaza las fechas al historial. La hoja de cálculo, el calendario y el detalle del plan conservan sus flujos.
- Epley, la detección de calentamientos y el factor de conversión se comparten con el código existente. Las vistas históricas del atleta conservan sus preferencias y cálculos. Los futuros informes y el dashboard colectivo podrán consumir Core v1, con los mismos filtros y grants, en sus respectivas entregas.
- El trabajo usó solo datos sintéticos y queda sin despliegue. La validez de una comparación depende de la cobertura sincronizada. El núcleo conserva separados los equipos, lados y convenciones de carga que pueden cambiar la interpretación.

## Capturas

En la carpeta `capturas/` del ZIP:

- `01-escritorio-claro.jpg` y `03-escritorio-oscuro.jpg`, a 1440 × 1100.
- `02-movil-claro.jpg` y `04-movil-oscuro.jpg`, a 390 × 990.

Consulta [especificación](./ANALYTICS_CORE_SPEC.md), [definiciones](./METRIC_DEFINITIONS.md), [API](./ANALYTICS_API_CONTRACT.md), [pruebas](./TEST_REPORT.md) y [manifiesto](./MANIFEST_2B.md). Las ocurrencias, la adherencia, el sRPE global y las integraciones futuras siguen pendientes.

## Paquete 2C · Ocurrencias, adherencia y dosis

La tarea 2.3 quedó implementada sobre el estado de 2B en el worktree de Coach Workspace, con base Git `4a679ebe`. El [manifiesto](./MANIFEST_2C.md) enumera los archivos de código, pruebas, documentación y capturas.

- El servidor materializa ocurrencias supervisadas en un registro aditivo. Conserva la referencia y revisión al iniciar o reanudar. Las ediciones del plan crean revisiones y la reprogramación preserva el identificador. La sincronización valida la referencia explícita y protege contra duplicados.
- Analytics Core separa actividad registrada, cumplimiento, cobertura y dosis. Los vencimientos sin evidencia conservan un estado desconocido hasta recibir una resolución autorizada. El detalle presenta la prescripción recibida y el registro correspondiente.
- Rendimiento integra el resumen, distribución de estados, cobertura, comparaciones de dosis y acceso a sesiones. Calendario presenta los estados trazables. Las pestañas se ajustan en anchos pequeños, «Personalizado» se mantiene unido, el nombre del ejercicio seleccionado aparece completo y las gráficas muestran fechas y escalas.
- Los vínculos anteriores a la adopción del modelo siguen siendo desconocidos. Los cierres remotos tardíos siguen la política documentada de ventana y validación. Las unidades o filas ambiguas quedan fuera de la dosis comparable. El despliegue y la tarea 2.4 quedan pendientes de revisión.

Consulta el [modelo de ocurrencias](./OCCURRENCE_MODEL_SPEC.md), el [informe de pruebas](./TEST_REPORT.md) y la [compatibilidad del almacenamiento](./MIGRATION_REPORT.md).

## Paquete 2D · RPE de sesión y carga interna

Se implementó la tarea 2.4 en el worktree de Coach Workspace sobre los cambios acumulados hasta 2C y la base Git `4a679ebe`. El [manifiesto](./MANIFEST_2D.md) lista los archivos de este paquete.

- El cierre guarda primero el entrenamiento. El autoinforme opcional de 0–10 aparece en el resumen y también se puede registrar o corregir desde el historial sin cambiar el reloj, las series ni la ocurrencia.
- El servidor valida el campo y conserva la evaluación más reciente incluso si otra copia sólo editó la sesión. La sincronización respeta las referencias de 2C. El modelo usa un campo aditivo en el estado del entrenamiento.
- Analytics Core 1.1.0 publica carga interna, RPE medio, cobertura, evolución y distribución cuando se puede clasificar la modalidad. Rendimiento muestra el subtotal al faltar muestras, el cálculo de cada sesión y el enlace al día del historial.
- La entrega conserva las fórmulas anteriores y se limita a la tarea 2.4. Las capturas corresponden a perfiles sintéticos en navegador. Producción y Fase 3 quedan fuera de esta entrega.

## Paquete 2E · Consolidación del piloto

El selector de RPE de sesión comparte el componente de gesto y presentación con QuickRIR. Mapea sus propios puntos enteros y sus descriptores, sin cambiar el contrato de persistencia. Tap o arrastre se confirman al soltar. El teclado previsualiza y confirma con Intro, y Esc cancela. Omitir sigue disponible al cerrar una sesión. El historial conserva la posibilidad de corregir la evaluación.

Rendimiento muestra la base anterior y el cambio absoluto, marca la falta de observación y representa el cero explícito con un punto en la gráfica. El nombre completo del ejercicio y la variante están disponibles bajo el selector. Se ajustaron el contraste y los textos en español. La regresión de ejecución detectó y permitió corregir el acceso a una ocurrencia inexistente en sesiones libres sin rutina.

La [preparación del piloto](./PILOT_READINESS.md) documenta compatibilidad y pendientes. El [manifiesto](./MANIFEST_2E.md) lista los cambios y las capturas. El paquete se verificó en local con perfiles sintéticos.
