# Coach Intelligence · mosaico visual QA

Base Staging `1d21135fad0803884dcbba3cbc411c3fdc1a8e6f`. Aprobación del Owner: primero candidato QA; no publicar ni desplegar.

## Diseño aprobado
Mosaico asimétrico, sin alturas uniformes ni huecos causados por tarjetas paralelas: columnas independientes, proporciones adaptadas al contenido, gráficos predominantes, indicadores compactos. Equipo: sesiones y agenda amplias, estado, actividad del día y seguimiento en columna más compacta. Ficha: anillos, salud y agenda en una columna; resumen, carga y adherencia en la otra, con evolución y comparativas en tarjetas inferiores. Rendimiento: métricas agrupadas con más espacio para volumen, carga y gráficos; tarjetas secundarias compactas. Mantener orden de lectura lógico, adaptación a móvil, colores/tipografía VANT, anillos 1:1.4:1, textos y acciones originales.

Alternativas descartadas: CSS masonry experimental (compatibilidad) y rejilla de filas de altura uniforme (espacio desperdiciado). Columnas explícitas sin reordenación de foco, solo CSS/estructura de presentación, sin dependencias.

## Plan ejecutable
- [x] Añadir aserciones de estructura de Equipo, ficha y Rendimiento; comprobar RED.
- [x] En TrainerHome.jsx, agrupar sesiones/agenda y estado/hoy/seguimiento en stacks independientes. En TrainerMember.jsx, agrupar status/salud/agenda, resumen/carga/adherencia sin cambiar el único hook. En TrainerPerformance.jsx, organizar métricas y secciones de análisis. CSS exclusivamente en trainer.css, grid responsive y tarjetas con altura intrínseca.
- [x] Verificar tests focalizados y build; usar navegador real local, mismos contratos con fixtures de cinco atletas, claro/oscuro y 390/768/1440 px, navegación, filtros, estados sin datos, controles y ausencia de overflow. Asegurar que no se pierden tarjetas ni campos.
- [x] Capturas del código integrado y comparación con base, documentar SHA local. No Staging, no API, no permisos ni datos reales.

## Riesgos
No duplicar proyecciones ni solicitudes; preservar consentimientos y estados desconocidos; no inventar datos. Ningún gráfico que no tenga contrato real. No aplicar integraciones o cambios a producción. No corregir en este bloque deuda de directorio/adherencia/peso (separada).


## Evidencia
- RED: 3 aserciones estructurales nuevas fallaron en base, 47 restantes pasaron.
- GREEN: 56/56 pruebas focalizadas en cinco suites: Team, Trainer, Performance, ProfilePerformanceCards y CoachMetricVisuals. Build Vite correcto; avisos de imports dinámicos existentes. `git diff --check` correcto.
- Chromium real local ejecutó los componentes y rutas React de VANT con respuestas sintéticas de contrato, cinco atletas: métricas intactas, navegación de directorio, selección de agenda, valores accesibles, fecha y retirada de datos tras 403. Sin errores de página. No overflow en 768 px y 390 px, incluido Rendimiento. En 1440 px, anchos medidos 657/469 px, espacios entre tarjetas dentro de cada columna 12 px; la tarjeta volumen supera dos veces el ancho de sesiones. 8 PNG en ambos temas y móvil.
- Las cifras del navegador local son fixtures explícitamente sintéticos y no se añadieron al backend de Staging. Las capturas no son un render HTML independiente: usan los componentes de aplicación revisados y navegación real de frontend.
- Conserva el código sin nuevas dependencias, modelos, cálculos, endpoints ni permisos; candidato local, sin push, PR ni deploy. Staging continúa en `1d21135`. Requiere aprobación antes de publicar.

## Ajuste cromático del Owner
Conserva el mosaico aprobado; pide varios colores y estilos de gráfica. Paleta semántica y acotada: actividad teal; duración/sueño azul; carga ámbar; fuerza/volumen violeta; peso rosa; preparación verde con estado dinámico verde/ámbar/rojo y desconocido neutro. Barras para conteos/volumen, lollipop para preparación histórica, línea para duración/evolución, área para carga temporal, anillos para proporciones. Gráficas lineales/área nunca conectan muestras faltantes; se distingue cero observado. Reutilizar componentes y labels, sin librerías, nuevos campos, permisos, API ni datos. Gráficas y leyendas legibles claro/oscuro. Añadir pruebas RED/GREEN de geometrías/colores/ausencias; validar candidato local y capturas antes de pedir autorización Staging.

### Validación del ajuste cromático
- RED: cinco aserciones nuevas fallaron antes del cambio, nueve existentes pasaron. GREEN: 60/60 pruebas focalizadas (6 suites). Build Vite y `git diff --check` correctos.
- Chromium real local con cinco fixtures de contrato: cuatro tonos distintos medidos en Rendimiento, en los temas claro y oscuro; tres en historial de preparación/sueño/carga; peso con línea rosa, 1RM y carga externa con leyenda explícita. Los polígonos de área y polilíneas se interrumpen ante datos nulos, cero medido conserva punto. Mosaico 657/469 px en 1440, 12 px de gap; sin overflow 768/390, revocación 403, sin errores de página.
- No se modifica la plataforma de datos, cálculo de anillos, privacidad, permisos, API ni dependencias. Ocho capturas y parche local del candidato completo. Staging sigue en 1d21135, no se ha publicado ningún cambio.

