# VANT Analytics Core · Especificación 1.1.0

Base del paquete 2B, tarea 2.2, ampliada en 2C y 2D. La entrada `workoutAnalytics(profile, { from, to, today })` recibe un documento ya autorizado y devuelve métricas versionadas sobre el rango inclusivo. La misma función sirve a la ruta de Rendimiento y queda disponible para consumidores autorizados en el servidor.

## Datos y ejecución

1. El servidor resuelve al atleta y exige lectura de `workouts` y `metrics` a través de los grants vigentes. La política de gimnasio y acceso administrado sigue en `permissions.js`.
2. El núcleo invoca `readWorkoutRange` del paquete 2A sobre una sola lectura del documento. Para comparar períodos cerrados amplía esa única lectura al rango anterior contiguo. Su proyección privada agrega solo campos de sesión necesarios para clasificar series, lado, carga y variante. Los DTO de historial de 2A conservan su forma original.
3. El núcleo calcula indicadores, intervalos semanales y tendencias por variante. La respuesta incluye versión, rango, unidades, fuente, permisos efectivos y cobertura. Los valores dependen del documento y las fechas explícitas que recibe la función. Se redondean para el contrato a tres decimales.
4. La ficha lee esos valores para presentarlos, sin calcular métricas deportivas de nuevo. Desde las listas de valores se puede abrir el historial autorizado de la semana o fecha correspondiente.

Los pesos normalizados se expresan en kg. `metric-rules.js` comparte el factor exacto de conversión, el núcleo algebraico de Epley y la clasificación de calentamientos con sus consumidores existentes. La elección de fórmula, los filtros personales de progresión y los redondeos de las cifras históricas del atleta conservan su comportamiento. Para obtener el mismo valor nuevo desde otro consumidor, usar Analytics Core con el mismo documento, rango y versión.

## Coste y alcance

Para `H` registros persistidos, `R` sesiones elegibles, `S` series, lados y descensos leídos en el rango y `G` variantes, el coste es `O(H + R log R + S + G log G)`. El orden de historial y la mediana necesitan ordenar muestras. La proyección y la memoria temporal crecen con el contenido del rango y el resultado agrega un punto por día y variante. La petición admite hasta 366 días y, cuando corresponda, lee también el rango anterior equivalente. Utiliza el presupuesto existente de detalle del entrenador.

Una medición local en Node con 5.000 sesiones sintéticas y 100.000 series de trabajo tomó entre 219 y 420 ms en cinco ejecuciones, sin incluir HTTP ni lectura de disco. Es una referencia de desarrollo. Cada petición vuelve a leer y autorizar, con los mecanismos de estado actuales. No se agregó un almacén analítico.

La cobertura se limita al registro sincronizado. Una semana completa en el calendario puede tener cobertura parcial. Las series sin convención confirmada, ejercicio asistido o campos incompletos tienen reglas explícitas en [Definiciones de métricas](./METRIC_DEFINITIONS.md). Las integraciones con VANT AI, informes y dashboard colectivo conservan sus entregas futuras. La relación con ocurrencias se especifica en el [contrato 2C](./PLANNED_VS_EXECUTED_CONTRACT.md).

## Extensión 2D · Carga de entrenamiento

`trainingLoad` es un bloque aditivo con definiciones propias 1.0.0. Parte de la proyección privada del mismo `readWorkoutRange`, con la valoración validada, identidad, reloj y modalidad deducible de resultados registrados. Reutiliza la función de duración del núcleo. El historial público de 2A conserva la misma proyección. Las fórmulas existentes de e1RM, adherencia y dosis conservan su versión y comportamiento.

La agregación usa el rango autorizado completo. Tras ordenar y proyectar el historial, añade trabajo lineal en sesiones, series observadas y días del período, con memoria lineal en sesiones y días para los elementos de consulta. La lectura del período anterior calcula su resumen para comparar sin duplicar series de detalle en la respuesta. El cálculo requiere los permisos efectivos de entrenamientos y métricas. Consulta [las definiciones de carga](./TRAINING_LOAD_METRIC_DEFINITIONS.md) y el [contrato de rendimiento](./ANALYTICS_API_CONTRACT.md).