## Optimización de información solicitada por el Owner

Reducir tarjetas redundantes, no reducir las capacidades. Una tarjeta responde una pregunta; sumar métricas y gráficas relacionadas al mismo grupo, sin fusionar indicadores de periodos/definiciones distintos. Equipo: tira única de atletas vinculados y adherencia cerrada; estado del día y atención se muestran solamente en sus tarjetas correspondientes; agenda semanal y detalle de fecha en un bloque interactivo. Ficha: unir Status y salud; un resumen de periodo con carga y un único acceso a Rendimiento; actividad semanal incluye último entreno, racha, frecuencia y gráfico en una sola tarjeta. Rendimiento: tres tarjetas temáticas Actividad, Duración y Fuerza con métricas y tendencias de cada dominio, comparaciones ampliables, sin tarjeta separada "semana a semana"; carga interna, adherencia y progresión quedan separadas por propósito. Los detalles semanales y enlaces a sesiones permanecen disponibles. Mantener permisos/contratos, estados de cobertura, temas, mosaico, accesibilidad, colores y todas las cifras, sin backend, nuevos gastos o despliegue. Plan: pruebas RED de agrupación y conservación de acciones; ajuste JSX/CSS; pruebas y navegador con cinco fixtures; capturas QA antes de aprobación.

### Validación de la optimización
- Equipo: de 9 superficies a 5 (tira de dos KPI únicos, agenda interactiva integrada, preparación, sesiones de hoy, atención). Mantiene distinción agenda seleccionada vs hoy, y cobertura de adherencia en periodo cerrado.
- Ficha: de 14 superficies principales a 8 en fixture completo (recuperación/Status juntos, periodo y carga juntos, agenda, adherencia, evolución histórica, actividad, fuerza/1RM y peso). Los indicadores de la misma fuente no se duplican como tarjetas independientes.
- Rendimiento: 8 tarjetas de resumen y 3 de tendencia se consolidan en 3 grupos con sus métricas y gráficos. Comparaciones anteriores ampliables, detalle semanal con enlaces y cálculos intactos; carga, adherencia y progresión de ejercicio conservadas. 6 bloques principales.
- RED: 4 aserciones esperadas de agrupación fallaron. Primera verde: 59/60, un selector de pruebas apuntaba a la clase antigua de gráficas; se reemplazó por aserción de cero observado en fuerza y ausencia en duración. GREEN: 60/60, 6 suites; build correcto.
- Chromium local, cinco fixtures autorizados, 8 capturas; verificación de 3 grupos con 8 métricas, detalles comparativos/valores semanales, color, revocación, sin errores JS ni overflow en 768/390 y geometría escritorio. Refinamiento de separación de texto de Equipo retestado en ambos temas y tablet/móvil.
- Únicamente candidato QA. Datos, endpoints y permisos intactos, no se ha publicado ni desplegado.

## Adherencia y músculo — iteración QA posterior (21:10 CDMX)

- Se visualiza el porcentaje de adherencia verificable de la API en un anillo dentro de la tarjeta existente, con recuento completadas/elegibles y barras interactivas por día. En Rendimiento se reutiliza el anillo y se incorporan barras comparativas de dosis prescrita/ejecutada por unidad, sin repetir tarjetas. Un porcentaje nulo se muestra como no disponible; no se infiere de cobertura parcial.
- El nuevo mapa de equilibrio muscular de cada perfil usa BodyMap y el acumulador loadOf de VANT. Frente y espalda, selección accesible por músculo, distribución relativa y cuatro grupos principales. Solo computa series registradas y marcadas realizadas, excluyendo calentamientos y omisiones. Selección no otorga permisos ni modifica datos.
- Se utiliza exclusivamente el historial ya proyectado y autorizado del atleta, su metadata personalizada compartida y el catálogo incorporado. No se consulta el índice privado de ejercicios personalizados del coach como fuente. Se informa el número y fechas de los entrenamientos cargados y la cobertura limitada; los ejercicios sin mapeo se contabilizan aparte. El mapa no representa fatiga medida ni garantiza cubrir toda la historia. El API actual no proyecta snapshots musculares históricos completos, de modo que el resultado es una estimación con metadatos actuales. No se introducen APIs, llamadas adicionales, dependencias ni cambios de permisos.
- Equilibrio del mosaico: peso corporal junto a actividad y preparación; mapa junto a PRs. Conserva colores sólidos y tema claro/oscuro.
- Pruebas RED: 4 fallos esperados. GREEN: 103 pruebas focalizadas de 7 suites; tras último ajuste de maquetación 44/44 de las dos suites afectadas, compilación Vite correcta, advertencias heredadas de imports dinámicos. Navegador Chromium local, rutas React reales bajo contrato API sintético de cinco atletas: selección de músculo y colores, cobertura, anillo 50% y 83,33%, barras de dosis con color visible, ausencia de desbordamiento horizontal en 768 y 390 px, revocación elimina mapa y cero errores JS. No son mediciones de Staging ni datos de atletas reales.
- Candidato exclusivamente QA, pendiente autorización explícita para publicar la rama Web Staging. Rollback: revertir esta iteración en QA o volver al SHA Web Staging previo; no se cambia el API ni la rama de lanzamiento.
